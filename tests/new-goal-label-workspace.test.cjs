'use strict';
/* New-goal work types in Plan and Focus through the real local app scripts.
   Tests exercise interactions and stored accounting, not native layout or audio. */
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

const DAY = '2026-12-09';
const TOMORROW = '2026-12-10';

function seed(f, options = {}) {
  f.w.__goalSeed = options;
  f.eval(`(() => {
    const s = window.__goalSeed;
    window.MetronCompletionFeedback.lock();
    currentDate = s.date || dateKey();
    const d = getDay();
    d.blocks = (s.blocks || [
      {id:'focus',title:'Work on the goals',type:'writing',minutes:25,startMinute:720},
      {id:'rest',title:'Planned break',type:'break',minutes:5,startMinute:745},
      {id:'next',title:'Next focus',type:'analysis',minutes:25,startMinute:750}
    ]).map(b=>({...freshBlock(b),...b}));
    d.selectedId = s.selectedId || d.blocks[0]?.id || null;
    d.priorities = s.goals || [];
    d.goalSessions = [];
    state.timer = null; state.entryTimer = null; state.focusReturn = null;
    state.breakFlow = {active:null,ready:null,history:[]};
    state.assistant = MetronPlannerEngine.normalize({consent:{enabled:s.learning===true,updatedAt:Date.now()}});
    state.planner.days[currentDate] = [];
    save(); renderDaily(); window.MetronUX.refresh(); window.MetronGoals.selectDate(currentDate);
    delete window.__goalSeed;
  })()`);
}

async function restore(t, f) {
  return fixture(t, {record:f.w.localStorage.getItem('metron.local.record'),now:f.clock.now});
}
function change(f, selector, value) {
  const node = f.q(selector); assert.ok(node, selector);
  node.value = value; node.dispatchEvent(new f.w.Event('change', {bubbles:true}));
}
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
      if (options.nativeReads) {
        window.webkit = { get messageHandlers() {
          options.nativeReads.push('messageHandlers');
          return {};
        }};
      }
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
  assert.ok(w.MetronGoals, 'goal planning must be loaded by the actual index');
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
    block: (id, day = '2026-12-09') => plain(w.eval('state').days[day].blocks.find(b => b.id === id)),
    summary: () => plain(w.eval('MetronFriendsCore.buildSummary(state)')) };
}

const goals = (f, date = DAY) => f.state().days[date]?.priorities || [];
const override = label => ({ label, min: 0, target: 0 });
const controls = [
  ['Plan', '#priorityInput', '#priorityLabel', '#priorityForm', '#libraryShortcut'],
  ['Focus', '#minimalGoalInput', '#minimalGoalLabel', '#minimalGoalForm', '#minimalGoalQuickOther']
];

for (const [view, input, select, form, open] of controls) {
  test(view + ' explains conflicting tasks and respects the explicit type at creation', async t => {
    const f = await fixture(t); seed(f);
    f.click(open);
    f.input(input, 'Ανάλυση δεδομένων και emails');
    const hint = f.q(select + 'Hint');
    assert.match(hint.textContent, /Deep and shallow tasks/);
    assert.equal(hint.classList.contains('sr-only'), false);
    change(f, select, 'deep');
    f.submit(form);
    assert.equal(goals(f)[0].pace.label, 'deep');
  });

  test(view + ' suggests a type while typing with no write and saves Auto in one step', async t => {
    const f = await fixture(t); seed(f);
    f.click(open);
    const before = f.w.localStorage.getItem('metron.local.record');
    assert.equal(f.q(select).value, 'auto');
    assert.deepEqual([...f.q(select).options].map(option => option.value), ['auto', 'deep', 'shallow', 'unknown']);
    f.input(input, 'Συγγραφή διατριβής');
    assert.match(f.q(select).options[0].textContent, /Deep/);
    f.input(input, 'Emails για τη διατριβή');
    assert.match(f.q(select + 'Hint').textContent, /Shallow/);
    assert.equal(f.w.localStorage.getItem('metron.local.record'), before);
    f.submit(form);
    const [goal] = goals(f);
    assert.equal(goal.text, 'Emails για τη διατριβή');
    assert.equal(goal.pace, undefined, 'automatic labels are recomputed from text');
    f.w.MetronGoals.render(true);
    assert.match(f.q('[data-pace-goal="' + goal.id + '"]').textContent, /Shallow/);
    assert.equal(f.state().timer, null);
    assert.deepEqual(f.state().days[DAY].goalSessions, []);
    if (view === 'Focus') {
      assert.equal(f.q('#minimalGoalDialog').open, false);
      assert.equal(f.block('focus').intendedGoal.id, goal.id);
    }
  });

  test(view + ' preserves a manual choice on edits, persists it locally and resets the next form', async t => {
    const f = await fixture(t); seed(f);
    f.click(open);
    const text = 'Emails <em>fixture only</em> & replies';
    change(f, select, 'deep');
    f.input(input, text);
    f.w.MetronGoals.render(true);
    assert.equal(f.q(select).value, 'deep');
    assert.match(f.q(select).options[0].textContent, /Shallow/);
    assert.equal(f.q(form + ' em'), null);
    f.submit(form);
    const [goal] = goals(f);
    assert.deepEqual(goal.pace, override('deep'));
    assert.equal(goal.text, text);
    assert.ok(!JSON.stringify(f.summary()).includes('fixture only'));
    if (view === 'Focus') {
      f.click('#minimalGoal'); f.click('#minimalGoalOther');
      assert.deepEqual(f.block('focus').intendedGoal, { id: goal.id, text });
    }
    assert.equal(f.q(select).value, 'auto');
    assert.equal(f.q(input).value, '');
    const restored = await restore(t, f);
    assert.deepEqual(goals(restored), goals(f));
    assert.deepEqual(restored.block('focus').intendedGoal, f.block('focus').intendedGoal);
  });

  test(view + ' rolls back the goal, its type and the direction on storage failure and leaves the draft visible', async t => {
    const f = await fixture(t); seed(f);
    f.click(open); f.input(input, 'Write paper'); change(f, select, 'unknown');
    const before = f.w.localStorage.getItem('metron.local.record');
    f.storage.fail = true;
    f.submit(form);
    assert.equal(f.w.localStorage.getItem('metron.local.record'), before);
    assert.deepEqual(goals(f), []);
    assert.equal(f.block('focus').intendedGoal, undefined);
    assert.equal(f.q(input).value, 'Write paper');
    assert.equal(f.q(select).value, 'unknown');
    assert.equal(f.q(view === 'Plan' ? '#goalPlanError' : '#minimalGoalError').hidden, false);
  });
}

test('Plan isolates work types by day and preserves separate same-title goals', async t => {
  const f = await fixture(t); seed(f);
  f.click('#libraryShortcut');
  f.input('#priorityInput', 'Write paper'); change(f, '#priorityLabel', 'unknown');
  f.click('#goalTomorrow');
  assert.equal(f.q('#priorityLabel').value, 'auto');
  assert.equal(f.q('#priorityInput').value, '');
  f.input('#priorityInput', 'Emails'); change(f, '#priorityLabel', 'deep');
  f.click('#goalToday');
  assert.equal(f.q('#priorityInput').value, 'Write paper');
  assert.equal(f.q('#priorityLabel').value, 'unknown');
  f.submit('#priorityForm');
  f.input('#priorityInput', 'Write paper'); change(f, '#priorityLabel', 'shallow');
  f.submit('#priorityForm');
  assert.deepEqual(goals(f).map(g => g.pace), [override('unknown'), override('shallow')]);
  assert.notEqual(goals(f)[0].id, goals(f)[1].id);
  f.click('#goalTomorrow');
  assert.equal(f.q('#priorityLabel').value, 'deep');
  f.submit('#priorityForm');
  assert.equal(goals(f, TOMORROW)[0].pace.label, 'deep');
  assert.equal(f.w.MetronGoals.hasDraft(), false);
  assert.deepEqual(goals(await restore(t, f)), goals(f));
});

test('Focus identifies a matching name, shows its current type and preserves all preferences', async t => {
  const f = await fixture(t);
  const old = { id: 'existing', text: 'Emails', done: true, pace: { min: 10, target: 50, label: 'deep' } };
  seed(f, { goals: [old] });
  f.click('#minimalGoalQuickOther');
  change(f, '#minimalGoalLabel', 'shallow');
  f.input('#minimalGoalInput', '  EMAILS  ');
  assert.ok(f.q('#minimalGoalLabel').hidden);
  assert.ok(!f.q('#minimalGoalLabelHint').classList.contains('sr-only'));
  assert.match(f.q('#minimalGoalLabelHint').textContent, /Deep/);
  assert.match(f.q('#minimalGoalForm button').textContent, /Select existing/);
  f.input('#minimalGoalInput', 'Emails tomorrow');
  assert.equal(f.q('#minimalGoalLabel').hidden, false);
  assert.equal(f.q('#minimalGoalLabel').value, 'shallow');
  f.input('#minimalGoalInput', 'emails'); f.submit('#minimalGoalForm');
  assert.deepEqual(goals(f), [old]);
  assert.deepEqual(f.block('focus').intendedGoal, { id: old.id, text: old.text });
  assert.deepEqual(goals(await restore(t, f)), [old]);
});

test('Hidden or cancelled forms cannot commit a stale goal or carry a work type to the next picker', async t => {
  const f = await fixture(t); seed(f, { goals: [{ id: 'existing', text: 'Write paper', done: false }] });
  f.click('#libraryShortcut');
  f.input('#priorityInput', 'Tomorrow'); change(f, '#priorityLabel', 'deep');
  f.click('#dailyTab'); f.submit('#priorityForm');
  f.click('#minimalGoal');
  assert.ok(f.q('#minimalGoalForm').hidden);
  f.input('#minimalGoalInput', 'Hidden'); change(f, '#minimalGoalLabel', 'unknown'); f.submit('#minimalGoalForm');
  f.click('#minimalGoalCancel'); f.submit('#minimalGoalForm');
  f.click('#minimalGoalQuickOther');
  assert.equal(f.q('#minimalGoalLabel').value, 'auto');
  assert.equal(f.q('#minimalGoalInput').value, '');
  f.input('#minimalGoalInput', 'Wrong block'); change(f, '#minimalGoalLabel', 'deep');
  f.eval("getDay().selectedId='next'");
  f.submit('#minimalGoalForm');
  assert.equal(goals(f).length, 1);
  assert.equal(f.block('focus').intendedGoal, undefined);
  assert.equal(f.block('next').intendedGoal, undefined);
});

test('Drafts and labels are cleared on workspace replacement even on other dates', async t => {
  const f = await fixture(t); seed(f);
  f.click('#libraryShortcut');
  f.input('#priorityInput', 'Draft one'); change(f, '#priorityLabel', 'deep');
  f.click('#goalTomorrow');
  f.input('#priorityInput', 'Draft two'); change(f, '#priorityLabel', 'shallow');
  f.eval('state = freshState()');
  f.submit('#priorityForm');
  f.w.MetronGoals.render(true);
  for (const button of ['#goalToday', '#goalTomorrow']) {
    f.click(button);
    assert.equal(f.q('#priorityInput').value, '');
    assert.equal(f.q('#priorityLabel').value, 'auto');
  }
  assert.equal(f.w.MetronGoals.hasDraft(), false);
  assert.deepEqual(goals(f), []);
  assert.deepEqual(goals(f, TOMORROW), []);
});

test('A matching goal removed during selection cannot silently become a newly labelled goal', async t => {
  const f = await fixture(t); seed(f, { goals: [{ id: 'existing', text: 'Emails', done: false }] });
  f.click('#minimalGoalQuickOther'); change(f, '#minimalGoalLabel', 'deep');
  f.input('#minimalGoalInput', 'Emails');
  f.eval("removeGoal(currentDate,'existing')");
  f.submit('#minimalGoalForm');
  assert.ok(f.q('#minimalGoalDialog').open);
  assert.equal(f.q('#minimalGoalLabel').hidden, false);
  assert.deepEqual(goals(f), []);
  assert.equal(f.block('focus').intendedGoal, undefined);
  assert.match(f.q('#minimalGoalError').textContent, /changed/);
});

test('Invalid work types are rejected before creating goals or assigning a direction', async t => {
  const f = await fixture(t); seed(f);
  assert.equal(f.eval("saveGoal(currentDate,{text:'Draft',label:'invalid'}).ok"), false);
  assert.equal(f.eval("chooseBlockGoal(currentDate,getSelected(),{text:'Draft',label:1}).ok"), false);
  assert.deepEqual(goals(f), []);
  assert.equal(f.block('focus').intendedGoal, undefined);
});

test('web work types stay local when the host exposes a native messaging interface', async t => {
  const calls = [];
  const f = await fixture(t, { nativeReads: calls });
  seed(f);
  for (const [view, input, select, form, open] of controls) {
    if (view === 'Focus') f.eval('setView("daily")');
    f.click(open);
    assert.equal(f.eval('currentView'), view === 'Plan' ? 'plan' : 'daily');
    const title = view === 'Plan' ? 'Σύνταξη αγωγής' : 'Reply to emails';
    f.input(input, title);
    assert.match(f.q(select).options[0].textContent, view === 'Plan' ? /Deep/ : /Shallow/);
    f.submit(form);
    assert.ok(goals(f).some(goal => goal.text === title));
    assert.equal(JSON.stringify(f.summary()).includes(title), false);
  }
  assert.deepEqual(calls, []);
  assert.equal(f.w.MetronFriends.snapshot().phase, 'idle');
});
