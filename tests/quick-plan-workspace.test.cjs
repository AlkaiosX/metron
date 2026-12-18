'use strict';
/* Quick-plan regression through the real app scripts and handlers. All resources
   are repository files; this fixture never opens a network connection or simulates layout. */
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

function seed(f, options = {}) {
  f.w.__quickSeed = options;
  f.eval(`(() => {
    const s = window.__quickSeed;
    currentDate = s.date || dateKey();
    const d = getDay();
    d.blocks = (s.blocks || []).map((b, index) => ({
      ...freshBlock({ title: 'Existing block ' + index, type: 'writing', minutes: 25, ...b }),
      ...b, id: b.id || 'existing-' + index
    }));
    d.selectedId = s.selectedId || d.blocks.find(b => !b.done)?.id || d.blocks[0]?.id || null;
    d.manualSessions = s.manualSessions || [];
    d.deliverable = s.deliverable || '';
    d.progress = s.progress || '';
    if (s.timelineStart) d.timelineStart = s.timelineStart;
    state.planner.days[currentDate] = s.activities || [];
    state.timer = null; state.entryTimer = null;
    if (s.profile) {
      state.assistant = MetronPlannerEngine.normalize(state.assistant);
      state.assistant.profile = MetronPlannerEngine.normalize({ profile: s.profile }).profile;
    }
    save(); renderDaily(); window.MetronUX.refresh(); window.MetronQuickPlan.changed();
    delete window.__quickSeed;
  })()`);
}

function assertUntouched(f, state, record, message) {
  assert.deepEqual(f.state(), state, `${message}: workspace`);
  assert.equal(f.w.localStorage.getItem('metron.local.record'), record, `${message}: saved record`);
}

function dayOf(state, date = '2026-12-09') { return state.days[date]; }
function plansOf(state, date = '2026-12-09') { return state.planner.days[date] || []; }
function nonAnchor(block) { const result = { ...block }; delete result.startMinute; return result; }
function unavailable(node) { return node.hidden || node.disabled; }
// These existing cases exercise addition; immediate replacement has its own suite.
function appendMode(f) { if (f.q('#qpDialog').open) f.click('#qpPlacementAfter'); }

test('real Focus and Plan shortcuts expose one compact quick-plan dialog without cloud startup', async t => {
  const f = await fixture(t);
  f.eval("setView('plan')");
  for (const id of ['qpHub', 'qpTwoHours', 'qpThreeHours', 'qpSlow', 'qpRepeat', 'qpAddBlock',
    'qpFocusPlan', 'qpFocusAdd', 'qpFocusRepeat', 'qpDialog', 'qpPreset', 'qpLength',
    'qpStartMode', 'qpStartTime', 'qpPreview', 'qpError', 'qpApply', 'qpApplyStart']) {
    assert.equal(f.document.querySelectorAll('#' + id).length, 1, id + ' has one live element');
  }
  assert.ok(f.requests.includes('static/quick-plan-core.js'));
  assert.ok(f.requests.includes('static/quick-plan.js'));
  assert.ok(f.requests.includes('static/quick-plan.css'));
  assert.equal(f.w.MetronFriends.snapshot().phase, 'idle');
  assert.equal(f.requests.some(file => file.includes('friends-firebase')), false);
  assert.equal(f.q('#qpDialog').open, false);
  assert.equal(unavailable(f.q('#qpRepeat')), true, 'repeat is unavailable until a plan has been added');
});

test('previewing, customizing and cancelling a session never adds or logs anything', async t => {
  const f = await fixture(t);
  seed(f);
  const before = f.state(), record = f.w.localStorage.getItem('metron.local.record');
  f.click('#qpFocusPlan'); appendMode(f);
  assert.equal(f.q('#qpDialog').open, true);
  assert.equal(f.preview().preview.activity.start, 720);
  assert.equal(f.preview().preview.activity.duration, 120);
  f.change('#qpPreset', 'pomodoro');
  f.change('#qpLength', 180);
  f.change('#qpName', 'Private draft');
  assert.equal(f.preview().preview.activity.rhythm.id, 'pomodoro');
  assert.equal(f.preview().preview.activity.duration, 180);
  f.change('#qpPreset', 'slow');
  f.change('#qpSlowMax', 30);
  assert.equal(f.preview().preview.activity.rhythm.id, 'progressive');
  assert.equal(f.preview().preview.activity.rhythm.max, 30);
  assertUntouched(f, before, record, 'all preview controls are read only');
  f.q('#qpDialog').close();
  assertUntouched(f, before, record, 'cancel preserves the calendar');
  assert.equal(f.totals().todayMs, 0);
});

test('invalid slow options stop affecting native form submission after choosing a balanced plan', async t => {
  const f = await fixture(t);
  seed(f);
  f.click('#qpSlow'); appendMode(f);
  f.change('#qpSlowLong', 12);
  assert.equal(f.preview().settings.slow.long, 12);
  f.change('#qpSlowLong', 1);
  assert.equal(f.q('#qpForm').checkValidity(), false, 'the active invalid input participates in native validation');
  assert.equal(f.q('#qpSlowLong').disabled, false);
  assert.equal(plansOf(f.state()).length, 0);

  f.change('#qpPreset', 'balanced');
  assert.equal(f.q('#qpSlowOptions').hidden, true);
  assert.equal(f.q('#qpSlowLong').disabled, true, 'inactive fields cannot block native form submission');
  assert.equal(f.q('#qpStartTime').disabled, true, 'the custom start field is inactive in After existing plan mode');
  assert.equal(f.q('#qpForm').checkValidity(), true);
  f.click('#qpApply');
  assert.equal(f.q('#qpDialog').open, false, 'the actual submit button completes the addition');
  assert.equal(plansOf(f.state()).length, 1);
  assert.equal(plansOf(f.state())[0].rhythm.id, 'balanced');
  assert.equal(f.saved().data.ui.quickPlan.slow.long, 12, 'switching rhythms preserves the last valid custom slow setting');
  assert.equal(f.state().timer, null);
});

test('adding a plan preserves completed history, notes, manual time, old slots and an active focus timer', async t => {
  const f = await fixture(t);
  seed(f, {
    blocks: [
      { id: 'history', title: 'Earlier work', type: 'writing', minutes: 20, startMinute: 600,
        lockedSlot: { start: 600, end: 620 }, done: true, remainingMs: 0, trackedMs: 600000, completedAt: START - 3600000 },
      { id: 'running', title: 'Current analysis', type: 'analysis', minutes: 30, startMinute: 700 },
      { id: 'floating', title: 'Existing break', type: 'break', minutes: 10 },
      { id: 'appointment', title: 'Private appointment', type: 'admin', minutes: 60, startMinute: 840 }
    ], selectedId: 'running', deliverable: 'Keep this goal', progress: 'Private progress note',
    manualSessions: [{ id: 'manual', label: 'Private log', ms: 180000, createdAt: START - 7200000 }]
  });
  f.click('#minimalToggle');
  f.advance(45000);
  const before = f.state(), slots = f.slots(), totals = f.totals();
  f.click('#qpTwoHours'); appendMode(f);
  assert.equal(f.preview().preview.activity.start, 900, 'skip a gap too short for the complete session');
  assert.equal(unavailable(f.q('#qpApplyStart')), true, 'an existing timer cannot be interrupted');
  f.click('#qpApply');
  const after = f.state(), oldDay = dayOf(before), newDay = dayOf(after);
  assert.equal(f.q('#qpDialog').open, false);
  assert.deepEqual(after.timer, before.timer);
  assert.deepEqual(after.entryTimer, before.entryTimer);
  assert.equal(newDay.selectedId, oldDay.selectedId);
  for (const block of oldDay.blocks) {
    assert.deepEqual(nonAnchor(newDay.blocks.find(item => item.id === block.id)), nonAnchor(block), block.id + ' retains all history');
  }
  assert.deepEqual(f.slots().filter(slot => oldDay.blocks.some(block => block.id === slot.id)), slots);
  for (const field of ['deliverable', 'progress', 'manualSessions', 'habit', 'timeGoalMinutes']) {
    assert.deepEqual(newDay[field], oldDay[field], field + ' stays private and intact');
  }
  const activity = plansOf(after)[0], added = newDay.blocks.filter(block => block.activityId === activity.id);
  assert.equal(activity.start, 900);
  assert.equal(activity.duration, 120);
  assert.equal(activity.plannerSource, 'quick');
  assert.deepEqual(added.map(b => [b.type, b.minutes, b.startMinute]), [
    ['writing', 50, 900], ['break', 10, 950], ['writing', 50, 960], ['break', 10, 1010]
  ]);
  assert.ok(added.every(b => b.trackedMs === 0 && b.remainingMs === b.minutes * 60000 && !b.done));
  assert.deepEqual(f.totals(), totals, 'planning invents no recorded focus time');
  assert.deepEqual(f.saved().data.timer, before.timer);
});

test('a live timer with a fractional-minute deadline reserves the entire next calendar minute', async t => {
  const now = START + 30000;
  const f = await fixture(t, { now });
  seed(f, { blocks: [{ id: 'late-start', title: 'Earlier planned work', type: 'writing', minutes: 50, startMinute: 540 }] });
  f.click('#minimalToggle');
  const before = f.state(), running = before.timer;
  assert.equal(running.startedAt, now);
  assert.equal(running.deadline, START + 50 * 60000 + 30000);
  assert.deepEqual(f.slots(), [{ id: 'late-start', start: 540, end: 590 }], 'the old calendar anchor is earlier than the live timer');

  f.click('#qpTwoHours'); appendMode(f);
  assert.equal(f.preview().preview.activity.start, 771, '12:50:30 must reserve through 12:51');
  assert.equal(unavailable(f.q('#qpApplyStart')), true);
  f.click('#qpApply');
  const after = f.state();
  assert.equal(plansOf(after)[0].start, 771);
  assert.deepEqual(after.timer, running, 'adding a plan does not pause, replace or retime the running session');
  assert.deepEqual(dayOf(after).blocks.find(b => b.id === 'late-start'), dayOf(before).blocks[0]);
  assert.deepEqual(f.saved().data.timer, running);
  assert.equal(dayOf(after).selectedId, 'late-start');
  assert.equal(f.totals().todayMs, 0);
});

test('repeat remembers the successful rhythm and duration and adds the next session sequentially', async t => {
  const f = await fixture(t);
  seed(f);
  f.click('#qpThreeHours'); appendMode(f);
  f.change('#qpPreset', 'pomodoro');
  f.click('#qpApply');
  const first = f.state(), firstActivity = plansOf(first)[0];
  assert.equal(firstActivity.start, 720);
  assert.equal(firstActivity.duration, 180);
  assert.equal(firstActivity.rhythm.id, 'pomodoro');
  assert.equal(first.ui.quickPlan.used, true);
  assert.equal(f.eval('state.timer'), null);
  f.click('#qpFocusRepeat'); appendMode(f);
  assert.equal(f.preview().settings.preset, 'pomodoro');
  assert.equal(f.preview().settings.minutes, 180);
  assert.equal(f.preview().preview.activity.start, 900);
  assert.equal(plansOf(f.state()).length, 1, 'repeat still requires Add plan');
  f.click('#qpApply');
  const after = f.state();
  assert.deepEqual(plansOf(after).map(a => [a.start, a.duration, a.rhythm.id]), [[720, 180, 'pomodoro'], [900, 180, 'pomodoro']]);
  for (const old of dayOf(first).blocks) assert.deepEqual(dayOf(after).blocks.find(b => b.id === old.id), old);
  assert.equal(after.timer, null);
  assert.equal(f.totals().todayMs, 0);
});

test('an active tiny-action timer remains intact when a normal plan is added', async t => {
  const f = await fixture(t);
  seed(f);
  f.click('#startTiny');
  f.advance(30000);
  const before = f.state();
  f.w.MetronQuickPlan.open({ preset: 'balanced', minutes: 120 }); appendMode(f);
  assert.equal(unavailable(f.q('#qpApplyStart')), true);
  f.click('#qpApply');
  assert.deepEqual(f.state().entryTimer, before.entryTimer);
  assert.deepEqual(dayOf(f.state()).habit, dayOf(before).habit);
  assert.equal(f.state().timer, null);
  assert.equal(f.summary().active.type, 'entry');
  assert.equal(f.totals().todayMs, 30000);
});

test('Start slow shows the actual steps and remembers only the confirmed first break', async t => {
  const f = await fixture(t);
  seed(f);
  f.click('#qpFocusSlow');
  const before = f.state(), record = f.w.localStorage.getItem('metron.local.record');
  const first = f.q('#qpSlowIntroBreak');
  assert.equal(first.value,'2');
  assert.deepEqual([...first.options].map(opt=>Number(opt.value)),[2,3,4,5]);
  for (const n of [2,3,4,5]) {
    f.change('#qpSlowIntroBreak',n);
    const p = f.preview().preview;
    assert.equal(p.activity.duration, 112+n);
    assert.deepEqual(p.segments.slice(0,5).map(x=>x.offset),[0,2,2+n,7+n,12+n]);
    assert.match(f.q('#qpPreview .qp-intro').textContent,/Write today’s goal/);
    assert.match(f.q('#qpPreview .qp-intro').textContent,/Warm-up/);
    assert.equal(f.q('#qpIntervalList li:first-child span').textContent,'Write today’s goal');
    assert.equal(f.q('#qpIntervalList li:nth-child(3) span').textContent,'Warm-up');
    assertUntouched(f,before,record,'preview');
  }
  f.click('#qpApplyStart'); // Save the current preview with timers paused.
  const saved = f.saved().data, d = dayOf(saved);
  assert.equal(saved.timer,null);
  assert.equal(saved.ui.quickPlan.slow.introBreak,5);
  assert.equal(d.blocks[1].minutes,5);
  assert.equal(f.q('#minimalPlan [data-mini-entry]'), null);
  assert.equal(f.q('#minimalGoalQuickOther').textContent.trim(),'Write a goal');
  assert.equal(f.summary().today.focusMs,0);
  const restored = await fixture(t,{record:f.w.localStorage.getItem('metron.local.record')});
  restored.click('#qpFocusRepeat');
  assert.equal(restored.q('#qpSlowIntroBreak').value,'5');
  restored.change('#qpPreset','pomodoro');
  assert.equal(restored.q('#qpSlowIntroBreak').disabled,true);
  assert.equal(restored.q('.qp-intro'),null);
  assert.equal(restored.preview().preview.segments[0].minutes,25);
});

test('Start slow can fit exactly up to midnight, never overruns by a minute', async t => {
  const f = await fixture(t,{now:new Date('2026-12-09T22:06:00').getTime()});
  seed(f);
  const before=f.state(),record=f.w.localStorage.getItem('metron.local.record');
  f.click('#qpFocusSlow');
  assert.equal(f.preview().preview.placement.end,1440);
  f.change('#qpSlowIntroBreak',3);
  assert.equal(f.preview().preview.activity,null);
  assert.equal(f.q('#qpApply').disabled,true);
  f.submit('#qpForm');
  assertUntouched(f,before,record,'would cross midnight');
});

test('calendar Start slow uses the opening steps and keeps them when editing a new session', async t => {
  const f=await fixture(t);
  seed(f);
  f.w.Metron.openActivity(null,810);
  f.input('#dmActivityName','A fresh start');
  f.input('#dmActivityDuration',60);
  f.change('#dmRhythm','progressive');
  f.submit('#dmActivityForm');
  const group=plansOf(f.state())[0];
  assert.equal(group.rhythm.introBreak,2);
  assert.deepEqual(dayOf(f.state()).blocks.slice(0,5).map(b=>b.minutes),[2,2,5,5,10]);
  f.w.Metron.openActivity(group.id);
  f.input('#dmActivityDuration',8);
  f.submit('#dmActivityForm');
  assert.deepEqual(dayOf(f.state()).blocks.map(b=>b.minutes),[2,2,4]);
  assert.equal(f.summary().today.focusMs,0);
});

test('progressive cycles survive saved-state normalization and Friends counts only the focus intervals', async t => {
  const f = await fixture(t);
  seed(f);
  f.click('#qpSlow'); appendMode(f);
  f.change('#qpSlowMax', 30);
  assert.equal(f.preview().preview.session.freeMinutes, 6);
  f.click('#qpApply');
  const activity = plansOf(f.state())[0], blocks = dayOf(f.state()).blocks;
  assert.equal(activity.rhythm.id, 'progressive');
  assert.equal(activity.duration, 114);
  assert.deepEqual(blocks.map(b => [b.type, b.minutes]), [
    ['planning', 2], ['break', 2], ['writing', 5], ['break', 5],
    ['writing', 10], ['break', 5], ['writing', 15], ['break', 5],
    ['writing', 20], ['break', 5], ['writing', 25], ['break', 15]
  ]);
  f.click('#minimalToggle');
  f.advance(2 * 60000);
  assert.equal(f.state().timer, null, 'finishing a focus interval never auto-starts the break');
  assert.equal(f.summary().today.focusMs, 2 * 60000);
  f.eval(`selectBlock(${JSON.stringify(blocks[1].id)})`);
  assert.equal(f.q('#completionFeedbackDialog').open, true, 'the completed work needs a check-in before its break');
  assert.equal(f.state().timer, null);
  f.click('[data-completion-rating="0"]');
  assert.equal(f.eval('pendingBlockFeedback()'), null);
  f.eval(`selectBlock(${JSON.stringify(blocks[1].id)})`);
  f.click('#minimalToggle');
  f.advance(2 * 60000);
  assert.equal(f.state().timer, null);
  assert.equal(f.summary().today.focusMs, 2 * 60000);
  assert.equal(f.totals().todayMs, 2 * 60000, 'break time is not published as focus');

  const restored = await fixture(t, { record: f.w.localStorage.getItem('metron.local.record'), now: f.clock.now });
  assert.deepEqual(plansOf(restored.state()), plansOf(f.state()));
  assert.deepEqual(restored.state().ui.quickPlan, f.state().ui.quickPlan);
  assert.deepEqual(dayOf(restored.state()).blocks.map(b => [b.id, b.activityId, b.type, b.minutes, b.startMinute, b.trackedMs, b.remainingMs, b.done]),
    dayOf(f.state()).blocks.map(b => [b.id, b.activityId, b.type, b.minutes, b.startMinute, b.trackedMs, b.remainingMs, b.done]));
  assert.equal(restored.q('#readinessDialog').open, true, 'the completed break awaits readiness after reload');
  restored.click('#readinessYes');
  assert.equal(restored.state().timer.blockId, blocks[2].id, 'readiness explicitly starts the next focus interval');
  restored.advance(2 * 60000);
  restored.click('#minimalToggle');
  assert.equal(restored.summary().today.focusMs, 4 * 60000);
  assert.equal(restored.w.MetronFriends.snapshot().phase, 'idle');
});

test('append placement uses the displayed calendar minute and honors a future day’s configured work start', async t => {
  const f = await fixture(t, { now: START + 30500 });
  seed(f);
  f.click('#qpTwoHours'); appendMode(f);
  assert.equal(f.preview().preview.activity.start, 720);
  f.q('#qpDialog').close();
  seed(f, { date: '2026-12-10', profile: { configured: true, workStart: 615, workEnd: 1080 } });
  f.click('#qpTwoHours'); appendMode(f);
  assert.equal(f.preview().preview.activity.start, 615);
  assert.equal(unavailable(f.q('#qpApplyStart')), true, 'future plans cannot start a timer');
  f.click('#qpApply');
  assert.equal(plansOf(f.state(), '2026-12-10')[0].start, 615);
  assert.equal(f.state().timer, null);
});

test('past dates, explicit overlaps and an overnight session fail without modifying the saved workspace', async t => {
  const f = await fixture(t);
  for (const scenario of [
    { label: 'past day', seed: { date: '2026-12-08' } },
    { label: 'completed history overlap', seed: { blocks: [{ id: 'history', startMinute: 840, minutes: 30,
      done: true, remainingMs: 0, trackedMs: 300000, lockedSlot: { start: 840, end: 870 } }] }, time: '14:00' },
    { label: 'past start today', seed: {}, time: '11:59' },
    { label: 'overnight', seed: {}, time: '23:00' }
  ]) {
    seed(f, scenario.seed);
    const before = f.state(), record = f.w.localStorage.getItem('metron.local.record');
    f.w.MetronQuickPlan.open({ preset: 'balanced', minutes: 120 }); appendMode(f);
    if (scenario.label === 'past day') {
      assert.equal(f.q('#qpDialog').open, false);
      assertUntouched(f, before, record, scenario.label);
      continue;
    }
    if (scenario.time) { f.change('#qpStartMode', 'custom'); f.change('#qpStartTime', scenario.time); }
    f.click('#qpApply');
    assertUntouched(f, before, record, scenario.label);
    assert.ok(f.preview().error || f.q('#qpError').textContent.trim() || f.q('#qpNotice').textContent.trim(), scenario.label + ' explains the problem');
    f.q('#qpDialog').close();
  }
});

test('the day’s interval and activity limits reject the whole addition atomically', async t => {
  const f = await fixture(t);
  const crowded = Array.from({ length: 160 }, (_, i) => ({ id: 'old-' + i, title: 'Earlier ' + i, minutes: 1, startMinute: i }));
  const activities = Array.from({ length: 40 }, (_, i) => ({ id: 'activity-' + i, title: 'Existing activity ' + i,
    category: 'work', workType: 'writing', start: i * 2, duration: 1, rhythm: { id: 'continuous' } }));
  for (const scenario of [{ label: '160 intervals', seed: { blocks: crowded } }, { label: '40 activities', seed: { activities } }]) {
    seed(f, scenario.seed);
    const before = f.state(), record = f.w.localStorage.getItem('metron.local.record');
    f.click('#qpTwoHours'); appendMode(f);
    f.click('#qpApply');
    assertUntouched(f, before, record, scenario.label);
    assert.ok(f.preview().error || f.q('#qpError').textContent.trim());
    f.q('#qpDialog').close();
  }
});

test('changing the calendar, workspace or selected date invalidates an old preview', async t => {
  const f = await fixture(t);
  for (const scenario of [
    { label: 'new block after preview', mutate: `getDay().blocks.push({...freshBlock({title:'New event',type:'admin',minutes:30}),id:'intervening',startMinute:720});` },
    { label: 'updated recorded time', mutate: 'getDay().blocks[0].trackedMs += 1000; getDay().blocks[0].remainingMs -= 1000;' },
    { label: 'workspace replaced', mutate: 'state = normalizeState(JSON.parse(JSON.stringify(state)));' },
    { label: 'date changed', mutate: "currentDate = '2026-12-10'; getDay();" }
  ]) {
    seed(f, { blocks: [{ id: 'original', minutes: 20, startMinute: 600 }] });
    f.click('#qpTwoHours'); appendMode(f);
    f.eval(scenario.mutate);
    const changed = f.state(), record = f.w.localStorage.getItem('metron.local.record');
    f.click('#qpApply');
    assertUntouched(f, changed, record, scenario.label);
    assert.ok(f.preview().error || f.q('#qpError').textContent.trim(), scenario.label + ' requires a fresh preview');
    f.q('#qpDialog').close();
  }
});

test('a later clock minute refreshes placement and asks for another Add before changing the calendar', async t => {
  const f = await fixture(t);
  seed(f);
  f.click('#qpTwoHours'); appendMode(f);
  assert.equal(f.preview().preview.activity.start, 720);
  const before = f.state(), record = f.w.localStorage.getItem('metron.local.record');
  f.clock.now += 61000;
  f.click('#qpApply');
  assertUntouched(f, before, record, 'the initially shown slot became stale');
  assert.equal(f.preview().preview.activity.start, 721);
  assert.equal(f.q('#qpDialog').open, true);
  f.click('#qpApply');
  assert.equal(plansOf(f.state())[0].start, 721);
  assert.equal(f.state().timer, null);
});

test('an unresolved local-tab conflict prevents quick-plan commits', async t => {
  const f = await fixture(t);
  seed(f);
  f.click('#qpTwoHours'); appendMode(f);
  const oldValue = f.w.localStorage.getItem('metron.local.record');
  const previous = JSON.parse(oldValue), other = f.state();
  dayOf(other).deliverable = 'Other tab edit';
  const newValue = JSON.stringify({ data: other, revision: previous.revision + 1, updatedAt: START });
  f.w.localStorage.setItem('metron.local.record', newValue);
  f.w.dispatchEvent(new f.w.StorageEvent('storage', { key: 'metron.local.record', oldValue, newValue,
    storageArea: f.w.localStorage, url: BASE }));
  assert.equal(f.w.ThesisCloud.pending, true);
  const before = f.state();
  f.click('#qpApply');
  assertUntouched(f, before, newValue, 'resolve local conflict before adding a plan');
  assert.ok(f.preview().error || f.q('#qpError').textContent.trim());
});

test('Add & start is explicit and starts only the newly added current-day focus interval', async t => {
  const now = START + 30500;
  const f = await fixture(t, { now });
  seed(f);
  f.click('#qpTwoHours'); appendMode(f);
  assert.equal(f.state().timer, null);
  assert.equal(unavailable(f.q('#qpApplyStart')), false);
  f.click('#qpApplyStart');
  const state = f.state(), activity = plansOf(state)[0], first = dayOf(state).blocks.find(b => b.activityId === activity.id);
  assert.equal(state.timer.blockId, first.id);
  assert.equal(state.timer.date, '2026-12-09');
  assert.equal(state.timer.startedAt, now, 'actual timekeeping retains seconds and milliseconds');
  assert.equal(state.timer.deadline, now + 50 * 60000);
  assert.equal(first.type, 'writing');
  assert.equal(first.trackedMs, 0);
  assert.equal(dayOf(state).selectedId, first.id);
});

test('Add block creates one named calendar activity and leaves successful session preferences intact', async t => {
  const f = await fixture(t);
  seed(f);
  f.click('#qpThreeHours'); appendMode(f);
  f.change('#qpPreset', 'pomodoro');
  f.click('#qpApply');
  const prefs = f.state().ui.quickPlan, old = f.state();
  f.click('#qpFocusAdd');
  f.change('#qpName', 'Walk outside');
  f.change('#qpBlockCategory', 'relax');
  f.change('#qpBlockMinutes', 20);
  f.click('#qpApply');
  const after = f.state(), activity = plansOf(after).find(a => a.title === 'Walk outside');
  assert.ok(activity);
  assert.equal(activity.category, 'relax');
  assert.equal(activity.duration, 20);
  assert.equal(activity.start, 900);
  assert.equal(dayOf(after).blocks.filter(b => b.activityId === activity.id).length, 1);
  assert.deepEqual(after.ui.quickPlan, prefs);
  for (const block of dayOf(old).blocks) assert.deepEqual(dayOf(after).blocks.find(b => b.id === block.id), block);
  assert.equal(after.timer, null);
  assert.equal(f.totals().todayMs, 0);
});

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
      // JSDOM does not provide this browser platform API itself.
      window.structuredClone = value => structuredClone(value);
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
  assert.ok(w.MetronQuickPlan, 'the quick-plan UI must initialize in the actual app');
  const q = selector => document.querySelector(selector);
  const click = selector => { const node = q(selector); assert.ok(node, selector); node.click(); };
  const input = (selector, value) => {
    const node = q(selector); assert.ok(node, selector); node.value = value;
    node.dispatchEvent(new w.Event('input', { bubbles: true }));
  };
  const change = (selector, value) => {
    const node = q(selector); assert.ok(node, selector); node.value = String(value);
    node.dispatchEvent(new w.Event('input', { bubbles: true }));
    node.dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  const submit = selector => q(selector).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  return { w, document, q, click, input, change, submit, requests, outside, errors, cssWarnings, clock,
    eval: source => w.eval(source),
    state: () => plain(w.eval('state')),
    preview: () => plain(w.MetronQuickPlan.snapshot()),
    slots: () => plain(w.eval('scheduleSlots(getDay())')).map(({ id, start, end }) => ({ id, start, end })),
    saved: () => JSON.parse(w.localStorage.getItem('metron.local.record')),
    summary: () => plain(w.eval('MetronFriendsCore.buildSummary(state)')),
    totals: () => plain(w.eval('MetronFriendsCore.displayTotals(MetronFriendsCore.buildSummary(state))')),
    advance(ms) { clock.now += ms; w.tick(); } };
}


// Exercise the default workspace from the portable QA page, including its initial blocks.
for (const [time, gap] of [['22:00', 120], ['22:01', 119], ['22:54', 66], ['23:59', 1]]) {
  test(`Balanced after the current plan at ${time} respects the midnight boundary`, async t => {
    const f = await fixture(t, { now: new Date('2026-12-09T' + time + ':00').getTime() });
    const initial = plansOf(f.state()).length;
    f.click('#qpSlow');
    appendMode(f);
    f.change('#qpSlowLong', 1);
    assert.equal(f.q('#qpForm').checkValidity(), false);
    f.change('#qpPreset', 'balanced');
    assert.equal(f.q('#qpForm').checkValidity(), true);
    assert.equal(f.q('#qpSlowLong').disabled, true);
    assert.equal(f.q('#qpApply').disabled, gap < 120);
    if (gap < 120) {
      const before = f.state(), record = f.w.localStorage.getItem('metron.local.record');
      assert.equal(f.preview().preview.placement.largestGapMinutes, gap);
      assert.match(f.q('#qpPreview').textContent, /midnight/);
      assert.doesNotMatch(f.q('#qpPreview').textContent, /Start now/i);
      f.click('#qpApply');
      assert.equal(f.q('#qpDialog').open, true);
      assertUntouched(f, before, record, 'a valid form without enough space cannot submit');
      assert.equal(unavailable(f.q('#qpShortBlock')), false);
      f.click('#qpShortBlock');
      assertUntouched(f, before, record, 'a shorter preview requires confirmation');
    }
    assert.equal(f.q('#qpApply').disabled, false);
    f.click('#qpApply');
    assert.equal(f.q('#qpDialog').open, false);
    const saved = f.saved().data, written = plansOf(saved);
    assert.equal(written.length, initial + 1);
    assert.equal(written.at(-1).start, 1440 - gap);
    assert.equal(written.at(-1).duration, gap === 120 ? 120 : Math.min(25, gap));
    assert.ok(written.at(-1).start + written.at(-1).duration <= 1440);
    assert.equal(saved.timer, null);
  });
}

test('a late minute rollover between preview and submit preserves the workspace', async t => {
  const f = await fixture(t, { now: new Date('2026-12-09T22:00:59').getTime() });
  f.click('#qpTwoHours'); appendMode(f);
  assert.equal(f.q('#qpApply').disabled, false);
  const before = f.state(), record = f.w.localStorage.getItem('metron.local.record');
  f.clock.now += 1000;
  f.click('#qpApply');
  assert.equal(f.q('#qpDialog').open, true);
  assert.equal(f.q('#qpApply').disabled, true);
  assert.match(f.q('#qpPreview').textContent, /midnight/);
  assertUntouched(f, before, record, 'a stale preview cannot add a plan after the cutoff');
});
