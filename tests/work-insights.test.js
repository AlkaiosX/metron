'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const api = require('../static/work-insights.js');

const minute = 60000;
const date = '2026-12-16';
const fresh = () => ({days:{}, assistant:{consent:{enabled:true}, feedback:[]}});
const label = (_, goal) => goal.text;
const time = day => [...day.blocks, ...day.replannedBlocks].reduce((n, b) => n + b.trackedMs, day.manualMs || 0) +
  day.workLog.reduce((n, w) => n + w.durationMs, 0);
const report = (state, key = date) => api.report(state, key, label, time);

function log(state, key, labels = ['deep'], start = 540, rating = 1, tags = [], minutes = 25) {
  const day = state.days[key] ||= {blocks:[], replannedBlocks:[], goalSessions:[], workLog:[], priorities:[], habit:{}};
  const id = 'b' + day.blocks.length, token = 'token' + id, totalMs = minutes * minute;
  const completedAt = Date.parse(key + 'T00:00:00Z') + start * minute + totalMs;
  const marker = {token, rating, completedAt, answeredAt:completedAt + 500};
  const block = {id, type:'writing', trackedMs:totalMs, completionFeedback:marker};
  const goals = labels.map((text, i) => ({id:id + '-' + i, text, ms:totalMs / labels.length}));
  const session = {token, blockId:id, completedAt, totalMs, goals};
  const row = {scope:'interval', targetId:id, date:key, updatedAt:marker.answeredAt, tags, rating,
    context:{start, category:'work', basis:'timer', duration:minutes}};
  day.goalSessions.push(session);
  day.blocks.push(block);
  day.priorities.push(...goals.map(g => ({id:g.id, text:g.text, done:false})));
  state.assistant.feedback.push(row);
  return {day, session, row, block, marker};
}

test('shares the goal ledger without re-counting it, including unattributed and manual time', () => {
  const s = fresh();
  const {day, session} = log(s, date, ['deep', 'shallow', 'unknown'], 540, 1, [], 30);
  session.intendedGoal = {id:'plan', text:'deep'};
  day.manualMs = 5 * minute;
  log(s, date, [], 580, 0, [], 15);
  log(s, date, ['deep'], 610, 1, [], 10);
  day.habit.entryTrackedMs = 2 * minute;
  const before = structuredClone(s);
  const r = report(s).today;
  assert.equal(r.totalMs, 60 * minute);
  assert.equal(r.deepMs, 20 * minute);
  assert.equal(r.shallowMs, 10 * minute);
  assert.equal(r.unknownMs, 30 * minute);
  assert.equal(r.deepPct, 33);
  assert.equal(r.rated, 1);
  assert.equal(r.done, 0);
  assert.deepEqual(s, before);
});

test('fractional shares and nonstandard labels never inflate the total', () => {
  const s = fresh();
  const {session, block, day} = log(s, date, ['deep','shallow','__proto__']);
  block.trackedMs = session.totalMs = 1001;
  for (const goal of session.goals) goal.ms = 1001/3;
  day.goalSessions.push(structuredClone(session));
  const r = report(s).today;
  assert.equal(r.totalMs, 1001);
  assert.ok(Math.abs(r.deepMs - 1001/3) < 1e-8);
  assert.ok(Math.abs(r.shallowMs - 1001/3) < 1e-8);
  assert.equal(r.rated, 0);
});

test('deleting a block cannot appropriate unrelated work, but kept blocks still count', () => {
  const s = fresh();
  const {day, block} = log(s, date);
  day.manualMs = 100 * minute;
  day.blocks = [];
  assert.equal(report(s).today.deepMs, 0);
  day.replannedBlocks.push(block);
  const r = report(s).today;
  assert.equal(r.deepMs, 25 * minute);
  assert.equal(r.unknownMs, 100 * minute);
});

test('explicit admin adds shallow work, never fills gaps in deep focus', () => {
  const s = fresh();
  const {day} = log(s, date);
  day.blocks.push({type:'admin', trackedMs:10*minute}, {type:'break', trackedMs:5*minute});
  day.replannedBlocks.push({type:'admin', trackedMs:5*minute});
  const fallback = api.report(s, date, label, () => 25*minute).today;
  assert.equal(fallback.totalMs, 40*minute);
  assert.equal(fallback.adminMs, 15*minute);
  assert.equal(fallback.shallowMs, 15*minute);
  assert.equal(fallback.deepMs, 25*minute);
  const live = api.report(s, date, label, () => 25*minute, () => 25*minute).today;
  assert.equal(live.focusMs, 25*minute);
  assert.equal(live.deepPct, 50);
  assert.equal(live.totalMs, 50*minute);
  const bounded = api.report(s, date, label, () => 0).today;
  assert.equal(bounded.deepMs, 0);
  assert.equal(bounded.shallowMs, 15*minute);
});

test('cross-midnight extra time uses the actual work date and source checklist labels once', () => {
  const s = fresh(), yesterday = '2026-12-15';
  const {session, day} = log(s, yesterday, ['deep','shallow']);
  const next = log(s, date, [], 120, 0, [], 5);
  const record = {sourceDate:yesterday, completionToken:session.token, sourceBlockId:session.blockId};
  day.workLog.push({...record, durationMs:5*minute});
  next.day.workLog.push({...record, durationMs:10*minute});
  session.totalMs += 15*minute;
  session.goals.forEach(g => g.ms = 20*minute);
  const r = report(s);
  assert.equal(r.week.deepMs, 20*minute);
  assert.equal(r.today.shallowMs, 5*minute);
  assert.equal(r.today.unknownMs, 5*minute);
  assert.equal(report(s, yesterday).today.deepMs, 15*minute);
  day.blocks = [];
  assert.equal(report(s).week.deepMs, 7.5*minute);
});

test('a later run has its own time and only its matching journal rating counts', () => {
  const s = fresh();
  const first = log(s, date), second = log(s, date, ['deep'], 620, 0);
  second.session.blockId = first.block.id;
  second.row.targetId = first.block.id;
  first.day.blocks.pop();
  first.block.trackedMs += second.block.trackedMs;
  first.block.completionFeedback = second.marker;
  const r = report(s).today;
  assert.equal(r.rated, 1);
  assert.equal(r.great, 0);
  assert.equal(r.deepMs, 50*minute);
  s.assistant.feedback.pop();
  assert.equal(report(s).today.rated, 0);
});

test('dates compare Monday through selected weekday across year boundaries, excluding future days', () => {
  const s = fresh();
  for (const key of ['2025-12-22','2025-12-25','2025-12-26','2025-12-29','2026-01-01','2026-01-02'])
    log(s, key).day.priorities[0].done = true;
  const r = report(s, '2026-01-01');
  assert.equal(r.week.from, '2025-12-29');
  assert.equal(r.previous.to, '2025-12-25');
  assert.equal(r.previous.days, 2);
  assert.equal(r.week.done, 2);
  assert.equal(r.week.rated, 2);
  assert.equal(report(s, '2025-12-28').week.days, 3);
  assert.throws(() => report(s, '2025-02-29'), RangeError);
});

test('an experiment is picked using the full previous week and never from the current outcome', () => {
  const s = fresh();
  log(s, '2026-12-07', ['shallow']);
  log(s, '2026-12-13', ['shallow', 'deep']);
  log(s, date).day.habit.friction = 'distraction';
  const r = report(s);
  assert.equal(r.previous.days, 1);
  assert.equal(r.experiment.id, 'deep-first');
  s.days['2026-12-13'].habit.friction = 'energy';
  assert.equal(report(s).experiment.id, 'energy');
  assert.equal(report(s).obstacle.id, 'distraction');
});

test('saved trials resolve from a fixed vocabulary and ignore untrusted text', () => {
  const s = fresh();
  for (const id of ['next-step','deep-first','one-goal','large','energy','cue','other','distraction','unclear'])
    assert.ok(api.experimentTitle(id));
  for (const id of ['__proto__','<script>','constructor','toString',null,{},['large']])
    assert.equal(api.experimentTitle(id), '');
  log(s, '2026-12-10', ['deep','deep']);
  const {experiment} = report(s);
  assert.equal(experiment.id, 'one-goal');
  assert.equal(experiment.title, api.experimentTitle('one-goal'));
});

test('goal-specific recommendations prefer opt-in tags and distinguish a daily obstacle', () => {
  const s = fresh();
  const {day} = log(s, date, ['deep'], 480, -1, ['distracted','interrupted']);
  day.habit.friction = 'large';
  log(s, date, ['deep','shallow'], 620, -1, ['tired']);
  const deep = (_, g) => g.text === 'deep';
  const shallow = (_, g) => g.text === 'shallow';
  assert.equal(api.obstacle(s, date, deep).id, 'distraction');
  assert.equal(api.obstacle(s, date, deep).days, 1);
  assert.equal(api.obstacle(s, date, shallow).id, 'large');
  assert.match(api.obstacle(s, date, shallow).reason, /Daily/);
  assert.equal(api.obstacle(s, date, () => false), null);
  s.assistant.consent.enabled = false;
  assert.equal(api.obstacle(s, date, deep).id, 'large');
  day.habit.friction = 'clear';
  assert.equal(api.obstacle(s, date, deep), null);
});

test('unallocated and pre-ledger check-ins inform the weekly experiment but never a specific goal', () => {
  const s = fresh();
  log(s, '2026-12-11', [], 480, -1, ['distracted']);
  const prior = log(s, '2026-12-12', [], 540, -1, ['interrupted']);
  delete prior.day.goalSessions;
  const r = report(s);
  assert.equal(r.obstacle.id, 'distraction');
  assert.equal(r.obstacle.days, 2);
  assert.equal(r.experiment.id, 'distraction');
  assert.equal(api.obstacle(s, date, () => true), null);
  const week = report(s, '2026-12-13').week;
  assert.equal(week.rated, 0);
  assert.equal(week.unknownMs, 50 * minute);
  s.assistant.consent.enabled = false;
  assert.equal(report(s).obstacle, null);
  assert.equal(report(s).experiment.id, 'next-step');
});

test('global tags require a current answered focus block and matching opt-in journal entry', () => {
  for (const invalidate of [
    ({marker}) => { marker.answeredAt = 0; },
    ({marker}) => { marker.rating = 1; },
    ({block}) => { block.done = false; },
    ({block}) => { block.type = 'break'; },
    ({block}) => { delete block.completionFeedback; },
    ({block}) => { block.completedAt = block.completionFeedback.completedAt + 1; },
    ({row, marker}) => { row.updatedAt = marker.completedAt - 1; },
    ({row}) => { row.scope = 'day'; },
    ({row}) => { row.tags = []; row.note = 'distracted'; }
  ]) {
    const s = fresh();
    const sample = log(s, date, [], 540, -1, ['distracted']);
    invalidate(sample);
    assert.equal(report(s).obstacle, null);
  }
});

test('last seven days, one vote per day and most recent tie break, no arbitrary text', () => {
  const s = fresh();
  for (const [k,v] of [['09','large'],['10','large'],['11','energy'],['12','__proto__'],['13','clear']]) {
    const {day, row} = log(s, '2026-12-' + k);
    day.habit.friction = v;
    row.note = '<img src=x onerror=alert(1)> distracted';
    row.tags = ['constructor','__proto__'];
  }
  const r = report(s);
  assert.equal(r.obstacle.id, 'energy');
  assert.doesNotMatch(JSON.stringify(r), /img|distracted|__proto__/);
});

function sample() {
  const s = fresh();
  for (const k of ['12','13','14','15']) {
    log(s, '2026-12-' + k, ['deep'], 540, 1);
    log(s, '2026-12-' + k, ['deep'], 900, 0);
  }
  return s;
}

test('two adequately sampled windows rank by self-report, with sample count', () => {
  const s = sample();
  log(s, '2026-12-12', ['deep','deep'], 480, 1);
  log(s, date, ['deep','shallow'], 525, -1);
  log(s, date, ['shallow'], 535, -1);
  log(s, '2026-10-21', ['deep'], 550, -1);
  log(s, '2026-12-17', ['deep'], 550, -1);
  const {peak} = report(s);
  assert.equal(peak.label, '08:00–10:00');
  assert.equal(peak.count, 5);
  assert.equal(peak.days, 4);
});

test('no peak from ties, sparse data, missing context, untimed plans, mixed blocks or repeated same-day ratings', () => {
  for (const c of [null, {basis:'plan', start:540, duration:15, category:'work'}, {basis:'timer',start:-1,duration:20,category:'work'}]) {
    const s = sample();
    s.assistant.feedback[0].context = c;
    assert.equal(report(s).peak, null);
  }
  const s = sample();
  delete s.days['2026-12-12'];
  delete s.days['2026-12-13'];
  for (let i=0; i<10; i++) log(s, date, ['deep'], 540, 1);
  assert.equal(report(s).peak, null);
  const tie = sample();
  for (const day of Object.values(tie.days)) day.blocks[1].completionFeedback.rating = 1;
  for (const row of tie.assistant.feedback) row.rating = 1;
  assert.equal(report(tie).peak, null);
});

test('learning off or erased leaves timing unavailable and the goal ledger intact', () => {
  const s = sample();
  s.assistant.feedback[0].tags = ['distracted'];
  s.assistant.consent.enabled = false;
  const r = report(s);
  assert.equal(r.peak, null);
  assert.equal(r.week.rated, 0);
  assert.equal(r.obstacle, null);
  assert.equal(r.week.deepMs, 100*minute);
  assert.match(r.peakNote, /Enable planner learning/);
  s.assistant.consent.enabled = true;
  s.assistant.feedback = [];
  assert.equal(report(s).peak, null);
  assert.equal(report(s).week.rated, 0);
});

test('browser API works with no DOM, storage, network or learning data', () => {
  const context = {};
  vm.runInNewContext(fs.readFileSync(require.resolve('../static/work-insights.js'), 'utf8'), context);
  const r = context.MetronWorkInsights.report({}, date, label, time);
  assert.equal(r.today.totalMs, 0);
  assert.equal(r.today.deepPct, 0);
  assert.equal(r.peak, null);
  assert.equal(r.obstacle, null);
});

test('a week without recorded deep work does not prescribe a deep-first experiment', () => {
  const s = fresh();
  log(s, '2026-12-07', ['shallow']);
  log(s, '2026-12-13', ['shallow']);
  log(s, date, ['deep']);
  assert.equal(report(s).experiment.id, 'one-goal');
});
