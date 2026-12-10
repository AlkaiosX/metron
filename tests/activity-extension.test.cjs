const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const Core = require('../chrome-extension/activity-core.js');
const { ActivityCollector, STORAGE_KEY, HOST } = require('../chrome-extension/background.js');
const BASE = Date.UTC(2026, 11, 10, 12);
const SITE = 'https://alkaiosx.github.io/metron/';
const copy = value => JSON.parse(JSON.stringify(value));

function event() {
  const listeners = [];
  return { addListener: fn => listeners.push(fn), emit: (...args) => listeners.map(fn => fn(...args)), listeners };
}

function harness(initial = {}) {
  let time = BASE, sequence = 0, timerId = 0;
  const stored = copy(initial), sends = [], ports = [], intervals = new Map(), timeouts = new Map();
  const calls = { idle: 0, window: 0, tabs: 0, native: 0, writes: 0 };
  const environment = { idle: 'active', window: { id: 7, focused: true, incognito: false }, tab: { id: 30, windowId: 7, active: true, incognito: false, url: 'https://WWW.Example.com/private/document?secret=value#fragment', title: 'Private page title' }, failWrite: false, failSend: false, missingHost: false };
  const knownTabs = new Map([[1, { id: 1, url: SITE }], [2, { id: 2, url: SITE }]]);
  const clock = {
    setInterval(fn, delay) { const id = ++timerId; intervals.set(id, { fn, delay }); return id; },
    clearInterval(id) { intervals.delete(id); },
    setTimeout(fn, delay) { const id = ++timerId; timeouts.set(id, { fn, at: time + delay }); return id; },
    clearTimeout(id) { timeouts.delete(id); }
  };
  const api = {
    storage: { local: {
      async get(key) { return { [key]: stored[key] ? copy(stored[key]) : undefined }; },
      async set(value) { calls.writes++; if (environment.nextWrite) { const hook = environment.nextWrite; environment.nextWrite = null; await hook(); } if (environment.failWrite) throw new Error('Storage unavailable'); Object.assign(stored, copy(value)); },
      async setAccessLevel() {}
    } },
    runtime: {
      id: 'metron-test', onMessage: event(), getURL: name => 'chrome-extension://metron-test/' + name,
      connectNative(name) {
        calls.native++; assert.equal(name, HOST);
        if (environment.missingHost) throw new Error('Native host not installed');
        const port = { onMessage: event(), onDisconnect: event(), sent: [], disconnected: false,
          postMessage(message) { this.sent.push(copy(message)); },
          disconnect() { this.disconnected = true; this.onDisconnect.emit(); } };
        ports.push(port); return port;
      }
    },
    idle: { onStateChanged: event(), setDetectionInterval(seconds) { assert.equal(seconds, 120); }, async queryState(seconds) { assert.equal(seconds, 120); calls.idle++; if (environment.nextIdle) { const hook = environment.nextIdle; environment.nextIdle = null; await hook(); } return environment.idle; } },
    windows: { onFocusChanged: event(), async getLastFocused() { calls.window++; return copy(environment.window); } },
    tabs: {
      onRemoved: event(), onUpdated: event(), onActivated: event(),
      async get(id) { if (!knownTabs.has(id)) throw new Error('No tab'); return copy(knownTabs.get(id)); },
      async query(query) { calls.tabs++; assert.deepEqual(query, { active: true, windowId: 7 }); return [copy(environment.tab)]; },
      async sendMessage(tabId, message, options) { if (environment.failSend) throw new Error('Content script unavailable'); sends.push({ tabId, message: copy(message), options: copy(options) }); return { ok: true }; }
    }
  };
  const collector = new ActivityCollector(api, { now: () => time, id: () => 'record-' + (++sequence), clock });
  const sender = (tabId = 1, documentId = 'document-' + tabId) => ({ id: api.runtime.id, tab: { id: tabId, url: SITE, incognito: false }, frameId: 0, url: SITE, documentId, documentLifecycle: 'active' });
  const active = (overrides = {}) => ({ id: 'segment-one', runId: 'run-one', date: '2026-12-10', blockId: 'block-one', startedAt: BASE, deadline: BASE + 120000, ...overrides });
  const page = (packet, from = sender()) => collector.receive({ source: 'metron-activity-content', v: 1, payload: { source: Core.PAGE_SOURCE, v: 1, epoch: 'epoch-one', ...packet } }, from);
  const popup = (type = 'get', settings) => collector.receive({ source: 'metron-activity-popup', v: 1, type, settings }, { id: api.runtime.id, url: api.runtime.getURL('popup.html') });
  return { collector, api, environment, stored, calls, sends, ports, clock, intervals, timeouts, knownTabs, sender, active, page, popup,
    setTime: value => { time = value; },
    async sample(at, fields = {}) { time = at; const port = ports.at(-1); port.onMessage.emit({ v: 1, type: 'sample', at, kind: 'app', appId: 'com.google.Chrome', label: 'Google Chrome', ...fields }); await collector.chain; },
    async tick(at) { time = at; await collector.tick(); },
    async drain() { await collector.chain; },
    batches() { return sends.filter(send => send.message.payload.type === 'batch').map(send => send.message.payload); }
  };
}

test('domains contain only normalized HTTP(S) hostnames', () => {
  assert.equal(Core.domainFromURL('https://User:password@WWW.Example.COM:8443/path?q=secret#title'), 'www.example.com');
  assert.equal(Core.domainFromURL('https://example.com./x'), 'example.com');
  for (const value of ['file:///private/file', 'chrome://history', 'data:text/plain,secret', 'not a URL']) assert.equal(Core.domainFromURL(value), null);
  assert.equal(Core.allowedURL(SITE + '?x=1'), true);
  for (const value of ['https://alkaiosx.github.io/elsewhere/', 'https://alkaiosx.github.io/metron-evil/', 'http://alkaiosx.github.io/metron/', 'https://evil.example/metron/']) assert.equal(Core.allowedURL(value), false);
});

test('Chrome site attribution requires both the foreground app and focused window with selected tab', () => {
  const settings = Core.settings();
  const native = { kind: 'app', appId: 'com.google.Chrome', label: 'Google Chrome' };
  const env = { idle: 'active', window: { id: 3, focused: true }, tab: { active: true, windowId: 3, url: 'https://example.com/private' } };
  assert.deepEqual(Core.observation(native, env, settings), { kind: 'site', appId: 'com.google.Chrome', label: 'Chrome', domain: 'example.com' });
  assert.deepEqual(Core.observation(native, { ...env, window: { id: 3, focused: false } }, settings), { kind: 'unavailable' });
  assert.deepEqual(Core.observation(native, { ...env, tab: { ...env.tab, active: false } }, settings), { kind: 'unavailable' });
  assert.deepEqual(Core.observation(native, { ...env, tab: { ...env.tab, windowId: 9 } }, settings), { kind: 'unavailable' });
  assert.deepEqual(Core.observation({ kind: 'app', appId: 'com.apple.TextEdit', label: 'TextEdit' }, env, settings), { kind: 'app', appId: 'com.apple.TextEdit', label: 'TextEdit' });
  assert.deepEqual(Core.observation(null, { ...env, window: { focused: false } }, Core.settings({ excludedApps: ['com.google.Chrome'] })), { kind: 'unavailable' });
});

test('idle, lock, incognito and exclusions produce anonymous classifications', () => {
  const native = { kind: 'app', appId: 'com.google.Chrome', label: 'Chrome' };
  const env = { idle: 'active', window: { id: 1, focused: true }, tab: { active: true, windowId: 1, url: 'https://sub.example.com/secret' } };
  const settings = Core.settings({ excludedDomains: ['EXAMPLE.COM'], excludedApps: ['com.apple.mail'] });
  assert.deepEqual(Core.observation(native, env, settings), { kind: 'excluded' });
  assert.deepEqual(Core.observation(native, { ...env, tab: { ...env.tab, incognito: true } }, Core.settings()), { kind: 'excluded' });
  assert.deepEqual(Core.observation(native, { ...env, window: { ...env.window, incognito: true } }, Core.settings()), { kind: 'excluded' });
  assert.deepEqual(Core.observation(native, { ...env, idle: 'idle' }, settings), { kind: 'idle' });
  assert.deepEqual(Core.observation(native, { ...env, idle: 'locked' }, settings), { kind: 'locked' });
  assert.deepEqual(Core.observation({ kind: 'app', appId: 'com.apple.mail', label: 'Mail' }, env, settings), { kind: 'excluded' });
  assert.equal(Core.observation(native, { ...env, tab: { ...env.tab, url: 'https://notexample.com' } }, settings).kind, 'site');
  assert.deepEqual(Core.nativeSample({ v: 1, type: 'sample', at: BASE, kind: 'app', appId: 'invalid id', label: 'Mail' }), { at: BASE, kind: 'unavailable' });
});

test('intervals clip at focus boundaries, discard gaps and never bridge into unavailable', () => {
  const context = { id: 'segment', startedAt: BASE + 500, deadline: BASE + 1800 };
  const first = { at: BASE, kind: 'app', appId: 'com.apple.TextEdit', label: 'TextEdit' };
  assert.deepEqual(Core.interval(first, { ...first, at: BASE + 2000 }, context), { segmentId: 'segment', startedAt: BASE + 500, endedAt: BASE + 1800, kind: 'app', appId: 'com.apple.TextEdit', label: 'TextEdit' });
  assert.equal(Core.interval(first, { ...first, at: BASE + 2501 }, context), null);
  assert.equal(Core.interval(first, { at: BASE + 1000, kind: 'unavailable' }, context), null);
  assert.equal(Core.interval(first, first, context), null);
});

test('page schema rejects activation commands, bad times and oversized values', () => {
  const base = { source: Core.PAGE_SOURCE, v: 1, epoch: 'epoch', type: 'context', active: null };
  assert.deepEqual(Core.pageMessage({ ...base, enabled: true }).active, null);
  assert.equal(Core.pageMessage({ ...base, type: 'configure', enabled: true }), null);
  assert.equal(Core.pageMessage({ ...base, epoch: 'x'.repeat(101) }), null);
  assert.equal(Core.pageMessage({ ...base, active: { id: 's', runId: 'r', date: '2026-12-10', blockId: 'b', startedAt: '2026-12-10T00:00:00Z', deadline: BASE } }), null);
  assert.equal(Core.pageMessage({ ...base, type: 'ack', requestId: 'r', ok: false }), null);
});

test('default-off and enabled-without-live-context never query sensors or native host', async t => {
  const h = harness(); t.after(() => h.collector.dispose()); await h.collector.ready;
  assert.equal((await h.popup()).settings.enabled, false);
  await h.page({ type: 'context', active: h.active(), enabled: true });
  await h.tick(BASE + 1000);
  assert.deepEqual([h.calls.idle, h.calls.window, h.calls.tabs, h.calls.native], [0, 0, 0, 0]);
  await h.page({ type: 'context', active: null });
  await h.popup('configure', { enabled: true });
  await h.tick(BASE + 2000);
  assert.deepEqual([h.calls.idle, h.calls.window, h.calls.tabs, h.calls.native], [0, 0, 0, 0]);
});

test('untrusted sender, iframe and popup impersonation cannot enable capture', async t => {
  const h = harness(); t.after(() => h.collector.dispose()); await h.collector.ready;
  assert.equal((await h.page({ type: 'context', active: h.active() }, { ...h.sender(), url: 'https://example.com/' })).ok, false);
  assert.equal((await h.page({ type: 'context', active: h.active() }, { ...h.sender(), frameId: 1 })).ok, false);
  assert.equal((await h.page({ type: 'context', active: h.active() }, { ...h.sender(), tab: { ...h.sender().tab, incognito: true } })).ok, false);
  assert.equal((await h.collector.receive({ source: 'metron-activity-popup', type: 'configure', settings: { enabled: true } }, h.sender())).ok, false);
  assert.equal(h.collector.snapshot().state.settings.enabled, false);
  assert.equal(h.calls.native, 0);
});

test('native recording aggregates adjacent samples and excludes all full URLs and titles', async t => {
  const h = harness(); t.after(() => h.collector.dispose()); await h.collector.ready;
  await h.page({ type: 'context', active: h.active() }); await h.popup('configure', { enabled: true });
  assert.deepEqual(h.ports[0].sent[0], { v: 1, type: 'start', idleSeconds: 120 });
  await h.sample(BASE); await h.sample(BASE + 1000); await h.sample(BASE + 2000);
  let records = h.collector.snapshot().state.buffer;
  assert.equal(records.length, 1); assert.equal(records[0].endedAt - records[0].startedAt, 2000);
  assert.equal(records[0].domain, 'www.example.com');
  const serialized = JSON.stringify(h.stored);
  for (const secret of ['private/document', 'secret=value', 'Private page title', 'https://WWW']) assert.equal(serialized.includes(secret), false);
  h.environment.idle = 'locked';
  await h.sample(BASE + 3000); await h.sample(BASE + 4000);
  records = h.collector.snapshot().state.buffer;
  assert.equal(records.at(-1).kind, 'locked'); assert.equal('domain' in records.at(-1), false);
  assert.equal(h.collector.snapshot().status.state, 'recording');
});

test('missing helper reports setup-needed and requires explicit Chrome-only mode', async t => {
  const h = harness(); t.after(() => h.collector.dispose()); await h.collector.ready;
  h.environment.missingHost = true;
  await h.page({ type: 'context', active: h.active() }); await h.popup('configure', { enabled: true });
  await h.tick(BASE + 1000); await h.tick(BASE + 2000);
  assert.equal(h.collector.snapshot().status.state, 'setup-needed');
  assert.equal(h.calls.idle, 0); assert.equal(h.collector.snapshot().state.buffer.length, 0);
  await h.popup('configure', { mode: 'chrome' });
  await h.tick(BASE + 3000); await h.tick(BASE + 4000);
  assert.equal(h.collector.snapshot().state.buffer[0].kind, 'site');
  assert.equal(h.calls.native, 1);
  h.environment.window.focused = false;
  await h.tick(BASE + 5000); await h.tick(BASE + 6000);
  assert.equal(h.collector.snapshot().status.state, 'unavailable');
  assert.equal(h.collector.snapshot().state.buffer.at(-1).domain, 'www.example.com');
  // Consecutive unavailable observations are deliberately left as unobserved gaps.
});

test('pause, off and exact expiry disconnect native capture and prevent subsequent sensor calls', async t => {
  const h = harness(); t.after(() => h.collector.dispose()); await h.collector.ready;
  await h.page({ type: 'context', active: h.active({ deadline: BASE + 10000 }) }); await h.popup('configure', { enabled: true });
  await h.sample(BASE); await h.sample(BASE + 1000);
  await h.popup('configure', { paused: true });
  assert.equal(h.ports[0].disconnected, true); assert.equal(h.ports[0].sent.at(-1).type, 'stop');
  const count = h.calls.idle; await h.tick(BASE + 2000); assert.equal(h.calls.idle, count);
  await h.popup('configure', { paused: false }); await h.sample(BASE + 3000);
  await h.tick(BASE + 10000);
  assert.equal(h.ports.at(-1).disconnected, true); assert.equal(h.collector.snapshot().status.state, 'waiting');
  const after = h.calls.idle; await h.tick(BASE + 12000); assert.equal(h.calls.idle, after);
  await h.page({ type: 'context', active: h.active({ id: 'segment-two', startedAt: BASE + 12000 }) });
  await h.popup('configure', { enabled: false });
  const offCount = h.calls.idle; await h.tick(BASE + 13000); assert.equal(h.calls.idle, offCount);
});

test('suspension and native unavailable samples do not stretch the previous app interval', async t => {
  const h = harness(); t.after(() => h.collector.dispose()); await h.collector.ready;
  await h.page({ type: 'context', active: h.active() }); await h.popup('configure', { enabled: true });
  await h.sample(BASE); await h.sample(BASE + 1000);
  await h.sample(BASE + 4000, { kind: 'unavailable' });
  await h.sample(BASE + 5000); await h.sample(BASE + 6000);
  const records = h.collector.snapshot().state.buffer;
  assert.deepEqual(records.map(record => [record.kind, record.startedAt - BASE, record.endedAt - BASE]), [['site', 0, 1000], ['unavailable', 4000, 5000], ['site', 5000, 6000]]);
  await h.tick(BASE + 91000);
  assert.equal(h.ports.at(-1).disconnected, true); assert.equal(h.collector.snapshot().status.state, 'waiting');
});

test('pending batches retry with stable IDs until ack, including after worker restart', async t => {
  const h = harness(); t.after(() => h.collector.dispose()); await h.collector.ready;
  await h.page({ type: 'context', active: h.active() }); await h.popup('configure', { enabled: true, mode: 'chrome' });
  await h.tick(BASE + 1000); await h.tick(BASE + 2000);
  await h.page({ type: 'request' });
  const first = h.batches().at(-1); assert.equal(first.records.length, 1);
  await h.page({ type: 'request' }); assert.deepEqual(h.batches().at(-1), first);
  const saved = copy(h.stored); h.collector.dispose();
  const restarted = harness(saved); t.after(() => restarted.collector.dispose()); await restarted.collector.ready;
  await restarted.page({ type: 'request' });
  assert.deepEqual(restarted.batches().at(-1), first);
  assert.deepEqual([restarted.calls.idle, restarted.calls.window, restarted.calls.tabs, restarted.calls.native], [0, 0, 0, 0]);
  await restarted.page({ type: 'ack', requestId: first.requestId, ok: true });
  assert.equal(restarted.collector.snapshot().state.pending.length, 0);
  await restarted.page({ type: 'request' }); assert.equal(restarted.batches().length, 1);
});

test('failed delivery and failed acknowledgement persistence retain the outbox', async t => {
  const h = harness(); t.after(() => h.collector.dispose()); await h.collector.ready;
  await h.page({ type: 'context', active: h.active() }); await h.popup('configure', { enabled: true, mode: 'chrome' });
  await h.tick(BASE + 1000); await h.tick(BASE + 2000);
  h.environment.failSend = true; await h.page({ type: 'request' });
  assert.equal(h.collector.snapshot().state.pending.length, 1);
  const batch = h.collector.snapshot().state.pending[0];
  h.environment.failWrite = true;
  await assert.rejects(h.page({ type: 'ack', requestId: batch.requestId, ok: true }));
  assert.equal(h.collector.snapshot().state.pending.length, 1);
  assert.equal(h.stored[STORAGE_KEY].pending.length, 1);
  assert.equal(h.collector.snapshot().status.state, 'unavailable');
  h.environment.failWrite = false; h.environment.failSend = false;
  await h.page({ type: 'ack', requestId: batch.requestId, ok: true });
  assert.equal(h.collector.snapshot().state.pending.length, 0);
});

test('clear rotates epoch, removes queued history and rejects stale contexts and acknowledgements', async t => {
  const h = harness(); t.after(() => h.collector.dispose()); await h.collector.ready;
  await h.page({ type: 'context', active: h.active() }); await h.popup('configure', { enabled: true, mode: 'chrome' });
  await h.tick(BASE + 1000); await h.tick(BASE + 2000); await h.page({ type: 'request' });
  const old = h.batches().at(-1);
  await h.page({ type: 'clear', epoch: 'epoch-two' });
  assert.equal(h.collector.snapshot().state.pending.length, 0); assert.equal(h.collector.snapshot().state.epoch, 'epoch-two');
  assert.equal((await h.page({ type: 'context', active: h.active() })).ok, false);
  assert.equal((await h.page({ type: 'ack', requestId: old.requestId, ok: true })).ok, false);
  assert.equal(h.collector.snapshot().state.epoch, 'epoch-two');
  assert.equal(h.collector.snapshot().context, null);
});

test('single tab ownership blocks duplicate capture and stale reload documents', async t => {
  const h = harness(); t.after(() => h.collector.dispose()); await h.collector.ready;
  await h.page({ type: 'context', active: h.active() }); await h.popup('configure', { enabled: true });
  assert.equal((await h.page({ type: 'context', active: h.active() }, h.sender(2))).status.state, 'other-tab');
  assert.equal(h.calls.native, 1);
  assert.equal((await h.page({ type: 'context', epoch: 'different-epoch', active: h.active() }, h.sender(2))).ok, false);
  assert.equal(h.collector.snapshot().state.epoch, 'epoch-one');
  await h.page({ type: 'clear' }, h.sender(2));
  assert.equal(h.collector.snapshot().state.ownerClaim.tabId, 1);
  h.api.tabs.onUpdated.emit(1, { status: 'loading' }); await h.drain();
  assert.equal(h.ports[0].disconnected, true); assert.equal(h.collector.snapshot().context, null);
  assert.equal((await h.page({ type: 'context', active: h.active() }, h.sender(1))).ok, false);
  await h.page({ type: 'context', active: h.active() }, h.sender(1, 'reloaded-document'));
  assert.equal(h.calls.native, 2);
  h.knownTabs.delete(1); h.api.tabs.onRemoved.emit(1); await h.drain();
  await h.page({ type: 'context', active: h.active() }, h.sender(2));
  assert.equal(h.collector.snapshot().state.ownerClaim.tabId, 2); assert.equal(h.calls.native, 3);
});

test('deadline disconnects native host even while a sensor API is awaiting a response', async t => {
  const h = harness(); t.after(() => h.collector.dispose()); await h.collector.ready;
  await h.page({ type: 'context', active: h.active({ deadline: BASE + 3000 }) }); await h.popup('configure', { enabled: true });
  let release, entered;
  const waiting = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  h.environment.nextIdle = () => { entered(); return waiting; };
  const sample = h.sample(BASE + 1000);
  await started;
  h.setTime(BASE + 3000);
  const deadline = [...h.timeouts.values()].find(timeout => timeout.at === BASE + 3000);
  deadline.fn();
  assert.equal(h.ports[0].disconnected, true);
  release(); await sample; await h.drain();
  assert.equal(h.calls.window, 0); assert.equal(h.collector.snapshot().state.buffer.length, 0);
});

test('tab removal during context persistence cannot reconnect a closed owner', async t => {
  const h = harness(); t.after(() => h.collector.dispose()); await h.collector.ready;
  await h.popup('configure', { enabled: true });
  let release, entered;
  const waiting = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  h.environment.nextWrite = () => { entered(); return waiting; };
  const context = h.page({ type: 'context', active: h.active() });
  await started;
  h.knownTabs.delete(1); h.api.tabs.onRemoved.emit(1);
  release();
  assert.equal((await context).ok, false); await h.drain();
  assert.equal(h.calls.native, 0); assert.equal(h.collector.snapshot().context, null);
  assert.equal(h.collector.snapshot().state.ownerClaim, null);
});

test('popup Off disconnects immediately even while sensor work is pending', async t => {
  const h = harness(); t.after(() => h.collector.dispose()); await h.collector.ready;
  await h.page({ type: 'context', active: h.active() }); await h.popup('configure', { enabled: true });
  let release, entered;
  const waiting = new Promise(resolve => { release = resolve; });
  const started = new Promise(resolve => { entered = resolve; });
  h.environment.nextIdle = () => { entered(); return waiting; };
  const sample = h.sample(BASE + 1000);
  await started;
  const off = h.popup('configure', { enabled: false });
  assert.equal(h.ports[0].disconnected, true);
  release(); await sample; await off;
  assert.equal(h.calls.window, 0); assert.equal(h.collector.snapshot().state.settings.enabled, false);
  assert.equal(h.collector.snapshot().state.buffer.length, 0);
});

test('pending retention and record cap are bounded during restore', async t => {
  const make = (id, endedAt = BASE) => ({ id: 'id-' + id, segmentId: 'segment', startedAt: endedAt - 1000, endedAt, kind: 'idle' });
  const pending = [];
  for (let batch = 0; batch < 51; batch++) pending.push({ requestId: 'batch-' + batch, epoch: 'epoch-one', records: Array.from({ length: 200 }, (_, i) => make(batch * 200 + i)) });
  pending.unshift({ requestId: 'old', epoch: 'epoch-one', records: [make('old', BASE - Core.RETENTION_MS - 1)] });
  const h = harness({ [STORAGE_KEY]: { settings: {}, epoch: 'epoch-one', pending, buffer: [] } }); t.after(() => h.collector.dispose()); await h.collector.ready;
  const state = h.collector.snapshot().state;
  assert.equal(state.pending.reduce((sum, batch) => sum + batch.records.length, 0), 10000);
  assert.equal(state.pending.some(batch => batch.requestId === 'old'), false); assert.equal(state.dropped, 200);
});

test('content relay validates window source, origin and schema while preserving mini timer controls', async () => {
  const sent = [], posted = [], messages = [], runtimeListeners = [], clicked = [];
  const window = { addEventListener(type, fn) { if (type === 'message') messages.push(fn); }, postMessage(packet, origin) { posted.push({ packet, origin }); } }; window.top = window;
  const context = { MetronActivityCore: Core, window, location: { href: SITE }, Date, setTimeout: fn => fn(), getComputedStyle: () => ({ display: 'block' }),
    document: { getElementById(id) { return { textContent: '', hidden: false, click() { clicked.push(id); } }; }, querySelectorAll: () => [] },
    chrome: { runtime: { id: 'test', onMessage: { addListener: fn => runtimeListeners.push(fn) }, async sendMessage(message) { sent.push(message); return { ok: true }; } } } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../chrome-extension/content.js'), 'utf8'), context);
  assert.equal(posted[0].packet.type, 'request-context'); assert.equal(posted[0].origin, Core.ORIGIN);
  const packet = { source: Core.PAGE_SOURCE, v: 1, type: 'context', epoch: 'epoch', active: null };
  messages[0]({ source: {}, origin: Core.ORIGIN, data: packet });
  messages[0]({ source: window, origin: 'https://evil.example', data: packet });
  messages[0]({ source: window, origin: Core.ORIGIN, data: { ...packet, type: 'configure', enabled: true } });
  assert.equal(sent.length, 0);
  messages[0]({ source: window, origin: Core.ORIGIN, data: packet });
  assert.equal(sent.length, 1); assert.equal(sent[0].payload.type, 'context');
  runtimeListeners[0]({ source: 'metron-mini', type: 'toggle' }, { id: 'test' }, () => {});
  runtimeListeners[0]({ source: 'metron-mini', type: 'finish' }, { id: 'test' }, () => {});
  assert.deepEqual(clicked, ['minimalToggle', 'minimalFinish']);
  await Promise.resolve();
});
