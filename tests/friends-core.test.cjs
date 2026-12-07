'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const core = require('../static/friends-core.js');

const minute = 60000;
const dayKey = '2026-12-09'; // Wednesday; all fixture timestamps are local, like Metron's plan dates.
const now = new Date(dayKey + 'T12:00:00').getTime();
const block = (overrides = {}) => ({ id: 'work', type: 'writing', minutes: 25,
  trackedMs: 0, remainingMs: 25 * minute, done: false, ...overrides });
const day = (overrides = {}) => ({ blocks: [], manualSessions: [], habit: {
  entryMinutes: 2, entryTrackedMs: 0, remainingMs: 2 * minute }, ...overrides });
const state = (d = day(), overrides = {}) => ({ days: { [dayKey]: d }, timer: null, entryTimer: null, ...overrides });
const running = (overrides = {}) => ({ date: dayKey, blockId: 'work', startedAt: now - 5 * minute,
  deadline: now + 20 * minute, ...overrides });

test('empty or malformed state produces a zero summary with explicit calendar dates', () => {
  for (const input of [null, undefined, {}, [], { days: [] }]) {
    const result = core.buildSummary(input, now);
    assert.deepEqual(result.today, { date: dayKey, focusMs: 0, manualMs: 0, entryMs: 0 });
    assert.deepEqual(result.week, { start: '2026-12-07', end: '2026-12-13', focusMs: 0, manualMs: 0, entryMs: 0 });
    assert.equal(result.active, null);
    assert.equal(typeof result.timezone, 'string');
  }
});

test('only settled writing, analysis, reading and planning blocks count as focus', () => {
  const types = ['writing', 'analysis', 'reading', 'planning', 'admin', 'break', 'relax', 'exercise', 'cooking', 'life', 'other'];
  const s = state(day({ blocks: types.map(type => block({ type, trackedMs: 10 * minute })) }));
  assert.equal(core.buildSummary(s, now).today.focusMs, 40 * minute);
});

test('manual work and tiny entries remain separate without counting a confirmation as time', () => {
  const s = state(day({ blocks: [block({ trackedMs: 10 * minute })],
    manualSessions: [{ ms: 12 * minute, label: 'Private task' }],
    habit: { confirmedAt: now, entryTrackedMs: 2 * minute } }));
  const result = core.buildSummary(s, now);
  assert.deepEqual(result.today, { date: dayKey, focusMs: 10 * minute, manualMs: 12 * minute, entryMs: 2 * minute });
  assert.equal(core.displayTotals(result, now).todayMs, 24 * minute);
  s.days[dayKey].habit.entryTrackedMs = 0;
  assert.equal(core.buildSummary(s, now).today.entryMs, 0);
});

test('completion adds no planned minutes and restarts retain already settled time', () => {
  const s = state(day({ blocks: [block({ done: true, trackedMs: 4 * minute, remainingMs: 0 })] }));
  assert.equal(core.buildSummary(s, now).today.focusMs, 4 * minute);
  s.days[dayKey].blocks[0].done = false;
  s.days[dayKey].blocks[0].remainingMs = 25 * minute;
  assert.equal(core.buildSummary(s, now).today.focusMs, 4 * minute);
});

test('running focus is separate from settled totals and is added exactly once for display', () => {
  const s = state(day({ blocks: [block({ trackedMs: 3 * minute })] }), { timer: running() });
  const summary = core.buildSummary(s, now);
  assert.equal(summary.today.focusMs, 3 * minute);
  assert.deepEqual(summary.active, { date: dayKey, startedAt: now - 5 * minute, deadline: now + 20 * minute, type: 'focus' });
  assert.deepEqual(core.displayTotals(summary, now), { todayMs: 8 * minute, weekMs: 8 * minute, active: true });
  assert.equal(core.displayTotals(summary, now + minute).todayMs, 9 * minute);
});

test('expired focus is capped at its deadline, including after the source tab closes', () => {
  const s = state(day({ blocks: [block({ trackedMs: 3 * minute })] }), { timer: running() });
  const summary = core.buildSummary(s, now);
  assert.deepEqual(core.displayTotals(summary, now + 10 * 60 * minute), {
    todayMs: 28 * minute, weekMs: 28 * minute, active: false
  });
});

test('settling a timer replaces the active segment without double counting', () => {
  const s = state(day({ blocks: [block({ trackedMs: 3 * minute })] }), { timer: running() });
  const before = core.displayTotals(core.buildSummary(s, now), now).todayMs;
  s.days[dayKey].blocks[0].trackedMs += 5 * minute;
  s.days[dayKey].blocks[0].remainingMs = 20 * minute;
  s.timer = null;
  const after = core.displayTotals(core.buildSummary(s, now), now).todayMs;
  assert.equal(before, after);
});

test('tiny-entry timers use their own settled and active time', () => {
  const s = state(day({ habit: { entryTrackedMs: minute, entryMinutes: 2, remainingMs: 2 * minute } }), {
    entryTimer: { date: dayKey, startedAt: now - 30000, deadline: now + 90000 }
  });
  const summary = core.buildSummary(s, now);
  assert.equal(summary.today.entryMs, minute);
  assert.equal(summary.active.type, 'entry');
  assert.equal(core.displayTotals(summary, now).todayMs, 90000);
  assert.equal(core.displayTotals(summary, now + 10 * minute).todayMs, 3 * minute);
});

test('a running admin or break never adds focus time or falls through to a second timer', () => {
  for (const type of ['break', 'admin', 'exercise']) {
    const s = state(day({ blocks: [block({ type })] }), {
      timer: running(), entryTimer: { date: dayKey, startedAt: now - 30000, deadline: now + 90000 }
    });
    assert.equal(core.buildSummary(s, now).active, null);
    assert.equal(core.displayTotals(core.buildSummary(s, now), now).todayMs, 0);
  }
});

test('an active segment stays on the original plan date when midnight passes', () => {
  const today = '2026-12-10', current = new Date(today + 'T00:10:00').getTime();
  const start = current - 20 * minute;
  const s = state(day({ blocks: [block({ trackedMs: 3 * minute })] }), {
    timer: running({ startedAt: start, deadline: start + 25 * minute })
  });
  const summary = core.buildSummary(s, current);
  assert.equal(summary.today.date, today);
  assert.equal(summary.today.focusMs, 0);
  assert.equal(core.displayTotals(summary, current).todayMs, 0);
  assert.equal(core.displayTotals(summary, current).weekMs, 23 * minute);
});

test('Monday starts a new week and prior-Sunday running time does not leak into it', () => {
  const current = new Date('2026-12-14T00:10:00').getTime();
  const s = { days: { '2026-12-13': day({ blocks: [block({ trackedMs: 3 * minute })] }) },
    timer: { date: '2026-12-13', blockId: 'work', startedAt: current - 20 * minute, deadline: current + 5 * minute } };
  const result = core.buildSummary(s, current);
  assert.equal(result.week.start, '2026-12-14');
  assert.equal(core.displayTotals(result, current).weekMs, 0);
});

test('the current local week is aggregated independently of a viewed or selected plan date', () => {
  const s = { currentDate: '2026-01-01', days: {
    '2026-12-06': day({ blocks: [block({ trackedMs: 100 * minute })] }),
    '2026-12-07': day({ blocks: [block({ trackedMs: 5 * minute })] }),
    '2026-12-08': day({ manualSessions: [{ ms: 7 * minute }] }),
    [dayKey]: day({ habit: { entryTrackedMs: minute } }),
    '2026-12-10': day({ blocks: [block({ trackedMs: 100 * minute })] })
  } };
  assert.deepEqual(core.buildSummary(s, now).week, {
    start: '2026-12-07', end: '2026-12-13', focusMs: 5 * minute, manualMs: 7 * minute, entryMs: minute
  });
});

test('future, invalid, missing-block and inconsistent timers contribute no live time', () => {
  const invalid = [
    running({ startedAt: now + 61000, deadline: now + 25 * minute + 61000 }),
    running({ date: '2026-12-10' }), running({ date: '2026-02-30' }),
    running({ blockId: 'missing' }), running({ deadline: now - 6 * minute }),
    running({ startedAt: NaN }), running({ startedAt: String(now) }),
    running({ deadline: Infinity }), running({ deadline: now + 24 * 60 * minute })
  ];
  for (const timer of invalid) {
    assert.equal(core.buildSummary(state(day({ blocks: [block()] }), { timer }), now).active, null);
  }
  assert.equal(core.buildSummary(state(day({ blocks: [block({ remainingMs: minute })] }), { timer: running() }), now).active, null);
  assert.equal(core.buildSummary(state(day({ blocks: [block({ done: true })] }), { timer: running() }), now).active, null);
});

test('a small clock difference never adds negative time or shows an unstarted timer as active', () => {
  const s = state(day({ blocks: [block()] }), { timer: running({ startedAt: now + 30000, deadline: now + 25 * minute + 30000 }) });
  const result = core.buildSummary(s, now);
  assert.notEqual(result.active, null);
  assert.deepEqual(core.displayTotals(result, now), { todayMs: 0, weekMs: 0, active: false });
});

test('malformed tiny-entry duration or remaining time is rejected', () => {
  const s = state(day(), { entryTimer: { date: dayKey, startedAt: now - minute, deadline: now + 2 * minute } });
  assert.equal(core.buildSummary(s, now).active, null);
  s.entryTimer.deadline = now;
  assert.equal(core.buildSummary(s, now).active, null); // RemainingMs is 2m, segment is 1m.
});

test('counter sanitization rejects nonnumeric time and bounds damaged or imported totals', () => {
  const values = [NaN, Infinity, -1, '60000', null, undefined, 20.9, Number.MAX_VALUE];
  const s = state(day({ blocks: values.map(trackedMs => block({ trackedMs })),
    manualSessions: values.map(ms => ({ ms })), habit: { entryTrackedMs: Infinity } }));
  const result = core.buildSummary(s, now);
  assert.equal(result.today.focusMs, core.MAX_COUNTER_MS);
  assert.equal(result.today.manualMs, core.MAX_COUNTER_MS);
  assert.equal(result.today.entryMs, 0);
  assert.equal(JSON.stringify(result).includes('null'), true); // The intentional inactive timer, not NaN counters.
  const fractional = core.buildSummary(state(day({ blocks: [block({ trackedMs: 20.9 })] })), now);
  assert.equal(fractional.today.focusMs, 20);
});

test('does not read inherited day records', () => {
  const days = Object.create({ [dayKey]: day({ blocks: [block({ trackedMs: minute })] }) });
  assert.equal(core.buildSummary({ days }, now).today.focusMs, 0);
});

test('only whitelisted fields are emitted and source state is not mutated', () => {
  const s = state(day({ blocks: [block({ title: 'SECRET TITLE', output: 'SECRET OUTPUT', trackedMs: minute })],
    manualSessions: [{ ms: minute, label: 'SECRET MANUAL' }], deliverable: 'SECRET PLAN',
    habit: { entryTrackedMs: minute, evidence: 'SECRET HABIT' } }), {
    ui: { displayName: 'SECRET NAME' }, parking: [{ text: 'SECRET NOTE' }], assistant: { secret: 'SECRET AI' }
  });
  const before = JSON.stringify(s);
  const summary = core.buildSummary(s, now);
  assert.deepEqual(Object.keys(summary), ['today', 'week', 'active', 'timezone']);
  assert.equal(JSON.stringify(summary).includes('SECRET'), false);
  assert.equal(JSON.stringify(summary).includes('blockId'), false);
  assert.equal(JSON.stringify(s), before);
});

test('stale snapshot dates are retained and totals never silently become a new day', () => {
  const summary = core.buildSummary(state(day({ blocks: [block({ trackedMs: 10 * minute })] })), now);
  const previous = JSON.stringify(summary);
  assert.equal(core.displayTotals(summary, now + 7 * 24 * 60 * minute).todayMs, 10 * minute);
  assert.equal(summary.today.date, dayKey);
  assert.equal(JSON.stringify(summary), previous);
});

test('malformed remote summaries cannot produce NaN, negative totals, or invented live time', () => {
  for (const input of [null, [], {}, { today: null, week: null, active: {} }]) {
    assert.deepEqual(core.displayTotals(input, now), { todayMs: 0, weekMs: 0, active: false });
  }
  const summary = { today: { date: dayKey, focusMs: NaN, manualMs: -2, entryMs: '60000' },
    week: { start: '2026-12-07', end: '2027-12-13', focusMs: minute },
    active: { date: dayKey, startedAt: now - minute, deadline: Infinity, type: 'focus' } };
  assert.deepEqual(core.displayTotals(summary, now), { todayMs: 0, weekMs: 0, active: false });
});

test('duration labels match Metron recorded-time precision', () => {
  for (const [input, expected] of [[0, '0m'], [-1, '0m'], [NaN, '0m'], [Infinity, '0m'],
    [1, '<1m'], [59999, '<1m'], [minute, '1m'], [60 * minute, '1h'], [61 * minute, '1h 1m']]) {
    assert.equal(core.formatDuration(input), expected);
  }
});

test('calendar validates actual dates, leap days and year boundaries', () => {
  assert.equal(core.validDate('2026-02-29'), false);
  assert.equal(core.validDate('2028-02-29'), true);
  assert.equal(core.validDate('2026-13-01'), false);
  assert.equal(core.validDate('2201-01-01'), false);
  assert.equal(core.monday('2027-01-01'), '2026-12-28');
  assert.equal(core.shiftDate('2026-12-31', 1), '2027-01-01');
  assert.equal(core.shiftDate('bad', 1), null);
  assert.equal(core.dateKey(new Date(NaN)), null);
});

test('week boundaries use calendar days across daylight-saving changes', () => {
  const modulePath = path.resolve(__dirname, '../static/friends-core.js');
  const program = `const c=require(${JSON.stringify(modulePath)});const cases=['2026-03-29','2026-10-25'];process.stdout.write(JSON.stringify(cases.map(date=>{const s=c.buildSummary({},new Date(date+'T12:00:00').getTime());return [s.today.date,s.week.start,s.week.end,s.timezone]})));`;
  const result = JSON.parse(execFileSync(process.execPath, ['-e', program], {
    env: { ...process.env, TZ: 'Europe/London' }, encoding: 'utf8'
  }));
  assert.deepEqual(result, [
    ['2026-03-29', '2026-03-23', '2026-03-29', 'Europe/London'],
    ['2026-10-25', '2026-10-19', '2026-10-25', 'Europe/London']
  ]);
});

test('local dates do not follow UTC when the user is in another timezone', () => {
  const modulePath = path.resolve(__dirname, '../static/friends-core.js');
  const program = `const c=require(${JSON.stringify(modulePath)});process.stdout.write(JSON.stringify(c.buildSummary({},Date.parse('2026-12-07T00:30:00Z'))));`;
  const result = JSON.parse(execFileSync(process.execPath, ['-e', program], {
    env: { ...process.env, TZ: 'America/Los_Angeles' }, encoding: 'utf8'
  }));
  assert.equal(result.today.date, '2026-12-06');
  assert.equal(result.week.start, '2026-11-30');
  assert.equal(result.week.end, '2026-12-06');
});
