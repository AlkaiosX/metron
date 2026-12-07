'use strict';
/* Required completion feedback through the real local workspace and UI scripts.
   No network, OAuth, service worker, or layout simulation is used. */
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

async function until(check, message) {
  const deadline = Date.now() + 1500;
  while (!check()) {
    if (Date.now() >= deadline) assert.fail(message);
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

function seed(f, options = {}) {
  f.w.__completionSeed = options;
  f.eval(`(() => {
    const s = window.__completionSeed;
    window.MetronCompletionFeedback.lock();
    currentDate = s.date || dateKey();
    const d = getDay();
    d.blocks = (s.blocks || [
      {id:'first',title:'First work block',type:'writing',minutes:1,startMinute:720},
      {id:'next',title:'Next work block',type:'analysis',minutes:2,startMinute:721}
    ]).map((b,index)=>({...freshBlock({title:'Work '+index,type:'writing',minutes:1,...b}),...b}));
    d.selectedId = s.selectedId || d.blocks[0]?.id || null;
    state.timer = null; state.entryTimer = null;
    state.assistant = MetronPlannerEngine.normalize({consent:{enabled:s.learning===true,updatedAt:Date.now()}});
    state.planner.days[currentDate] = s.activities || [];
    save(); renderDaily(); window.MetronUX.refresh();
    delete window.__completionSeed;
  })()`);
}

const ratingSelector = rating => `[data-completion-rating="${rating}"]`;
async function shown(f) {
  await until(() => f.q('#completionFeedbackDialog')?.open, 'a new work completion must open its feedback dialog');
  assert.equal(f.document.querySelectorAll('#completionFeedbackDialog').length, 1);
  assert.equal(f.q('#completionFeedbackDialog').querySelectorAll('[data-completion-rating]').length, 3);
  return f.pending();
}
async function answer(f, rating) {
  f.click(ratingSelector(rating));
  await until(() => !f.pending() && !f.q('#completionFeedbackDialog').open, 'a successfully saved rating must close the prompt');
}

test('automatic focus completion requires one answer, preserves exact time, and leaves learning off', async t => {
  const f = await fixture(t);
  seed(f);
  f.click('#minimalToggle');
  f.advance(90000);
  const pending = await shown(f);
  assert.equal(pending.block.id, 'first');
  assert.equal(pending.date, '2026-12-09');
  assert.equal(pending.block.completedAt, START + 60000);
  assert.equal(pending.block.trackedMs, 60000);
  assert.equal(pending.block.completionFeedback.rating, null);
  assert.equal(f.state().timer, null);
  assert.equal(f.eval('guardBlockFeedback()'), false);
  f.click('#minimalToggle');
  assert.equal(f.state().timer, null, 'the next block cannot start while feedback is pending');
  const totals = f.totals();
  await answer(f, 1);
  assert.equal(f.block('first').completionFeedback.rating, 1);
  assert.equal(f.block('first').completionFeedback.answeredAt, START + 90000);
  assert.equal(f.saved().data.days['2026-12-09'].blocks[0].completionFeedback.rating, 1);
  assert.equal(f.state().assistant.consent.enabled, false);
  assert.deepEqual(f.feedback(), []);
  assert.deepEqual(f.totals(), totals, 'rating does not add focused time');
  assert.equal(f.state().timer, null, 'answering never starts the next timer');
  assert.equal(f.eval('guardBlockFeedback()'), true);
  f.click('#minimalToggle');
  assert.equal(f.state().timer.blockId, 'next');
});

test('manually finishing observed work records only elapsed time and one local learning entry', async t => {
  const f = await fixture(t);
  seed(f, { learning: true, blocks: [{id:'manual',title:'Finish early',type:'analysis',minutes:10,startMinute:720}] });
  f.click('#minimalToggle');
  f.advance(120000);
  f.click('#minimalFinish');
  await shown(f);
  assert.equal(f.block('manual').trackedMs, 120000);
  assert.equal(f.block('manual').remainingMs, 0);
  assert.equal(f.block('manual').completedAt, START + 120000);
  await answer(f, 0);
  const feedback = f.feedback();
  assert.equal(feedback.length, 1);
  assert.equal(feedback[0].targetId, 'manual');
  assert.equal(feedback[0].scope, 'interval');
  assert.equal(feedback[0].rating, 0);
  assert.equal(feedback[0].context.basis, 'timer');
  assert.equal(feedback[0].context.duration, 2);
  assert.equal(feedback[0].context.focusLength, 2);
  assert.equal(f.totals().todayMs, 120000);
});

test('zero-time manual completion gets a rating without inventing observation context', async t => {
  const f = await fixture(t);
  seed(f, { learning: true, blocks: [{id:'unobserved',title:'Untimed work',type:'planning',minutes:25,startMinute:720}] });
  f.click('#minimalFinish');
  await shown(f);
  assert.equal(f.block('unobserved').trackedMs, 0);
  await answer(f, -1);
  assert.equal(f.feedback().length, 1);
  assert.equal(f.feedback()[0].context, null);
  assert.equal(f.feedback()[0].rating, -1);
  assert.deepEqual(plain(f.eval('MetronPlannerEngine.observations(state.assistant,dateKey())')), []);
  assert.equal(f.totals().todayMs, 0);
  const restored = await fixture(t, { record: f.w.localStorage.getItem('metron.local.record') });
  assert.equal(restored.feedback().length, 1, 'normalization keeps the answer even without timing context');
  assert.equal(restored.feedback()[0].context, null);
  assert.equal(restored.pending(), null);
});

test('shortening an already-worked block to completion creates the same required check-in', async t => {
  const f = await fixture(t);
  seed(f, { learning: true, blocks: [{id:'edited',title:'Reading session',type:'reading',minutes:5,startMinute:720}] });
  f.click('#minimalToggle');
  f.advance(120000);
  f.click('#minimalToggle');
  f.eval('openBlock("edited")');
  f.input('#blockMinutes', '1');
  f.submit('#blockForm');
  await shown(f);
  assert.equal(f.q('#blockDialog').open, false);
  assert.equal(f.block('edited').done, true);
  assert.equal(f.block('edited').trackedMs, 120000);
  assert.equal(f.block('edited').remainingMs, 0);
  await answer(f, 1);
  assert.equal(f.feedback().length, 1);
  assert.equal(f.totals().todayMs, 120000);
});

test('breaks, admin blocks and the tiny-action timer do not create work-feedback prompts', async t => {
  const f = await fixture(t);
  seed(f, { blocks: [
    {id:'break',title:'Rest',type:'break',minutes:1,startMinute:720},
    {id:'admin',title:'Admin',type:'admin',minutes:1,startMinute:721}
  ] });
  for (const id of ['break','admin']) {
    f.eval(`selectBlock(${JSON.stringify(id)})`);
    f.click('#minimalToggle'); f.advance(60000);
    assert.equal(f.block(id).done, true);
    assert.equal(f.block(id).completionFeedback || null, null);
    assert.equal(f.pending(), null);
    if (id === 'break') {
      await until(()=>f.q('#readinessDialog').open, 'a completed break has its separate readiness question');
      f.click('#readinessYes');
      assert.equal(f.state().breakFlow.ready, null);
      assert.equal(f.state().timer, null, 'there is no unfinished focus block to start in this fixture');
    }
  }
  f.click('#startTiny');
  f.advance(120000);
  await turn();
  assert.equal(f.state().entryTimer, null);
  assert.equal(f.pending(), null);
  assert.equal(f.q('#completionFeedbackDialog').open, false);
  assert.equal(f.state().breakFlow.ready.kind, 'entry', 'tiny timers use readiness rather than work feedback');
  assert.equal(f.summary().today.focusMs, 0);
  assert.equal(f.summary().today.entryMs, 120000);
});

test('a pending answer survives reload, and a saved answer does not reappear on the next reload', async t => {
  const first = await fixture(t);
  seed(first);
  first.click('#minimalFinish');
  const pending = await shown(first);
  const restored = await fixture(t, { record: first.w.localStorage.getItem('metron.local.record') });
  const again = await shown(restored);
  assert.equal(again.token, pending.token);
  assert.equal(again.block.id, pending.block.id);
  await answer(restored, 0);
  const answered = await fixture(t, { record: restored.w.localStorage.getItem('metron.local.record') });
  assert.equal(answered.pending(), null);
  assert.equal(answered.q('#completionFeedbackDialog').open, false);
  assert.equal(answered.block('first').completionFeedback.rating, 0);
});

test('an answer from another tab applies through the real storage event while the required modal is open', async t => {
  const first = await fixture(t);
  seed(first, { learning:true });
  first.click('#minimalToggle'); first.advance(60000);
  const pending = await shown(first);
  assert.ok(first.document.activeElement.closest('#completionFeedbackDialog'), 'focus is inside the required modal');
  const oldValue = first.w.localStorage.getItem('metron.local.record');

  const other = await fixture(t, { record:oldValue, now:first.clock.now });
  await shown(other);
  const beforeAnswerRevision = other.saved().revision;
  await answer(other, 0);
  const newValue = other.w.localStorage.getItem('metron.local.record');
  // A short return may first persist its acknowledgement, then the rating.
  assert.ok(JSON.parse(newValue).revision > beforeAnswerRevision);
  assert.ok(JSON.parse(newValue).revision > JSON.parse(oldValue).revision);
  // Browsers update shared storage before delivering the event to the other tab.
  first.w.localStorage.setItem('metron.local.record', newValue);
  first.w.dispatchEvent(new first.w.StorageEvent('storage', {
    key:'metron.local.record', oldValue, newValue,
    storageArea:first.w.localStorage, url:BASE
  }));
  await until(() => !first.pending() && !first.q('#completionFeedbackDialog').open,
    'the incoming saved answer must close the waiting tab’s prompt');
  assert.equal(first.w.ThesisCloud.pending, false, 'the required modal must not turn a valid update into a conflict');
  assert.equal(first.q('#cloudDialog').open, false);
  assert.equal(first.block('first').completionFeedback.token, pending.token);
  assert.equal(first.block('first').completionFeedback.rating, 0);
  assert.deepEqual(first.feedback(), other.feedback());
  assert.equal(first.w.localStorage.getItem('metron.local.record'), newValue);
  assert.equal(first.state().timer, null, 'an incoming rating never starts a timer');
  assert.equal(first.eval('guardBlockFeedback()'), true);
  first.click('#minimalToggle');
  assert.ok(first.state().timer, 'the next block may start after accepting the saved answer');
  assert.equal(first.state().timer.blockId, 'next');
  assert.equal(first.saved().data.timer?.blockId, 'next', 'starting after a cross-tab update must still persist locally');
  assert.ok(first.saved().revision > JSON.parse(newValue).revision);
  assert.equal(first.w.ThesisCloud.pending, false, 'a later save uses the accepted incoming revision');
});

test('startup settles an expired timer exactly once and asks about that recovered completion', async t => {
  const first = await fixture(t);
  seed(first, { learning: true });
  first.click('#minimalToggle');
  const restored = await fixture(t, { record: first.w.localStorage.getItem('metron.local.record'), now: START + 90000 });
  const pending = await shown(restored);
  assert.equal(pending.block.id, 'first');
  assert.equal(pending.block.trackedMs, 60000);
  assert.equal(pending.block.completedAt, START + 60000);
  assert.equal(restored.state().timer, null);
  restored.advance(30000);
  assert.equal(restored.pending().token, pending.token);
  assert.equal(restored.block('first').trackedMs, 60000);
  await answer(restored, 1);
  assert.equal(restored.feedback()[0].context.duration, 1);
});

test('historical completed blocks without new markers never become a feedback backlog', async t => {
  const first = await fixture(t);
  seed(first, { blocks: [
    {id:'history',title:'Old complete work',type:'writing',minutes:25,startMinute:540,done:true,remainingMs:0,trackedMs:600000,completedAt:START-3600000},
    {id:'untimed-history',title:'Old untimed work',type:'analysis',minutes:30,startMinute:570,done:true,remainingMs:0,trackedMs:0,completedAt:START-1800000}
  ] });
  const restored = await fixture(t, { record: first.w.localStorage.getItem('metron.local.record') });
  assert.equal(restored.pending(), null);
  assert.equal(restored.q('#completionFeedbackDialog').open, false);
  assert.equal(restored.block('history').completionFeedback || null, null);
  assert.equal(restored.block('untimed-history').completionFeedback || null, null);
});

test('duplicate notifications and dismissal attempts cannot duplicate or bypass an unanswered completion', async t => {
  const f = await fixture(t);
  seed(f, { learning: true });
  f.click('#minimalToggle'); f.advance(60000);
  const pending = await shown(f);
  for (let i=0;i<3;i++) { f.w.MetronCompletionFeedback.openPending(); f.w.tick(); }
  assert.equal(f.pending().token, pending.token);
  const cancel = new f.w.Event('cancel', { cancelable:true });
  f.q('#completionFeedbackDialog').dispatchEvent(cancel);
  assert.equal(cancel.defaultPrevented, true);
  assert.equal(f.q('#completionFeedbackDialog').open, true);
  f.q('#completionFeedbackDialog').close();
  await shown(f);
  assert.equal(f.pending().token, pending.token);
  f.click(ratingSelector(1));
  f.click(ratingSelector(1));
  await until(() => !f.pending(), 'one click must save the answer');
  assert.equal(f.feedback().length, 1);
  assert.equal(f.block('first').completionFeedback.token, pending.token);
  assert.equal(f.state().timer, null);
});

test('deadline races block both another focus block and entry timer before they can start', async t => {
  for (const route of ['next focus','entry']) {
    await t.test(route, async t => {
      const f = await fixture(t);
      seed(f);
      f.click('#minimalToggle');
      f.clock.now += 60000; // Deliberately no UI tick before the start attempt.
      if (route === 'next focus') {
        f.eval('selectBlock("next")');
        f.click('#minimalToggle');
      } else f.eval('openEntry(true)');
      const pending = await shown(f);
      assert.equal(pending.block.id, 'first');
      assert.equal(f.block('first').trackedMs, 60000);
      assert.equal(f.block('next').trackedMs, 0);
      assert.equal(f.state().timer, null);
      assert.equal(f.state().entryTimer, null);
      assert.equal(f.pending().block.id, 'first');
    });
  }
});

test('a previously valid Quick Add & start action cannot bypass a new pending answer', async t => {
  const f = await fixture(t);
  seed(f, { blocks:[{id:'first',title:'Work to finish',type:'writing',minutes:1,startMinute:540}] });
  f.click('#qpFocusPlan');f.click('#qpPlacementAfter');
  assert.equal(f.q('#qpDialog').open, true);
  assert.equal(f.q('#qpApplyStart').hidden, false);
  f.eval('completeBlock("first")');
  await shown(f);
  const before = f.state();
  f.click('#qpApplyStart');
  assert.equal(f.state().timer, null);
  assert.equal(f.state().entryTimer, null);
  assert.deepEqual(f.state().planner, before.planner, 'failed Add & start does not quietly change the plan');
  assert.deepEqual(f.state().days['2026-12-09'].blocks, before.days['2026-12-09'].blocks);
  assert.equal(f.pending().block.id, 'first');
});

test('pending feedback still permits pausing another already-running timer without starting anything', async t => {
  const f = await fixture(t);
  seed(f, { blocks:[
    {id:'running',title:'Running work',type:'writing',minutes:5,startMinute:720},
    {id:'completed',title:'Separately completed work',type:'analysis',minutes:1,startMinute:730}
  ] });
  f.click('#minimalToggle'); f.advance(30000);
  // A restored or externally supplied selection can differ from the live timer.
  f.eval('getDay().selectedId="completed"; renderTimer(); completeBlock("completed")');
  const pending = await shown(f);
  assert.equal(pending.block.id, 'completed');
  assert.equal(f.state().timer.blockId, 'running');
  f.click('#timerToggle');
  assert.equal(f.state().timer, null);
  assert.equal(f.state().entryTimer, null);
  assert.equal(f.block('running').trackedMs, 30000);
  assert.equal(f.block('running').remainingMs, 270000);
  assert.equal(f.block('running').done, false);
  assert.equal(f.pending().token, pending.token);
  assert.equal(f.pending().block.completionFeedback.rating, null);
  assert.equal(f.q('#completionFeedbackDialog').open, true);
});

test('a completion across midnight remains attached to its original day after navigating to today', async t => {
  const start = new Date('2026-12-08T23:59:00').getTime();
  const f = await fixture(t, { now:start });
  seed(f, { blocks:[{id:'late',title:'Late work',type:'writing',minutes:1,startMinute:1439}] });
  f.click('#minimalToggle'); f.advance(61000);
  const pending = await shown(f);
  assert.equal(pending.date, '2026-12-08');
  f.eval('setDate(dateKey())');
  f.click('#minimalToggle');
  assert.equal(f.state().timer, null);
  await answer(f, -1);
  assert.equal(f.block('late','2026-12-08').completionFeedback.rating, -1);
  assert.equal(f.block('late','2026-12-08').trackedMs, 60000);
  assert.ok(f.state().days['2026-12-09'].blocks.every(b => !b.completionFeedback));
});

test('a failed storage write leaves the answer pending and recovery allows an explicit retry', async t => {
  const f = await fixture(t);
  seed(f, { learning:true });
  f.click('#minimalFinish');
  await shown(f);
  const record = f.w.localStorage.getItem('metron.local.record');
  f.storage.fail = true;
  f.click(ratingSelector(1));
  assert.equal(f.pending().block.id, 'first');
  assert.equal(f.block('first').completionFeedback.rating, null);
  assert.deepEqual(f.feedback(), []);
  assert.equal(f.q('#completionFeedbackDialog').open, true);
  assert.ok(f.q('#completionFeedbackError').textContent.trim());
  assert.equal(f.w.localStorage.getItem('metron.local.record'), record);
  assert.equal(f.w.ThesisCloud.pending, true);
  f.storage.fail = false;
  f.click('#completionFeedbackRecovery');
  assert.equal(f.q('#cloudDialog').open, true);
  f.click('#cloudRetry');
  f.click('#cloudClose');
  await shown(f);
  assert.equal(f.w.ThesisCloud.pending, false);
  assert.equal(f.pending().block.completionFeedback.rating, null, 'recovery must not accept the failed answer');
  await answer(f, 1);
  assert.equal(f.feedback().length, 1);
  assert.equal(f.block('first').completionFeedback.rating, 1);
});

test('a stale workspace owner or completion token cannot receive an answer from an old prompt', async t => {
  for (const mutation of ['owner','token']) {
    await t.test(mutation, async t => {
      const f = await fixture(t);
      seed(f, { learning:true });
      f.click('#minimalFinish'); await shown(f);
      if (mutation === 'owner') f.eval('state = normalizeState(JSON.parse(JSON.stringify(state)))');
      else f.eval('getDay().blocks[0].completionFeedback.token = "replacement-completion-token"');
      const before = f.state(), record = f.w.localStorage.getItem('metron.local.record');
      f.click(ratingSelector(1));
      assert.deepEqual(f.state(), before);
      assert.equal(f.w.localStorage.getItem('metron.local.record'), record);
      assert.equal(f.pending().block.completionFeedback.rating, null);
      assert.deepEqual(f.feedback(), []);
      f.w.MetronCompletionFeedback.changed(); await shown(f);
      await answer(f, 0);
      assert.equal(f.feedback().length, 1);
    });
  }
});

test('restarting a completed interval requires a new answer and keeps learning timing specific to that run', async t => {
  const f = await fixture(t);
  seed(f, { learning:true, blocks:[{id:'repeat',title:'Repeated session',type:'writing',minutes:1,startMinute:720}] });
  f.click('#minimalToggle'); f.advance(60000);
  const first = await shown(f);
  await answer(f, 1);
  f.click('#minimalReset');
  assert.equal(f.q('#confirmDialog').open, true);
  f.click('#confirmAccept');
  await until(() => !f.block('repeat').done, 'restart confirmation reopens the block');
  assert.equal(f.pending(), null);
  f.click('#minimalToggle'); f.advance(60000);
  const second = await shown(f);
  assert.notEqual(second.token, first.token);
  assert.equal(second.block.completionFeedback.rating, null);
  assert.equal(second.block.trackedMs, 120000);
  await answer(f, -1);
  assert.equal(f.feedback().length, 1, 'a rerun updates this interval instead of duplicating its observation');
  assert.equal(f.feedback()[0].rating, -1);
  assert.equal(f.feedback()[0].context.duration, 1, 'prior runs are excluded from the current timing snapshot');
  assert.equal(f.feedback()[0].context.focusLength, 1);
  assert.equal(f.totals().todayMs, 120000);
});

test('a later progressive work interval records its own length rather than the rhythm’s first work length', async t => {
  const f = await fixture(t);
  seed(f, { learning:true, blocks:[] });
  f.w.MetronQuickPlan.open({preset:'slow',minutes:120});f.click('#qpPlacementAfter');
  f.click('#qpApply');
  const day = f.state().days['2026-12-09'];
  const later = day.blocks.filter(b=>b.type==='writing')[1];
  assert.equal(later.minutes, 15);
  f.eval(`selectBlock(${JSON.stringify(later.id)})`);
  f.click('#minimalToggle'); f.advance(15*60000);
  await shown(f); await answer(f, 1);
  const entry = f.feedback()[0];
  assert.equal(entry.targetId, later.id);
  assert.equal(entry.parentId, later.activityId);
  assert.equal(entry.context.rhythm, 'progressive');
  assert.equal(entry.context.duration, 15);
  assert.equal(entry.context.focusLength, 15);
  assert.equal(f.summary().today.focusMs, 15*60000);
});

async function fixture(t, options = {}) {
  const requests = [], outside = [], errors = [], cssWarnings = [];
  const clock = { now: options.now ?? START };
  const storage = { fail: false };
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
      window.structuredClone = value => structuredClone(value);
      const nativeSetItem = window.Storage.prototype.setItem;
      window.Storage.prototype.setItem = function (key, value) {
        if (storage.fail && key === 'metron.local.record') throw new window.DOMException('Test storage failure', 'QuotaExceededError');
        return nativeSetItem.call(this, key, value);
      };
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
  assert.ok(w.MetronCompletionFeedback, 'completion feedback must be loaded by the actual index');
  const q = selector => document.querySelector(selector);
  const click = selector => { const node = q(selector); assert.ok(node, selector); node.click(); };
  const input = (selector, value) => {
    const node = q(selector); assert.ok(node, selector); node.value = value;
    node.dispatchEvent(new w.Event('input', { bubbles: true }));
  };
  const submit = selector => q(selector).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  return { w, document, q, click, input, submit, storage, requests, outside, errors, cssWarnings, clock,
    eval: source => w.eval(source),
    state: () => plain(w.eval('state')),
    pending: () => plain(w.eval('pendingBlockFeedback()') || null),
    feedback: () => plain(w.eval('state.assistant?.feedback || []')),
    block: (id, day = '2026-12-09') => plain(w.eval('state').days[day].blocks.find(b => b.id === id)),
    saved: () => JSON.parse(w.localStorage.getItem('metron.local.record')),
    summary: () => plain(w.eval('MetronFriendsCore.buildSummary(state)')),
    totals: () => plain(w.eval('MetronFriendsCore.displayTotals(MetronFriendsCore.buildSummary(state))')),
    advance(ms) { clock.now += ms; w.tick(); } };
}

