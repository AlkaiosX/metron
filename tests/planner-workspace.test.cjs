'use strict';
/* Planner workspace regression: actual index and local scripts, with no network.
   Tests behavior and DOM content; native dialogs are stubbed, and layout is not simulated. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, requestInterceptor, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const BASE = 'https://alkaiosx.github.io/metron/';
const ORIGIN = new URL(BASE).origin;
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const START = new Date('2026-12-09T08:00:00').getTime();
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
      window.structuredClone = structuredClone;
      window.confirm = () => true;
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


function anchoredMorning(f) {
  // Explicit 90/30/90 chain isolates inclusive accounting and kept-block display.
  // Fresh default data is tested separately; it has a 15-minute break and entry offset.
  f.eval(`(() => {
    let start = 540;
    for (const [index, block] of getDay().blocks.entries()) {
      block.minutes = [90,30,90][index]; block.remainingMs = block.minutes * 60000;
      block.startMinute = start; start += block.minutes;
    }
  })()`);
  const rows = plain(f.w.MetronAI.items(f.eval('currentDate')));
  assert.deepEqual(rows.map(row => [row.start, row.duration]), [[540,90],[630,30],[660,90]]);
  return rows;
}
function calendar(f) {
  return plain(f.eval('({days:state.days, activities:state.planner.days, timer:state.timer, entryTimer:state.entryTimer})'));
}
function propose(f, mode = 'keep') {
  f.click('#dmAIPlanner');
  f.click('[data-go="setup"]');
  assert.match(f.q('#aiExisting').closest('label').textContent, /started, completed, pinned and rated blocks stay/);
  f.input('#aiWorkHours', '8');
  f.input('#aiWorkStart', '09:00');
  f.input('#aiWorkEnd', '17:00');
  f.input('#aiExisting', mode);
  f.click('#aiGenerate');
  assert.equal(f.q('#aiSetupError'), null, 'valid routine reaches the preview');
  assert.ok(f.q('#aiApplyPlan'));
}

test('full-day Start slow includes the intro only once, including after a draft edit', async t => {
  const f=await fixture(t);
  f.click('#dmAIPlanner');
  f.click('[data-go="setup"]');
  f.input('#aiExisting','replace');
  f.input('#aiWorkHours','8');
  f.input('#aiRhythm','progressive');
  f.click('#aiGenerate');
  assert.ok(f.document.querySelectorAll('[data-draft-rhythm]').length>=3);
  f.input('[data-draft-rhythm]','balanced');
  f.click('#aiApplyPlan');
  const groups=plain(f.eval('state.planner.days[currentDate]')).filter(a=>a.rhythm.id==='progressive');
  assert.ok(groups.length>=2);
  assert.equal(groups[0].rhythm.introBreak,2);
  assert.ok(groups.slice(1).every(a=>a.rhythm.introBreak===undefined));
  const blocks=plain(f.eval('getDay().blocks'));
  assert.deepEqual(blocks.filter(b=>b.activityId===groups[0].id).slice(0,5).map(b=>b.minutes),[2,2,5,5,10]);
  assert.equal(blocks.filter(b=>b.title==='Write today’s goal').length,1);
});

test('fresh default preview exposes actual kept times and the remaining grid shortfall', async t => {
  const f = await fixture(t), before = calendar(f);
  propose(f);
  assert.deepEqual([...f.document.querySelectorAll('.ai-kept-time')].map(row => row.textContent),
    ['09:02–10:32', '10:32–10:47', '10:47–12:17']);
  assert.equal(f.q('[data-draft-start]').value, '12:30');
  assert.equal(f.q('#aiPreviewWork').textContent, '7h 45m of 8h');
  assert.match(f.q('#aiBudgetBreakdown').textContent, /3h 15m already scheduled \+ 4h 30m new/);
  assert.match(f.q('#aiPreviewUnplaced').textContent, /15m of your work budget is still unscheduled/);
  assert.doesNotMatch(f.q('#aiPreviewContext').textContent, /09:00–12:30 is already/);
  assert.deepEqual(calendar(f), before);
});

test('anchored 09–17 keep preview shows the entire morning and reconciles all eight hours', async t => {
  const f = await fixture(t), original = anchoredMorning(f), before = calendar(f);
  propose(f);
  const kept = [...f.document.querySelectorAll('[data-kept]')];
  assert.equal(kept.length, 3);
  assert.deepEqual(kept.map(row => row.querySelector('.ai-kept-time').textContent),
    ['09:00–10:30', '10:30–11:00', '11:00–12:30']);
  assert.deepEqual(kept.map(row => row.querySelector('b').textContent), original.map(row => row.title));
  assert.equal(f.q('.ai-kept').closest('details'), null, 'the kept calendar is visible without expanding a disclosure');
  assert.equal(f.q('#aiPreviewWork').textContent, '8h of 8h');
  assert.equal(f.q('#aiPreviewFocus').textContent, '6h 50m');
  assert.match(f.q('#aiBudgetBreakdown').textContent, /3h 30m already scheduled \+ 4h 30m new/);
  assert.match(f.q('#aiPreviewContext').textContent, /09:00–12:30 is already in your calendar\. New work starts at 12:30/);
  assert.equal(f.q('[data-draft-start]').value, '12:30');
  assert.equal(f.q('#aiPreviewUnplaced').textContent, '', 'the old false 30-minute warning is absent');
  assert.deepEqual(calendar(f), before, 'generating a preview does not alter the calendar or tracked time');
});

test('rebuild is a second preview from 09:00 and replaces nothing before approval', async t => {
  const f = await fixture(t);
  anchoredMorning(f);
  const before = calendar(f);
  propose(f);
  f.click('#aiRebuildPreview');
  assert.equal(f.document.querySelectorAll('[data-kept]').length, 0);
  assert.equal(f.q('[data-draft-start]').value, '09:00');
  assert.equal(f.q('#aiPreviewWork').textContent, '8h of 8h');
  assert.match(f.q('#aiBudgetBreakdown').textContent, /0m already scheduled \+ 8h new/);
  assert.match(f.q('#aiPreviewMode').textContent, /3 unstarted blocks will be replaced when you use this plan/);
  assert.deepEqual(calendar(f), before, 'rebuild is not an apply action');
  f.click('#aiBackSetup');
  assert.equal(f.q('#aiExisting').value, 'replace', 'routine controls reflect the chosen preview mode');
});

test('rebuild preserves started and pinned blocks through preview and apply', async t => {
  const f = await fixture(t);
  const original = anchoredMorning(f);
  f.eval(`(() => {
    const day = getDay(), started = day.blocks[0];
    started.trackedMs = 60000; started.remainingMs -= 60000;
    started.lockedSlot = {start:540, end:630};
    const pinned = MetronCore.activity({id:'pinned-appointment', title:'Pinned appointment',
      category:'life', kind:'other', start:780, duration:30, fixed:true, rhythm:{id:'continuous'}});
    state.planner.days[currentDate] = [pinned];
    day.blocks.push(...MetronCore.segments(pinned).map(spec => ({...freshBlock(spec),
      activityId:pinned.id, startMinute:pinned.start+spec.offset})));
  })()`);
  const before = calendar(f), date = f.eval('currentDate');
  propose(f);
  f.click('#aiRebuildPreview');
  const kept = [...f.document.querySelectorAll('[data-kept]')];
  assert.deepEqual(kept.map(row => row.dataset.kept), [original[0].id, 'pinned-appointment']);
  assert.ok(kept.every(row => /Protected/.test(row.textContent)));
  assert.equal(f.q('[data-draft-start]').value, '10:30');
  assert.deepEqual(calendar(f), before);
  f.click('#aiApplyPlan');
  assert.equal(f.q('#aiDialog').open, false);
  const after = calendar(f), started = after.days[date].blocks.find(b => b.id === original[0].id);
  assert.equal(started.trackedMs, 60000);
  assert.deepEqual(started.lockedSlot, {start:540, end:630});
  assert.ok(after.activities[date].some(a => a.id === 'pinned-appointment' && a.fixed));
  assert.equal(after.days[date].blocks.some(b => b.id === original[1].id || b.id === original[2].id), false);
  assert.ok(after.days[date].blocks.filter(b => b.id !== original[0].id).every(b => b.trackedMs === 0 && !b.done));
  assert.equal(after.timer, null, 'applying a plan does not start a timer');
  assert.equal(f.summary().today.focusMs, 60000, 'planned intervals do not become recorded focus');
});

test('editing and removing preview rows immediately recomputes totals and budget notices', async t => {
  const f = await fixture(t);
  anchoredMorning(f);
  const before = calendar(f);
  propose(f);
  const last = [...f.document.querySelectorAll('[data-draft-duration]')].at(-1);
  const lastSelector = `[data-draft-duration="${last.dataset.draftDuration}"]`;
  f.input(lastSelector, '60');
  assert.equal(f.q('#aiPreviewWork').textContent, '8h 30m of 8h');
  assert.match(f.q('#aiPreviewUnplaced').textContent, /30m over your work budget/);
  f.input(lastSelector, '15');
  assert.equal(f.q('#aiPreviewWork').textContent, '7h 45m of 8h');
  assert.match(f.q('#aiPreviewUnplaced').textContent, /15m of your work budget is still unscheduled/);
  assert.doesNotMatch(f.q('#aiPreviewUnplaced').textContent, /do not fit the full budget/, 'edited drafts do not retain a stale capacity claim');
  f.input(lastSelector, '30');
  assert.equal(f.q('#aiPreviewWork').textContent, '8h of 8h');
  assert.equal(f.q('#aiPreviewUnplaced').textContent, '');
  const rhythm = f.q('[data-draft-rhythm]');
  rhythm.value = 'continuous';
  rhythm.dispatchEvent(new f.w.Event('change', {bubbles:true}));
  assert.equal(f.q('#aiPreviewFocus').textContent, '7h 10m');
  f.click('[data-draft-remove]');
  assert.equal(f.q('#aiPreviewWork').textContent, '6h of 8h');
  assert.match(f.q('#aiPreviewUnplaced').textContent, /2h of your work budget is still unscheduled/);
  assert.deepEqual(calendar(f), before, 'draft edits stay separate from the calendar');
});

test('a current-day cutoff is explicit and a genuine shortfall remains visible', async t => {
  const f = await fixture(t, {now:new Date('2026-12-09T13:00:00').getTime()});
  anchoredMorning(f);
  propose(f);
  assert.equal(f.q('[data-draft-start]').value, '13:00');
  assert.match(f.q('#aiPreviewContext').textContent, /Today, new blocks can start only after 13:00/);
  assert.equal(f.q('#aiPreviewWork').textContent, '7h 30m of 8h');
  assert.match(f.q('#aiBudgetBreakdown').textContent, /3h 30m already scheduled \+ 4h new/);
  assert.match(f.q('#aiPreviewUnplaced').textContent, /30m of your work budget is still unscheduled/);
  assert.match(f.q('#aiPreviewUnplaced').textContent, /before 17:00/);
});
