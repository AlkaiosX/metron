/* Shared, dependency-free validation and interval rules. No browser data is stored here. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MetronActivityCore = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';
  const ORIGIN = 'https://alkaiosx.github.io';
  const PATH = '/metron/';
  const PAGE_SOURCE = 'metron-activity-page';
  const EXTENSION_SOURCE = 'metron-activity-extension';
  const MAX_GAP = 2500;
  const LEASE_MS = 90000;
  const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
  const MAX_RECORDS = 10000;
  const MAX_BATCH = 200;
  const KINDS = new Set(['app', 'site', 'idle', 'locked', 'unavailable', 'excluded']);
  const CHROME_IDS = new Set(['com.google.chrome', 'com.google.chrome.beta', 'com.google.chrome.canary', 'com.google.chrome.dev']);
  const plain = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const text = (value, max = 100) => typeof value === 'string' && value.length > 0 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value);
  const timestamp = value => Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000;

  function allowedURL(value) {
    try { const url = new URL(value); return url.origin === ORIGIN && url.pathname.startsWith(PATH); }
    catch (_) { return false; }
  }

  function domainFromURL(value) {
    if (typeof value !== 'string' || value.length > 16384) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
      return validDomain(url.hostname.toLowerCase().replace(/\.$/, ''));
    } catch (_) { return null; }
  }

  function validDomain(value) {
    if (typeof value !== 'string' || !value || value.length > 253 || value !== value.toLowerCase()) return null;
    if (!/^[a-z0-9.-]+$/.test(value) || value.includes('..')) return null;
    if (value.split('.').some(part => !part || part.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(part))) return null;
    return value;
  }

  function activeContext(value) {
    if (value === null) return null;
    if (!plain(value) || !['id', 'runId', 'blockId'].every(key => text(value[key]))) return undefined;
    if (typeof value.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.date)) return undefined;
    if (!timestamp(value.startedAt) || !timestamp(value.deadline) || value.deadline <= value.startedAt || value.deadline - value.startedAt > 86400000) return undefined;
    return { id: value.id, runId: value.runId, date: value.date, blockId: value.blockId, startedAt: value.startedAt, deadline: value.deadline };
  }

  function pageMessage(value) {
    if (!plain(value) || value.source !== PAGE_SOURCE || value.v !== 1 || !text(value.epoch)) return null;
    const base = { source: PAGE_SOURCE, v: 1, type: value.type, epoch: value.epoch };
    if (value.type === 'context') {
      const active = activeContext(value.active);
      return active === undefined ? null : { ...base, active };
    }
    if (value.type === 'request' || value.type === 'clear') return base;
    if (value.type === 'ack' && value.ok === true && text(value.requestId)) return { ...base, requestId: value.requestId, ok: true };
    return null;
  }

  function nativeSample(value) {
    if (!plain(value) || value.v !== 1 || value.type !== 'sample' || !timestamp(value.at)) return null;
    if (!['app', 'idle', 'locked', 'unavailable'].includes(value.kind)) return null;
    const sample = { at: value.at, kind: value.kind };
    if (value.kind === 'app') {
      if (!text(value.appId, 160) || !/^[a-zA-Z0-9._-]+$/.test(value.appId) || !text(value.label, 80)) return { at: value.at, kind: 'unavailable' };
      sample.appId = value.appId;
      sample.label = value.label.trim();
      if (!sample.label) return { at: value.at, kind: 'unavailable' };
    }
    return sample;
  }

  function exclusions(value, kind) {
    const items = typeof value === 'string' ? value.split(/[\n,]/) : Array.isArray(value) ? value : [];
    const result = [];
    for (const raw of items.slice(0, 100)) {
      if (typeof raw !== 'string') continue;
      const item = raw.trim().toLowerCase().replace(/\.$/, '');
      if (!item || (kind === 'domain' ? !validDomain(item) : !/^[a-z0-9._-]{1,160}$/.test(item))) continue;
      if (!result.includes(item)) result.push(item);
      if (result.length >= 50) break;
    }
    return result;
  }

  function settings(value) {
    value = plain(value) ? value : {};
    return { enabled: value.enabled === true, paused: value.paused === true, mode: value.mode === 'chrome' ? 'chrome' : 'mac', idleSeconds: 120,
      excludedApps: exclusions(value.excludedApps, 'app'), excludedDomains: exclusions(value.excludedDomains, 'domain') };
  }

  function isChrome(appId) { return typeof appId === 'string' && CHROME_IDS.has(appId.toLowerCase()); }

  function observation(native, environment, config) {
    const idle = environment.idle;
    if (idle === 'locked' || native?.kind === 'locked') return { kind: 'locked' };
    if (idle === 'idle' || native?.kind === 'idle') return { kind: 'idle' };
    if (idle !== 'active' || native?.kind === 'unavailable') return { kind: 'unavailable' };
    const appId = native?.appId || 'com.google.Chrome';
    if (native && config.excludedApps.includes(appId.toLowerCase())) return { kind: 'excluded' };
    if (native?.kind === 'app' && !isChrome(appId)) return { kind: 'app', appId, label: native.label };
    const win = environment.window, tab = environment.tab;
    if (!win?.focused) return { kind: 'unavailable' };
    if (win.incognito) return { kind: 'excluded' };
    if (!tab || tab.active !== true || tab.windowId !== win.id) return { kind: 'unavailable' };
    if (tab.incognito) return { kind: 'excluded' };
    if (config.excludedApps.includes(appId.toLowerCase())) return { kind: 'excluded' };
    const domain = domainFromURL(tab.url);
    if (!domain) return { kind: 'unavailable' };
    if (config.excludedDomains.some(item => domain === item || domain.endsWith('.' + item))) return { kind: 'excluded' };
    return { kind: 'site', appId: 'com.google.Chrome', label: 'Chrome', domain };
  }

  function sameObservation(a, b) { return a.kind === b.kind && a.appId === b.appId && a.label === b.label && a.domain === b.domain; }

  function interval(previous, current, context) {
    if (!previous || !current || !context || current.kind === 'unavailable' || current.at <= previous.at || current.at - previous.at > MAX_GAP) return null;
    const startedAt = Math.max(previous.at, context.startedAt);
    const endedAt = Math.min(current.at, context.deadline);
    if (endedAt <= startedAt) return null;
    const record = { segmentId: context.id, startedAt, endedAt, kind: previous.kind };
    if (previous.kind === 'app' || previous.kind === 'site') {
      record.appId = previous.appId;
      if (previous.label) record.label = previous.label;
      if (previous.kind === 'site') record.domain = previous.domain;
    }
    return record;
  }

  function storedRecord(value) {
    if (!plain(value) || !text(value.id) || !text(value.segmentId) || !timestamp(value.startedAt) || !timestamp(value.endedAt) || value.endedAt <= value.startedAt || !KINDS.has(value.kind)) return null;
    const record = { id: value.id, segmentId: value.segmentId, startedAt: value.startedAt, endedAt: value.endedAt, kind: value.kind };
    if (value.kind === 'app' || value.kind === 'site') {
      if (!text(value.appId, 160) || !/^[a-zA-Z0-9._-]+$/.test(value.appId)) return null;
      record.appId = value.appId;
      if (text(value.label, 80)) record.label = value.label;
      if (value.kind === 'site') {
        if (!validDomain(value.domain) || value.appId !== 'com.google.Chrome') return null;
        record.domain = value.domain;
      }
    }
    return record;
  }

  function extensionPacket(value) {
    if (!plain(value) || value.source !== EXTENSION_SOURCE || value.v !== 1) return null;
    if (value.type === 'request-context') return { source: EXTENSION_SOURCE, v: 1, type: 'request-context' };
    if (value.type === 'status') {
      if (typeof value.enabled !== 'boolean' || !['mac', 'chrome'].includes(value.mode) || !text(value.state, 32) || !text(value.message, 240)) return null;
      return { source: EXTENSION_SOURCE, v: 1, type: 'status', enabled: value.enabled, paused: value.paused === true, mode: value.mode, state: value.state, message: value.message,
        pending: Number.isSafeInteger(value.pending) ? Math.min(MAX_RECORDS, Math.max(0, value.pending)) : 0,
        epoch: text(value.epoch) ? value.epoch : null, owner: value.owner === true };
    }
    if (value.type !== 'batch' || !text(value.requestId) || !text(value.epoch) || !Array.isArray(value.records) || value.records.length > MAX_BATCH || !value.records.length) return null;
    const records = value.records.map(storedRecord);
    if (records.some(record => !record)) return null;
    return { source: EXTENSION_SOURCE, v: 1, type: 'batch', requestId: value.requestId, epoch: value.epoch, records };
  }

  return { ORIGIN, PATH, PAGE_SOURCE, EXTENSION_SOURCE, MAX_GAP, LEASE_MS, RETENTION_MS, MAX_RECORDS, MAX_BATCH, plain, text, timestamp,
    allowedURL, domainFromURL, validDomain, activeContext, pageMessage, nativeSample, exclusions, settings, isChrome, observation, sameObservation, interval, storedRecord, extensionPacket };
});
