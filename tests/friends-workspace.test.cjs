'use strict';
/* Full local-app regression: actual index + scripts and styles, served by an in-memory
   local-file resource interceptor. No OAuth, network, service worker, or layout simulation. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, requestInterceptor, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const BASE = 'https://alkaiosx.github.io/metron/';
const ORIGIN = new URL(BASE).origin;
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const START = new Date('2026-12-09T12:00:00').getTime();
const plain = value => JSON.parse(JSON.stringify(value));
const turn = () => new Promise(resolve => setImmediate(resolve));

function localResources(requests, outside) {
  return { interceptors: [requestInterceptor(request => {
    const url = request.url;
    const parsed = new URL(url);
    if (parsed.origin !== ORIGIN || !parsed.pathname.startsWith('/metron/')) {
      outside.push({ kind: 'resource', url });
      throw new Error('Network access is forbidden in this regression fixture.');
    }
    const relative = decodeURIComponent(parsed.pathname.slice('/metron/'.length));
    const file = path.resolve(ROOT, relative);
    if (!file.startsWith(ROOT + path.sep)) throw new Error('Resource left the repository.');
    requests.push(relative);
    const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript'
      : file.endsWith('.jpeg') ? 'image/jpeg' : file.endsWith('.png') ? 'image/png' : 'application/octet-stream';
    return new Response(fs.readFileSync(file), { status: 200, headers: { 'content-type': type } });
  })] };
}

async function fixture(t, options = {}) {
  const requests = [], outside = [], errors = [], cssWarnings = [];
  const clock = { now: options.now ?? START };
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => {
    // CSS parsing is outside these behavioral checks; JS exceptions are always failures.
    if (error.type === 'css-parsing') cssWarnings.push(error.message);
    else errors.push(error.message);
  });
  const dom = new JSDOM(html, {
    url: BASE, runScripts: 'dangerously', pretendToBeVisual: true,
    resources: localResources(requests, outside), virtualConsole,
    beforeParse(window) {
      const NativeDate = window.Date;
      window.Date = class extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [clock.now])); }
        static now() { return clock.now; }
      };
      window.addEventListener('error', event => errors.push(event.error?.message || event.message));
      window.addEventListener('unhandledrejection', event => errors.push(String(event.reason)));
      window.matchMedia = query => ({ media: query, matches: false, onchange: null,
        addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } });
      window.scrollTo = () => {};
      window.HTMLElement.prototype.scrollIntoView = function () {};
      window.HTMLElement.prototype.scrollTo = function () {};
      window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
      window.HTMLDialogElement.prototype.close = function () {
        if (!this.open) return;
        this.removeAttribute('open'); this.dispatchEvent(new window.Event('close'));
      };
      const rejectNetwork = (kind, url) => {
        outside.push({ kind, url: String(url) });
        return new Error('Network access is forbidden in this regression fixture.');
      };
      window.fetch = url => Promise.reject(rejectNetwork('fetch', url));
      window.XMLHttpRequest.prototype.open = function (method, url) { throw rejectNetwork('xhr', url); };
      window.WebSocket = class { constructor(url) { throw rejectNetwork('websocket', url); } };
      window.navigator.sendBeacon = url => { rejectNetwork('beacon', url); return false; };
      if (options.record) window.localStorage.setItem('metron.local.record', options.record);
    }
  });
  const w = dom.window, document = w.document;
  t.after(() => {
    w.close();
    assert.deepEqual(errors, [], 'no uncaught app errors or unimplemented platform calls');
    assert.deepEqual(outside, [], 'the local guest app made no network request');
  });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Local app did not finish loading.')), 5000);
    w.addEventListener('load', () => { clearTimeout(timeout); resolve(); }, { once: true });
  });
  await turn();
  assert.deepEqual(errors, [], 'all real scripts must initialize');
  assert.ok(w.MetronUX, 'the lazy Clarity script must finish loading');
  const q = selector => document.querySelector(selector);
  const click = selector => { const node = q(selector); assert.ok(node, selector); node.click(); };
  const input = (selector, value) => {
    const node = q(selector); assert.ok(node, selector); node.value = value;
    node.dispatchEvent(new w.Event('input', { bubbles: true }));
  };
  const submit = selector => q(selector).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  return { w, document, q, click, input, submit, requests, outside, errors, cssWarnings, clock,
    eval: source => w.eval(source),
    saved: () => JSON.parse(w.localStorage.getItem('metron.local.record')),
    summary: () => plain(w.eval('MetronFriendsCore.buildSummary(state)')),
    totals: () => plain(w.eval('MetronFriendsCore.displayTotals(MetronFriendsCore.buildSummary(state))')),
    advance(ms) { clock.now += ms; w.tick(); } };
}

test('actual app, Clarity and Friends start with only local resources and no Firebase SDK', async t => {
  const f = await fixture(t);
  for (const file of ['static/local.js', 'static/workspace.js', 'static/metron.js', 'static/clarity.js',
    'static/friends-core.js', 'static/friends.js', 'static/friends-ui.js', 'static/friends.css']) {
    assert.ok(f.requests.includes(file), `${file} was served from this repository`);
  }
  assert.equal(f.requests.some(file => /friends-firebase|firebase-app|firebase-auth|firebase-firestore/.test(file)), false);
  assert.equal(f.w.MetronFriends.snapshot().phase, 'idle');
  assert.equal(f.w.MetronFriends.snapshot().deviceSharing, false);
  assert.equal(f.q('#mtFriendsOpen').getAttribute('aria-haspopup'), 'dialog');
  assert.equal(f.q('#mtFriendsDialog').open, false);
  assert.ok(f.q('#minimalToggle'));
  assert.ok(f.q('#minimalFinish'));
  assert.ok(f.q('#uxGrid'));
  assert.equal(f.q('#saveStatus').dataset.state, 'saved');
});

test('guest notes and timer start/pause persist through the actual workspace handlers', async t => {
  const f = await fixture(t);
  f.input('#deliverable', 'Private working draft');
  const today = f.eval('dateKey()');
  assert.equal(f.saved().data.days[today].deliverable, 'Private working draft');
  const original = plain(f.eval('getSelected()'));
  f.click('#minimalToggle');
  assert.equal(f.saved().data.timer.blockId, original.id);
  assert.equal(f.saved().data.timer.startedAt, START);
  assert.equal(f.saved().data.timer.deadline, START + original.remainingMs);
  f.advance(45000);
  assert.equal(f.totals().todayMs, original.trackedMs + 45000);
  assert.equal(f.summary().today.focusMs, original.trackedMs);
  f.click('#minimalToggle');
  assert.equal(f.saved().data.timer, null);
  const after = f.saved().data.days[today].blocks.find(b => b.id === original.id);
  assert.equal(after.trackedMs, original.trackedMs + 45000);
  assert.equal(after.remainingMs, original.remainingMs - 45000);
  assert.equal(f.summary().today.focusMs, after.trackedMs);
  assert.equal(f.totals().todayMs, f.eval('showingUpTime(getDay(), currentDate)'));
  assert.equal(JSON.stringify(f.summary()).includes('Private working draft'), false);
  assert.equal(f.w.MetronFriends.snapshot().phase, 'idle');
  assert.equal(f.w.MetronFriends.snapshot().ownSummary, null);
  assert.deepEqual(f.outside, []);
});

test('the actual timer completes once at its deadline without starting the next block', async t => {
  const f = await fixture(t);
  const before = plain(f.eval('getSelected()'));
  f.click('#minimalToggle');
  f.advance(before.remainingMs + 120000);
  const completed = plain(f.eval('getSelected()'));
  assert.equal(f.eval('state.timer'), null);
  assert.equal(completed.done, true);
  assert.equal(completed.remainingMs, 0);
  assert.equal(completed.trackedMs, before.trackedMs + before.remainingMs);
  assert.equal(completed.completedAt, START + before.remainingMs);
  assert.equal(f.summary().active, null);
  assert.equal(f.totals().todayMs, completed.trackedMs);
  f.advance(60000);
  assert.equal(f.eval('getSelected().trackedMs'), completed.trackedMs);
  assert.equal(f.eval('state.timer'), null);
});

test('manual work and tiny timers match app totals while a break adds no focus', async t => {
  const f = await fixture(t);
  f.click('#openTimeLog');
  f.q('#manualMinutes').value = '10';
  f.q('#manualLabel').value = 'Private manually recorded task';
  f.submit('#timeLogForm');
  assert.equal(f.summary().today.manualMs, 10 * 60000);
  assert.equal(f.q('#timeLogDialog').open, false);

  f.click('#startTiny');
  assert.equal(f.q('#entryDialog').open, true);
  f.advance(30000);
  assert.equal(f.summary().active.type, 'entry');
  assert.equal(f.totals().todayMs, 10 * 60000 + 30000);
  f.click('#entryToggle');
  f.click('#closeEntry');
  assert.equal(f.summary().today.entryMs, 30000);
  assert.equal(f.summary().active, null);

  f.eval('selectBlock(getDay().blocks.find(b => b.type === "break").id)');
  f.click('#minimalToggle');
  f.advance(30000);
  assert.equal(f.eval('!!state.timer'), true);
  assert.equal(f.summary().active, null);
  assert.equal(f.totals().todayMs, 10 * 60000 + 30000);
  f.click('#minimalToggle');
  assert.equal(f.eval('getSelected().trackedMs'), 30000);
  assert.equal(f.totals().todayMs, f.eval('showingUpTime(getDay(), currentDate)'));
  assert.equal(JSON.stringify(f.summary()).includes('Private manually recorded task'), false);
  assert.equal(f.w.MetronFriends.snapshot().phase, 'idle');
});

test('reloading the actual local record preserves notes and elapsed time without cloud opt-in', async t => {
  const first = await fixture(t);
  first.input('#deliverable', 'Keep this local goal');
  first.click('#minimalToggle');
  first.advance(55000);
  first.click('#minimalToggle');
  const record = first.w.localStorage.getItem('metron.local.record');
  const previousId = first.eval('getSelected().id');
  const restored = await fixture(t, { record, now: first.clock.now });
  assert.equal(restored.eval('getDay().deliverable'), 'Keep this local goal');
  assert.equal(restored.eval('getSelected().id'), previousId);
  assert.equal(restored.eval('getSelected().trackedMs'), 55000);
  assert.equal(restored.eval('state.timer'), null);
  assert.equal(restored.totals().todayMs, 55000);
  assert.equal(restored.w.MetronFriends.snapshot().phase, 'idle');
  assert.equal(restored.w.MetronFriends.snapshot().ownSummary, null);
  assert.equal(restored.requests.some(file => file.includes('friends-firebase')), false);
});

test('the local storage apply hook still updates the real workspace and summary', async t => {
  const f = await fixture(t);
  const oldValue = f.w.localStorage.getItem('metron.local.record');
  const previous = JSON.parse(oldValue), replacement = plain(f.eval('state'));
  const today = f.eval('dateKey()');
  replacement.days[today].deliverable = 'Edit from another local tab';
  replacement.days[today].manualSessions = [{ id: 'manual', ms: 180000, label: 'Private label', createdAt: START }];
  const newValue = JSON.stringify({ data: replacement, revision: previous.revision + 1, updatedAt: START });
  f.w.localStorage.setItem('metron.local.record', newValue);
  f.w.dispatchEvent(new f.w.StorageEvent('storage', { key: 'metron.local.record', oldValue, newValue,
    storageArea: f.w.localStorage, url: BASE }));
  assert.equal(f.eval('getDay().deliverable'), 'Edit from another local tab');
  assert.equal(f.summary().today.manualMs, 180000);
  assert.equal(f.totals().todayMs, f.eval('showingUpTime(getDay(), currentDate)'));
  assert.equal(f.w.ThesisCloud.pending, false);
  assert.equal(f.w.MetronFriends.snapshot().phase, 'idle');
});

test('Friends opens offline with a handled message and leaves local planning usable', async t => {
  const f = await fixture(t);
  Object.defineProperty(f.w.navigator, 'onLine', { configurable: true, value: false });
  f.click('#mtFriendsOpen');
  await turn();
  assert.equal(f.q('#mtFriendsDialog').open, true);
  assert.equal(f.w.MetronFriends.snapshot().errorCode, 'metron/offline');
  assert.match(f.q('#mtFriendsStatus').textContent, /Connect to the internet.*local planner still works/i);
  assert.equal(f.requests.some(file => file.includes('friends-firebase')), false);
  f.click('#mtFriendsClose');
  f.input('#deliverable', 'Offline notes still save');
  f.click('#minimalToggle');
  f.advance(15000);
  f.click('#minimalToggle');
  assert.equal(f.saved().data.days[f.eval('dateKey()')].deliverable, 'Offline notes still save');
  assert.equal(f.totals().todayMs, 15000);
  assert.equal(f.w.MetronFriends.snapshot().ownSummary, null);
});
