'use strict';
if (typeof importScripts === 'function') importScripts('activity-core.js');
(function (root) {
  const Core = typeof module === 'object' && module.exports ? require('./activity-core.js') : root.MetronActivityCore;
  const STORAGE_KEY = 'metronActivityCollectorV1';
  const HOST = 'com.metron.activity';
  const clone = value => JSON.parse(JSON.stringify(value));

  class ActivityCollector {
    constructor(api, options = {}) {
      this.api = api;
      this.now = options.now || (() => Date.now());
      this.id = options.id || (() => crypto.randomUUID());
      this.clock = options.clock || { setTimeout, clearTimeout, setInterval, clearInterval };
      this.state = { settings: Core.settings(), epoch: null, retiredEpochs: [], ownerClaim: null, pending: [], buffer: [], dropped: 0 };
      this.context = null;
      this.lastSeen = 0;
      this.previous = null;
      this.lastObservation = null;
      this.nativePort = null;
      this.nativeState = 'disconnected';
      this.retryNativeAt = 0;
      this.timer = null;
      this.deadlineTimer = null;
      this.lastFlush = this.now();
      this.lastContextRequest = 0;
      this.lastDelivery = 0;
      this.deliveryTarget = null;
      this.invalidDocuments = new Set();
      this.tabVersions = new Map();
      this.removedTabs = new Set();
      this.error = null;
      this.closed = false;
      this.stopRequests = 0;
      this.initialized = false;
      this.chain = Promise.resolve();
      this.ready = this.load().catch(() => {
        this.error = 'Activity storage is unavailable. Recording is stopped; retry from the popup.';
        this.stopSensors();
      });
      if (options.listen !== false) this.listen();
    }

    async load() {
      const saved = (await this.api.storage.local.get(STORAGE_KEY))[STORAGE_KEY];
      this.state = { settings: Core.settings(), epoch: null, retiredEpochs: [], ownerClaim: null, pending: [], buffer: [], dropped: 0 };
      if (Core.plain(saved)) {
        this.state.settings = Core.settings(saved.settings);
        this.state.epoch = Core.text(saved.epoch) ? saved.epoch : null;
        this.state.retiredEpochs = Array.isArray(saved.retiredEpochs) ? saved.retiredEpochs.filter(value => Core.text(value)).slice(-128) : [];
        if (Number.isInteger(saved.ownerClaim?.tabId) && saved.ownerClaim.tabId >= 0) this.state.ownerClaim = { tabId: saved.ownerClaim.tabId, documentId: Core.text(saved.ownerClaim.documentId, 128) ? saved.ownerClaim.documentId : null };
        if (Array.isArray(saved.pending)) {
          this.state.pending = saved.pending.slice(0, Core.MAX_RECORDS).filter(batch => Core.text(batch.requestId) && batch.epoch === this.state.epoch && Array.isArray(batch.records)).map(batch => ({ requestId: batch.requestId, epoch: batch.epoch,
            records: batch.records.slice(0, Core.MAX_BATCH).map(Core.storedRecord).filter(Boolean) })).filter(batch => batch.records.length);
        }
        this.state.buffer = Array.isArray(saved.buffer) ? saved.buffer.slice(0, Core.MAX_RECORDS).map(Core.storedRecord).filter(Boolean) : [];
        this.state.dropped = Number.isSafeInteger(saved.dropped) && saved.dropped >= 0 ? saved.dropped : 0;
      }
      // Only a fresh page context can resume capture after a worker restart.
      const next = clone(this.state);
      this.flushInto(next);
      this.prune(next);
      await this.save(next);
      if (this.api.storage.local.setAccessLevel) await this.api.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
      this.initialized = true;
    }

    enqueue(fn) {
      const work = this.chain.then(() => this.ready).then(() => this.closed ? undefined : fn());
      this.chain = work.catch(() => {});
      return work.catch(error => {
        this.error = 'Activity storage or connection failed. Recording is stopped; retry from the popup.';
        this.stopSensors();
        throw error;
      });
    }

    listen() {
      this.api.runtime.onMessage.addListener((message, sender, respond) => {
        if (message?.source !== 'metron-activity-content' && message?.source !== 'metron-activity-popup') return;
        this.receive(message, sender).then(respond, () => respond({ ok: false, error: 'Activity could not be saved. Recording stopped.' }));
        return true;
      });
      this.api.tabs.onRemoved.addListener(tabId => {
        this.bumpTab(tabId);
        this.removedTabs.add(tabId);
        if (this.removedTabs.size > 128) this.removedTabs.delete(this.removedTabs.values().next().value);
        if (this.state.ownerClaim?.tabId !== tabId) return;
        this.context = null;
        this.stopSensors();
        this.enqueue(async () => { const next = clone(this.state); next.ownerClaim = null; this.flushInto(next); await this.save(next); }).catch(() => {});
      });
      this.api.tabs.onUpdated.addListener((tabId, change) => {
        if (!change.url && change.status !== 'loading') return;
        this.bumpTab(tabId);
        if (this.state.ownerClaim?.tabId !== tabId) return;
        if (this.state.ownerClaim.documentId) {
          this.invalidDocuments.add(this.state.ownerClaim.documentId);
          if (this.invalidDocuments.size > 32) this.invalidDocuments.delete(this.invalidDocuments.values().next().value);
        }
        this.context = null;
        this.stopSensors();
        this.enqueue(async () => {
          const next = clone(this.state);
          if (change.url && !Core.allowedURL(change.url)) next.ownerClaim = null;
          else if (next.ownerClaim) next.ownerClaim.documentId = null;
          this.flushInto(next);
          await this.save(next);
        }).catch(() => {});
      });
      // A boundary invalidates the previous browser observation; it never triggers a sensor read.
      this.api.tabs.onActivated.addListener(() => { this.previous = null; });
      this.api.windows.onFocusChanged.addListener(() => { this.previous = null; });
      this.api.idle.onStateChanged.addListener(() => { this.previous = null; });
    }

    async save(next) {
      this.prune(next);
      await this.api.storage.local.set({ [STORAGE_KEY]: next });
      this.state = next;
    }

    prune(next) {
      const cutoff = this.now() - Core.RETENTION_MS;
      next.pending = next.pending.map(batch => ({ ...batch, records: batch.records.filter(record => record.endedAt >= cutoff) })).filter(batch => batch.records.length);
      next.buffer = next.buffer.filter(record => record.endedAt >= cutoff);
      let total = next.pending.reduce((sum, batch) => sum + batch.records.length, next.buffer.length);
      while (total > Core.MAX_RECORDS && next.pending.length) {
        const batch = next.pending[0], count = Math.min(total - Core.MAX_RECORDS, batch.records.length);
        batch.records.splice(0, count); next.dropped += count; total -= count;
        if (!batch.records.length) next.pending.shift();
      }
      if (total > Core.MAX_RECORDS) { const count = total - Core.MAX_RECORDS; next.buffer.splice(0, count); next.dropped += count; }
    }

    flushInto(next) {
      if (!next.epoch) { next.buffer = []; return; }
      while (next.buffer.length) next.pending.push({ requestId: this.id(), epoch: next.epoch, records: next.buffer.splice(0, Core.MAX_BATCH) });
    }

    validSender(sender) {
      return sender?.id === this.api.runtime.id && Number.isInteger(sender.tab?.id) && sender.frameId === 0 && !sender.tab.incognito && !this.removedTabs.has(sender.tab.id) && !this.invalidDocuments.has(sender.documentId) && (!sender.documentLifecycle || sender.documentLifecycle === 'active') && Core.allowedURL(sender.url) && Core.allowedURL(sender.tab.url);
    }

    bumpTab(tabId) {
      this.tabVersions.set(tabId, (this.tabVersions.get(tabId) || 0) + 1);
      if (this.tabVersions.size > 128) this.tabVersions.delete(this.tabVersions.keys().next().value);
    }

    receive(message, sender) {
      const popupStop = message?.source === 'metron-activity-popup' && message.v === 1 && sender?.id === this.api.runtime.id && sender.url === this.api.runtime.getURL('popup.html') && !sender.tab && message.type === 'configure' && Core.plain(message.settings) && (message.settings.enabled === false || message.settings.paused === true);
      const pagePacket = message?.source === 'metron-activity-content' && message.v === 1 && this.validSender(sender) ? Core.pageMessage(message.payload) : null;
      const pageStop = pagePacket?.type === 'context' && pagePacket.active === null && pagePacket.epoch === this.state.epoch && this.state.ownerClaim?.tabId === sender.tab.id;
      const immediateStop = popupStop || pageStop;
      if (immediateStop) { this.stopRequests++; this.stopSensors(); }
      return this.enqueue(async () => {
        try {
          if (message?.source === 'metron-activity-popup') {
            if (message.v !== 1 || sender?.id !== this.api.runtime.id || sender.url !== this.api.runtime.getURL('popup.html') || sender.tab) return { ok: false };
            if (!this.initialized && !['get', 'retry'].includes(message.type)) return { ok: false };
            return await this.popup(message);
          }
          if (!this.initialized) return { ok: false };
          if (message?.source !== 'metron-activity-content' || message.v !== 1 || !this.validSender(sender)) return { ok: false };
          const packet = Core.pageMessage(message.payload);
          if (!packet) return { ok: false };
          return await this.page(packet, sender);
        } finally {
          if (immediateStop) this.stopRequests--;
        }
      });
    }

    async popup(message) {
      if (message.type === 'get') return this.popupState();
      if (message.type === 'clear-pending') {
        const next = clone(this.state); next.pending = []; next.buffer = []; next.dropped = 0;
        this.previous = null;
        await this.save(next);
        return this.popupState();
      }
      if (message.type === 'retry') {
        if (!this.initialized) await this.load();
        this.error = null; this.retryNativeAt = 0; this.nativeState = 'disconnected';
        await this.syncCapture();
        return this.popupState();
      }
      if (message.type !== 'configure' || !Core.plain(message.settings)) return { ok: false };
      const input = message.settings;
      if (Object.keys(input).some(key => !['enabled', 'paused', 'mode', 'excludedApps', 'excludedDomains'].includes(key))) return { ok: false };
      if (('enabled' in input && typeof input.enabled !== 'boolean') || ('paused' in input && typeof input.paused !== 'boolean') || ('mode' in input && !['mac', 'chrome'].includes(input.mode))) return { ok: false };
      for (const key of ['excludedApps', 'excludedDomains']) if (key in input && !(typeof input[key] === 'string' && input[key].length <= 13000) && !(Array.isArray(input[key]) && input[key].length <= 100)) return { ok: false };
      this.stopSensors();
      const next = clone(this.state);
      next.settings = Core.settings({ ...next.settings, ...input });
      this.flushInto(next);
      await this.save(next);
      this.error = null; this.retryNativeAt = 0;
      await this.syncCapture();
      await this.sendStatus();
      return this.popupState();
    }

    popupState() { return { ok: true, settings: clone(this.state.settings), status: this.status(), dropped: this.state.dropped }; }

    async ownerAvailable(tabId) {
      if (!this.state.ownerClaim || this.state.ownerClaim.tabId === tabId) return true;
      try {
        const owner = await this.api.tabs.get(this.state.ownerClaim.tabId);
        if (owner && Core.allowedURL(owner.url)) return false;
      } catch (_) { /* A closed owner cannot retain the lease. */ }
      this.context = null;
      this.stopSensors();
      const next = clone(this.state); next.ownerClaim = null; this.flushInto(next); await this.save(next);
      return true;
    }

    async rotateEpoch(epoch) {
      if (this.state.epoch === epoch) return true;
      if (this.state.retiredEpochs.includes(epoch)) return false;
      this.stopSensors();
      this.context = null;
      const next = clone(this.state);
      if (next.epoch) next.retiredEpochs = [...next.retiredEpochs, next.epoch].slice(-128);
      next.epoch = epoch; next.pending = []; next.buffer = []; next.dropped = 0;
      await this.save(next);
      return true;
    }

    async page(packet, sender) {
      const target = { tabId: sender.tab.id, documentId: Core.text(sender.documentId, 128) ? sender.documentId : null };
      const tabVersion = this.tabVersions.get(target.tabId) || 0;
      if (packet.type === 'ack') {
        if (packet.epoch !== this.state.epoch) return { ok: false, status: this.status(target.tabId) };
        const index = this.state.pending.findIndex(batch => batch.requestId === packet.requestId && batch.epoch === packet.epoch);
        if (index >= 0) {
          const next = clone(this.state); next.pending.splice(index, 1); await this.save(next);
          this.deliveryTarget = target;
          await this.deliver(target, true);
        }
        return { ok: true, status: this.status(target.tabId) };
      }
      if (packet.type === 'clear') {
        // A replay of an already accepted clear cannot seize another tab's session.
        if (packet.epoch === this.state.epoch) return { ok: true, status: this.status(target.tabId) };
        if (!(await this.rotateEpoch(packet.epoch))) return { ok: false, status: this.status(target.tabId) };
        this.context = null;
        this.stopSensors();
        const next = clone(this.state); next.pending = []; next.buffer = []; next.ownerClaim = target; next.dropped = 0; await this.save(next);
        this.deliveryTarget = target;
        this.previous = null;
        return { ok: true, status: this.status(target.tabId) };
      }
      if (this.state.retiredEpochs.includes(packet.epoch)) return { ok: false, status: this.status(target.tabId) };
      if (packet.type === 'context') {
        if (!(await this.ownerAvailable(target.tabId))) return { ok: false, status: this.status(target.tabId) };
        if (!(await this.rotateEpoch(packet.epoch))) return { ok: false, status: this.status(target.tabId) };
        const active = packet.active;
        const changed = !active || !this.context || JSON.stringify(active) !== JSON.stringify(this.context) || this.state.ownerClaim?.documentId !== target.documentId;
        if (changed) this.stopSensors();
        const next = clone(this.state);
        if (changed) this.flushInto(next);
        next.ownerClaim = active ? target : null;
        await this.save(next);
        if (tabVersion !== (this.tabVersions.get(target.tabId) || 0) || this.removedTabs.has(target.tabId) || this.invalidDocuments.has(target.documentId)) {
          this.context = null;
          this.stopSensors();
          const invalidated = clone(this.state);
          if (invalidated.ownerClaim?.tabId === target.tabId) invalidated.ownerClaim = null;
          await this.save(invalidated);
          return { ok: false, status: this.status(target.tabId) };
        }
        this.context = active;
        this.lastSeen = this.now();
        this.deliveryTarget = target;
        await this.syncCapture();
        await this.deliver(target);
        return { ok: true, status: this.status(target.tabId) };
      }
      if (!this.state.epoch) await this.rotateEpoch(packet.epoch);
      if (packet.epoch !== this.state.epoch) return { ok: false, status: this.status(target.tabId) };
      this.deliveryTarget = this.state.ownerClaim || target;
      const next = clone(this.state); this.flushInto(next); await this.save(next);
      await this.deliver(this.deliveryTarget, true);
      return { ok: true, status: this.status(target.tabId) };
    }

    live() {
      const now = this.now();
      return !this.closed && !this.error && !this.stopRequests && this.state.settings.enabled && !this.state.settings.paused && this.context && this.state.ownerClaim && now >= this.context.startedAt && now < this.context.deadline && now - this.lastSeen <= Core.LEASE_MS;
    }

    stopSensors() {
      this.previous = null;
      this.lastObservation = null;
      if (this.timer !== null) this.clock.clearInterval(this.timer);
      if (this.deadlineTimer !== null) this.clock.clearTimeout(this.deadlineTimer);
      this.timer = null; this.deadlineTimer = null;
      const port = this.nativePort;
      this.nativePort = null;
      if (port) {
        try { port.postMessage({ v: 1, type: 'stop' }); } catch (_) { /* Host may already have exited. */ }
        try { port.disconnect(); } catch (_) { /* Port already closed. */ }
      }
      if (this.nativeState !== 'missing') this.nativeState = 'disconnected';
    }

    async syncCapture() {
      if (!this.live()) { this.stopSensors(); return; }
      if (this.timer === null) {
        this.api.idle.setDetectionInterval(this.state.settings.idleSeconds);
        this.timer = this.clock.setInterval(() => {
          if (!this.live()) this.stopSensors();
          this.tick().catch(() => {});
        }, 1000);
      }
      if (this.deadlineTimer !== null) this.clock.clearTimeout(this.deadlineTimer);
      this.deadlineTimer = this.clock.setTimeout(() => {
        // Disconnect before queued storage/API work: the host must stop at the deadline.
        if (!this.live()) this.stopSensors();
        this.tick().catch(() => {});
      }, Math.max(0, this.context.deadline - this.now()));
      if (this.state.settings.mode === 'mac' && !this.nativePort && this.now() >= this.retryNativeAt) this.connectNative();
    }

    connectNative() {
      if (!this.live() || this.state.settings.mode !== 'mac') return;
      let port = null;
      try {
        port = this.api.runtime.connectNative(HOST);
        this.nativePort = port; this.nativeState = 'connecting';
        port.onMessage.addListener(message => {
          if (this.nativePort !== port) return;
          this.enqueue(() => this.processNative(message, port)).catch(() => {});
        });
        port.onDisconnect.addListener(() => {
          // Read lastError to acknowledge Chrome's missing-host error, without retaining its text.
          void this.api.runtime.lastError;
          if (this.nativePort !== port) return;
          this.nativePort = null; this.nativeState = 'missing'; this.previous = null; this.lastObservation = null;
          this.retryNativeAt = this.now() + 60000;
          this.enqueue(() => this.sendStatus()).catch(() => {});
        });
        port.postMessage({ v: 1, type: 'start', idleSeconds: this.state.settings.idleSeconds });
      } catch (_) {
        this.nativePort = null; this.nativeState = 'missing'; this.previous = null;
        this.retryNativeAt = this.now() + 60000;
        if (port) { try { port.disconnect(); } catch (_) { /* Failed startup left no usable port. */ } }
      }
    }

    async environment(native) {
      const environment = { idle: 'unavailable' };
      if (!this.live()) return environment;
      try { environment.idle = await this.api.idle.queryState(this.state.settings.idleSeconds); } catch (_) { return environment; }
      if (!this.live() || environment.idle !== 'active' || (native && (native.kind !== 'app' || !Core.isChrome(native.appId)))) return environment;
      try {
        environment.window = await this.api.windows.getLastFocused({ populate: false });
        if (!this.live() || !environment.window?.focused || environment.window.incognito) return environment;
        const tabs = await this.api.tabs.query({ active: true, windowId: environment.window.id });
        environment.tab = tabs.find(tab => tab.active && tab.windowId === environment.window.id) || null;
      } catch (_) { /* No focused, readable normal Chrome window is unavailable. */ }
      return environment;
    }

    async processNative(message, port) {
      if (port !== this.nativePort || !this.live() || this.state.settings.mode !== 'mac') return;
      const sample = Core.nativeSample(message);
      if (!sample || Math.abs(this.now() - sample.at) > Core.MAX_GAP) { this.previous = null; return; }
      const environment = await this.environment(sample);
      if (!this.live() || this.nativePort !== port) return;
      this.nativeState = 'connected';
      await this.record({ ...Core.observation(sample, environment, this.state.settings), at: sample.at });
    }

    async record(sample) {
      if (!this.live() || sample.at < this.context.startedAt || sample.at >= this.context.deadline || sample.at > this.now() + 1000) { this.previous = null; return; }
      if (this.previous && sample.at <= this.previous.at) return;
      const record = Core.interval(this.previous, sample, this.context);
      this.previous = sample;
      this.lastObservation = sample;
      if (!record) return;
      const next = clone(this.state), last = next.buffer.at(-1);
      if (last && last.segmentId === record.segmentId && last.endedAt === record.startedAt && Core.sameObservation(last, record)) last.endedAt = record.endedAt;
      else next.buffer.push({ id: this.id(), ...record });
      await this.save(next);
    }

    tick() {
      return this.enqueue(async () => {
        if (!this.live()) {
          this.stopSensors();
          const next = clone(this.state); this.flushInto(next); await this.save(next);
          await this.deliver(this.deliveryTarget);
          await this.sendStatus();
          return;
        }
        if (this.state.settings.mode === 'chrome') {
          const environment = await this.environment(null);
          if (this.live()) await this.record({ ...Core.observation(null, environment, this.state.settings), at: this.now() });
        }
        if (this.now() - this.lastContextRequest >= 15000) {
          this.lastContextRequest = this.now();
          await this.send(this.state.ownerClaim, { source: Core.EXTENSION_SOURCE, v: 1, type: 'request-context' });
        }
        if (this.now() - this.lastFlush >= 15000) {
          this.lastFlush = this.now();
          const next = clone(this.state); this.flushInto(next); await this.save(next);
          await this.deliver(this.deliveryTarget);
          await this.sendStatus();
        }
        if (this.lastObservation && this.now() - this.lastObservation.at > Core.MAX_GAP) this.previous = null;
      });
    }

    status(tabId) {
      let state, message;
      const enabled = this.state.settings.enabled, mode = this.state.settings.mode;
      const otherTab = tabId !== undefined && this.state.ownerClaim && this.state.ownerClaim.tabId !== tabId;
      if (this.error) { state = 'unavailable'; message = this.error; }
      else if (!enabled) { state = 'off'; message = 'Activity recording is off.'; }
      else if (this.state.settings.paused) { state = 'paused'; message = 'Activity recording is paused in the extension.'; }
      else if (otherTab) { state = 'other-tab'; message = 'Another Metron tab owns this focus session.'; }
      else if (!this.live()) { state = 'waiting'; message = 'Waiting for a live Metron focus session.'; }
      else if (mode === 'mac' && this.nativeState === 'missing') { state = 'setup-needed'; message = 'Mac helper is not connected. Install it or choose Chrome only.'; }
      else if (mode === 'mac' && this.nativeState !== 'connected') { state = 'waiting'; message = 'Connecting to the Mac helper.'; }
      else if (!this.lastObservation || this.now() - this.lastObservation.at > Core.MAX_GAP || this.lastObservation.kind === 'unavailable') { state = 'unavailable'; message = mode === 'chrome' ? 'Chrome only: no observable foreground Chrome activity.' : 'Mac helper connected; activity is currently unavailable.'; }
      else { state = 'recording'; message = mode === 'chrome' ? 'Recording · Chrome only' : 'Recording · Mac + Chrome'; }
      return { source: Core.EXTENSION_SOURCE, v: 1, type: 'status', enabled, paused: this.state.settings.paused, mode, state, message,
        pending: this.state.pending.reduce((sum, batch) => sum + batch.records.length, this.state.buffer.length), epoch: this.state.epoch, owner: !!this.state.ownerClaim && (tabId === undefined || this.state.ownerClaim.tabId === tabId) };
    }

    async send(target, packet) {
      if (!target) return false;
      try {
        const options = target.documentId ? { documentId: target.documentId } : { frameId: 0 };
        await this.api.tabs.sendMessage(target.tabId, { source: 'metron-activity-background', v: 1, payload: packet }, options);
        return true;
      } catch (_) { return false; }
    }

    async sendStatus() { return this.send(this.deliveryTarget || this.state.ownerClaim, this.status((this.deliveryTarget || this.state.ownerClaim)?.tabId)); }

    async deliver(target, force = false) {
      if (!target || (!force && this.now() - this.lastDelivery < 15000)) return;
      const batch = this.state.pending[0];
      if (!batch || batch.epoch !== this.state.epoch) return;
      this.lastDelivery = this.now();
      await this.send(target, { source: Core.EXTENSION_SOURCE, v: 1, type: 'batch', ...clone(batch) });
    }

    snapshot() { return { state: clone(this.state), context: this.context ? clone(this.context) : null, status: this.status() }; }
    dispose() { this.closed = true; this.stopSensors(); }
  }

  if (typeof module === 'object' && module.exports) module.exports = { ActivityCollector, STORAGE_KEY, HOST };
  else root.metronActivityCollector = new ActivityCollector(chrome);
})(globalThis);
