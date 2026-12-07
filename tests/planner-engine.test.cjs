'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../static/planner-engine.js');

const date = '2026-12-07'; // Monday.
const profile = (overrides = {}) => ({
  preset: 'weekday', configured: true, dayStart: 420, dayEnd: 1320,
  workStart: 540, workEnd: 1020, workMinutes: 480,
  workDays: [1, 2, 3, 4, 5], rhythm: { id: 'balanced' }, activities: [],
  ...overrides
});
const work = (id, start, duration, overrides = {}) => ({
  id, title: 'Work ' + id, start, duration, category: 'work', kind: 'work',
  rhythm: { id: 'continuous' }, workType: 'writing', group: false,
  blockIds: [id], ...overrides
});
const pause = (id, start, duration, overrides = {}) => ({
  id, title: 'Timer break ' + id, start, duration, category: 'relax', kind: 'other',
  rhythm: { id: 'continuous' }, workType: 'break', group: false,
  blockIds: [id], ...overrides
});
const reportedKeptPlan = () => [
  work('first', 540, 90), pause('pause', 630, 30),
  work('second', 660, 90, { workType: 'analysis' })
];
const gym = { id: 'gym', kind: 'gym', title: 'Gym', category: 'exercise',
  duration: 60, preferred: 1080, days: [1], fixed: true };
const workRows = result => result.plan.filter(a => a.category === 'work');
const workSlots = result => workRows(result).map(a => [a.start, a.duration]);

test('reported 09:00–17:00 keep-plan case fills its 8-hour budget without a false 30-minute warning', () => {
  const occupied = reportedKeptPlan();
  const original = structuredClone(occupied);
  const result = P.makePlan(profile({ activities: [gym] }), date, occupied);

  assert.deepEqual(workSlots(result), [[750, 120], [870, 120], [990, 30]]);
  assert.equal(result.workMinutes, 270);
  assert.equal(result.focusMinutes, 230); // 50/10 rhythm: 100 + 100 + 30.
  assert.deepEqual(result.budget, {
    targetMinutes: 480, keptMinutes: 210, newMinutes: 270, totalMinutes: 480,
    shortfallMinutes: 0, keptFocusMinutes: 180, newFocusMinutes: 230,
    focusMinutes: 410, keptBreakMinutes: 30, newBreakMinutes: 40,
    breakMinutes: 70, keptStandaloneBreakMinutes: 30
  });
  assert.deepEqual(result.unplaced, []);
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.plan.filter(a => a.category === 'exercise').map(a => [a.start, a.duration]), [[1080, 60]]);
  assert.deepEqual(occupied, original, 'suggesting a plan must not alter kept history');
});

test('a legacy work/break/work sequence and an equivalent grouped activity consume the same budget', () => {
  const legacy = P.makePlan(profile(), date, reportedKeptPlan());
  const grouped = P.makePlan(profile(), date, [work('group', 540, 210, {
    group: true, blockIds: ['first', 'pause', 'second'],
    rhythm: { id: 'custom', work: 90, rest: 30, long: 30, every: 4 }
  })]);

  assert.deepEqual(workSlots(grouped), workSlots(legacy));
  for (const key of ['keptMinutes', 'newMinutes', 'totalMinutes', 'shortfallMinutes', 'focusMinutes', 'breakMinutes']) {
    assert.equal(grouped.budget[key], legacy.budget[key], key);
  }
  assert.equal(grouped.budget.keptStandaloneBreakMinutes, 0);
  assert.deepEqual(grouped.unplaced, []);
});

test('replace mode can keep completed work and its started break without requiring the removed next work block', () => {
  const occupied = [work('completed', 540, 90, { protected: true }),
    pause('started-break', 630, 30, { protected: true })];
  const result = P.makePlan(profile(), date, occupied);

  assert.deepEqual(workSlots(result), [[660, 120], [780, 120], [900, 120]]);
  assert.equal(result.budget.keptMinutes, 120);
  assert.equal(result.budget.totalMinutes, 480);
  assert.equal(result.budget.shortfallMinutes, 0);
  assert.deepEqual(result.unplaced, []);
});

test('consecutive and final timer breaks count once while grouped rhythm breaks remain inside their duration', () => {
  const result = P.workAccounting([
    work('group', 540, 120, { group: true, rhythm: { id: 'balanced' } }),
    pause('short', 660, 5), pause('final', 665, 10)
  ]);
  assert.deepEqual(result, { workMinutes: 135, focusMinutes: 100,
    breakMinutes: 35, standaloneBreakMinutes: 15, standaloneBreakIds: ['short', 'final'] });
  assert.equal(result.focusMinutes + result.breakMinutes, result.workMinutes);
});

test('real personal commitments still produce an honest budget shortfall', () => {
  for (const commitment of [
    pause('rest', 630, 30, { workType: 'relax' }),
    pause('gym', 630, 30, { category: 'exercise', workType: 'exercise' }),
    pause('personal-rest', 630, 30, { group: true })
  ]) {
    const result = P.makePlan(profile(), date, [work('first', 540, 90), commitment, work('second', 660, 90)]);
    assert.equal(result.budget.keptMinutes, 180, commitment.id);
    assert.equal(result.budget.totalMinutes, 450, commitment.id);
    assert.equal(result.budget.shortfallMinutes, 30, commitment.id);
    assert.deepEqual(result.unplaced.map(a => [a.title, a.minutes]), [['Work time', 30]], commitment.id);
  }
});

test('leading pauses, gaps and intervening personal rest are not inferred to be work', () => {
  const cases = [
    [pause('leading', 510, 30), work('work', 540, 90)],
    [work('work', 540, 90), pause('after-gap', 645, 30)],
    [work('work', 540, 90), pause('personal', 630, 15, { workType: 'relax' }), pause('later', 645, 15)]
  ];
  for (const rows of cases) {
    const result = P.workAccounting(rows);
    assert.equal(result.workMinutes, 90);
    assert.equal(result.standaloneBreakMinutes, 0);
    assert.deepEqual(result.standaloneBreakIds, []);
  }
});

test('existing work outside a newly selected work window still counts toward the daily budget', () => {
  const p = profile({ workStart: 600, workEnd: 660, workMinutes: 180 });
  const occupied = [work('early', 420, 90), pause('early-break', 510, 30)];
  const result = P.makePlan(p, date, occupied);

  assert.deepEqual(workSlots(result), [[600, 60]]);
  assert.equal(result.budget.keptMinutes, 120);
  assert.equal(result.budget.totalMinutes, 180);
  assert.deepEqual(result.unplaced, []);
});

test('an explicit current-time floor still prevents scheduling in the past and explains genuine missing time', () => {
  const result = P.makePlan(profile(), date, reportedKeptPlan(), {}, { notBefore: 780 });

  assert.deepEqual(workSlots(result), [[780, 120], [900, 120]]);
  assert.equal(result.budget.keptMinutes, 210);
  assert.equal(result.budget.totalMinutes, 450);
  assert.equal(result.budget.shortfallMinutes, 30);
  assert.deepEqual(result.unplaced.map(a => [a.title, a.minutes]), [['Work time', 30]]);
  assert.equal(result.notes.includes('Only the remaining part of this day is being planned.'), true);
});

test('a fresh or replaced 8-hour plan starts at 09:00 and includes Balanced rhythm breaks', () => {
  const result = P.makePlan(profile(), date);
  assert.deepEqual(workSlots(result), [[540, 120], [660, 120], [780, 120], [900, 120]]);
  assert.equal(result.budget.keptMinutes, 0);
  assert.equal(result.budget.totalMinutes, 480);
  assert.equal(result.budget.focusMinutes, 400);
  assert.equal(result.budget.breakMinutes, 80);
  assert.deepEqual(result.unplaced, []);
});

test('budget accounting recomputes after preview duration, rhythm or removal edits', () => {
  const occupied = reportedKeptPlan();
  const p = profile();
  const result = P.makePlan(p, date, occupied);
  const edited = result.plan.slice(1).map(a => ({ ...a, rhythm: { id: 'continuous' } }));
  const budget = P.workBudget(p, date, occupied, edited);

  assert.equal(budget.keptMinutes, 210);
  assert.equal(budget.newMinutes, 150);
  assert.equal(budget.totalMinutes, 360);
  assert.equal(budget.shortfallMinutes, 120);
  assert.equal(budget.newFocusMinutes, 150);
  assert.equal(budget.newBreakMinutes, 0);
  assert.equal(result.budget.shortfallMinutes, 0, 'the original preview snapshot is unchanged');
});

test('a non-workday or an already satisfied budget adds no new work and has no negative shortfall', () => {
  const nonWorkday = P.makePlan(profile(), '2026-12-06', reportedKeptPlan());
  assert.equal(nonWorkday.budget.targetMinutes, 0);
  assert.equal(nonWorkday.budget.keptMinutes, 210);
  assert.equal(nonWorkday.budget.shortfallMinutes, 0);
  assert.deepEqual(workRows(nonWorkday), []);

  const satisfied = P.makePlan(profile({ workMinutes: 120 }), date, reportedKeptPlan());
  assert.equal(satisfied.budget.totalMinutes, 210);
  assert.equal(satisfied.budget.shortfallMinutes, 0);
  assert.deepEqual(workRows(satisfied), []);
  assert.deepEqual(satisfied.unplaced, []);
});

test('accounting does not mutate, reorder or trust invalid activity durations', () => {
  const rows = [work('second', 660, 90), pause('pause', 630, 30), work('first', 540, 90)];
  const original = structuredClone(rows);
  const result = P.workAccounting(rows);
  assert.equal(result.workMinutes, 210);
  assert.deepEqual(rows, original);

  const invalid = [null, {}, work('infinite', 540, Infinity), work('negative', 540, -1),
    work('not-a-number', 540, NaN), work('string', 540, '90')];
  assert.equal(P.workAccounting(invalid).workMinutes, 0);
  assert.equal(P.workAccounting(null).workMinutes, 0);
});
