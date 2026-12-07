'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../static/metron-core.js');
const P = require('../static/planner-engine.js');
const Q = require('../static/quick-plan-core.js');

const defaults = { preset: 'balanced', minutes: 120,
  slow: { work: 10, step: 5, max: 40, rest: 5, long: 15, every: 4 }, used: false };
const asActivity = (session, overrides = {}) => ({ id: 'quick-group',
  title: session.title, category: 'work', start: 540, duration: session.duration,
  rhythm: session.rhythm, workType: 'writing', plannerSource: 'quick', ...overrides });
const workParts = session => session.segments.filter(s => s.type !== 'break');
const focusTotal = parts => parts.filter(s => s.type !== 'break').reduce((n, s) => n + s.minutes, 0);

test('Balanced quick plans use the full 2/3-hour horizon with inclusive breaks', () => {
  for (const [minutes, focus, rest] of [[120, 100, 20], [180, 150, 30]]) {
    const session = Q.makeSession({ preset: 'balanced', minutes });
    assert.equal(session.requestedMinutes, minutes);
    assert.equal(session.duration, minutes);
    assert.equal(session.freeMinutes, 0);
    assert.equal(session.focusMinutes, focus);
    assert.equal(session.breakMinutes, rest);
    assert.equal(session.rhythm.id, 'balanced');
    assert.equal(session.segments.reduce((n, s) => n + s.minutes, 0), minutes);
    assert.deepEqual(session.segments.map(s => s.minutes), Array(minutes / 60).fill([50, 10]).flat());
  }
});

test('Pomodoro quick plans preserve the existing 25/5 rhythm and fourth long break', () => {
  const two = Q.makeSession({ preset: 'pomodoro', minutes: 120 });
  assert.equal(two.duration, 120);
  assert.equal(two.focusMinutes, 100);
  assert.equal(two.breakMinutes, 20);
  assert.deepEqual(two.segments.map(s => s.minutes), [25, 5, 25, 5, 25, 5, 25, 5]);

  const three = Q.makeSession({ preset: 'pomodoro', minutes: 180 });
  assert.equal(three.duration, 180);
  assert.equal(three.focusMinutes, 145);
  assert.equal(three.breakMinutes, 35);
  assert.deepEqual(three.segments.map(s => s.minutes), [25, 5, 25, 5, 25, 5, 25, 15, 25, 5, 20]);
  assert.deepEqual(three.segments, D.segments(asActivity(three, { start: 0 })));
});

test('Start slow plans complete cycles and leave honest free time inside the requested horizon', () => {
  const two = Q.makeSession({ preset: 'slow', minutes: 120 });
  assert.equal(two.duration, 100);
  assert.equal(two.freeMinutes, 20);
  assert.equal(two.focusMinutes, 70);
  assert.equal(two.breakMinutes, 30);
  assert.equal(two.rhythm.id, 'progressive');
  assert.deepEqual(two.segments.map(s => s.minutes), [10, 5, 15, 5, 20, 5, 25, 15]);

  const three = Q.makeSession({ preset: 'slow', minutes: 180 });
  assert.equal(three.duration, 175);
  assert.equal(three.freeMinutes, 5);
  assert.equal(three.focusMinutes, 135);
  assert.equal(three.breakMinutes, 40);
  assert.deepEqual(workParts(three).map(s => s.minutes), [10, 15, 20, 25, 30, 35]);
  assert.equal(three.segments.at(-1).type, 'break');
});

for (const every of [3, 4, 5]) {
  test(`progressive long breaks occur every ${every} completed work periods`, () => {
    const session = Q.makeSession({ preset: 'slow', minutes: 180,
      slow: { work: 3, step: 1, max: 8, rest: 2, long: 7, every } });
    const rounds = session.segments.length / 2;
    assert.ok(rounds >= every * 2, 'exercise more than one long-break boundary');
    let offset = 0;
    for (let i = 0; i < rounds; i++) {
      const work = session.segments[i * 2], rest = session.segments[i * 2 + 1];
      assert.equal(work.minutes, Math.min(8, 3 + i));
      assert.equal(work.offset, offset);
      assert.equal(work.type, 'writing');
      offset += work.minutes;
      assert.equal(rest.minutes, (i + 1) % every === 0 ? 7 : 2);
      assert.equal(rest.offset, offset);
      assert.equal(rest.type, 'break');
      assert.equal(rest.title.startsWith('Long break'), (i + 1) % every === 0);
      offset += rest.minutes;
    }
    assert.equal(offset, session.duration);
    assert.equal(session.duration + session.freeMinutes, session.requestedMinutes);
    const nextWork = Math.min(8, 3 + rounds), nextRest = (rounds + 1) % every === 0 ? 7 : 2;
    assert.ok(session.duration + nextWork + nextRest > session.requestedMinutes, 'no complete cycle is unnecessarily omitted');
  });
}

test('progressive work increases to its cap and never adds a shorter final focus period', () => {
  const session = Q.makeSession({ preset: 'slow', minutes: 120,
    slow: { start: 5, step: 10, max: 23, rest: 2, long: 8, every: 3 } });
  const work = workParts(session).map(s => s.minutes);
  assert.deepEqual(work, [5, 15, 23, 23, 23]);
  assert.equal(session.duration, 105);
  assert.equal(session.freeMinutes, 15);
  assert.equal(session.rhythm.work, 5, 'start is accepted as an initial-work alias');
  assert.equal(session.segments.at(-1).minutes, 2);
});

test('planner totals agree with actual interval generation for every supported quick rhythm', () => {
  for (const preset of ['balanced', 'pomodoro', 'slow']) {
    for (const minutes of [120, 180]) {
      const session = Q.makeSession({ preset, minutes });
      const activity = asActivity(session);
      const totals = P.workAccounting([activity]);
      assert.equal(P.focusMinutes(activity), session.focusMinutes, `${preset}/${minutes}`);
      assert.equal(focusTotal(D.segments(activity)), session.focusMinutes);
      assert.equal(totals.workMinutes, session.duration);
      assert.equal(totals.focusMinutes, session.focusMinutes);
      assert.equal(totals.breakMinutes, session.breakMinutes);
      assert.equal(totals.standaloneBreakMinutes, 0, 'group breaks must not be added a second time');
    }
  }
});

test('arbitrary edited progressive durations retain the same truthful focus calculation', () => {
  const activity = asActivity(Q.makeSession({ preset: 'slow', minutes: 120 }), { duration: 75 });
  const segments = D.segments(activity);
  assert.deepEqual(segments.map(s => s.minutes), [10, 5, 15, 5, 20, 5, 15]);
  assert.equal(P.focusMinutes(activity), 60);
  assert.equal(P.focusMinutes(activity), focusTotal(segments));
  assert.equal(segments.reduce((n, s) => n + s.minutes, 0), 75);
});

test('export/reload retains progressive settings, quick origin and the exact generated schedule', () => {
  const session = Q.makeSession({ preset: 'slow', minutes: 180,
    slow: { work: 8, step: 4, max: 32, rest: 3, long: 12, every: 5 } });
  const activity = D.activity(asActivity(session));
  const original = { version: 1, days: { '2026-12-07': [activity] } };
  const restored = D.normalizePlanner(JSON.parse(JSON.stringify(original)));

  assert.deepEqual(restored, original);
  assert.equal(restored.days['2026-12-07'][0].plannerSource, 'quick');
  assert.deepEqual(D.segments(restored.days['2026-12-07'][0]), session.segments);
  const { name, ...rhythm } = activity.rhythm;
  assert.deepEqual(P.normalRhythm(rhythm), rhythm);
  assert.deepEqual(P.normalProfile({ rhythm }).rhythm, rhythm);
  assert.deepEqual(P.rhythmTimes(rhythm), [8, 3]);
  assert.equal(D.activity({ ...activity, plannerSource: 'untrusted-source' }).plannerSource, '');
});

test('repeat settings are opt-in to having applied a plan and survive UI preference normalization', () => {
  assert.deepEqual(Q.normalizeSettings(), defaults);
  assert.deepEqual(D.preferences().quickPlan, defaults);
  const settings = { preset: 'slow', minutes: 180, used: true,
    slow: { work: 12, step: 6, max: 48, rest: 4, long: 16, every: 3 } };
  const preferences = D.preferences({ mode: 'full', quickPlan: settings });
  assert.deepEqual(preferences.quickPlan, settings);
  assert.deepEqual(D.preferences(JSON.parse(JSON.stringify(preferences))).quickPlan, settings);
  assert.equal(Q.normalizeSettings({ ...settings, used: 'true' }).used, false);
  assert.equal(Q.normalizeSettings({ ...settings, used: 1 }).used, false);
});

test('invalid quick settings cannot bypass numeric bounds or introduce unknown fields', () => {
  for (const raw of [null, [], false, '', {
    preset: 'unrecognized', minutes: '180', used: 'yes', privateNotes: 'do not retain',
    slow: { work: 0, step: NaN, max: Infinity, rest: -1, long: 1000, every: 2, label: 'do not retain' }
  }]) assert.deepEqual(Q.normalizeSettings(raw), defaults);

  const extreme = Q.normalizeSettings({ preset: 'slow', minutes: 180,
    slow: { work: 60, step: 30, max: 1, rest: 30, long: 15, every: 5 } });
  assert.deepEqual(extreme.slow, { work: 60, step: 30, max: 60, rest: 30, long: 31, every: 5 });
  const { id, name, ...coreSettings } = D.rhythm({ id: 'progressive', ...extreme.slow });
  const { id: plannerId, ...plannerSettings } = P.normalRhythm({ id: 'progressive', ...extreme.slow });
  assert.deepEqual(coreSettings, extreme.slow);
  assert.deepEqual(plannerSettings, extreme.slow);
  assert.equal(Q.makeSession(extreme).duration, 180);
  assert.deepEqual(Q.normalizeSettings(Q.normalizeSettings(extreme)), extreme);
});

test('normalization and session planning do not mutate caller settings or share mutable defaults', () => {
  const raw = structuredClone(defaults);
  const original = structuredClone(raw);
  Q.makeSession(raw);
  assert.deepEqual(raw, original);
  const first = Q.normalizeSettings(), second = Q.normalizeSettings();
  first.slow.work = 50;
  assert.equal(second.slow.work, 10);
  assert.equal(D.RHYTHMS.progressive.work, 10);
});

test('placement uses exact minutes and an exact gap without moving existing slots', () => {
  const slots = [{ id: 'later', start: 737, end: 800 }, { id: 'first', start: 540, end: 617 }];
  const before = structuredClone(slots);
  const placement = Q.nextPlacement({ start: 600, duration: 120, slots, dayEnd: 800 });
  assert.deepEqual(placement, { start: 617, end: 737, reason: null,
    availableMinutes: 120, largestGapMinutes: 120 });
  assert.deepEqual(slots, before);
});

test('placement merges overlapping occupied slots and skips insufficient gaps', () => {
  const slots = [{ start: 620, end: 700 }, { start: 540, end: 630 },
    { start: 680, end: 740 }, { start: 800, end: 850 }];
  const placement = Q.nextPlacement({ start: 540, duration: 90, slots, dayEnd: 1000 });
  assert.deepEqual(placement, { start: 850, end: 940, reason: null,
    availableMinutes: 210, largestGapMinutes: 150 });
  for (const slot of slots) assert.equal(placement.start < slot.end && placement.end > slot.start, false);
});

test('fragmented free time cannot be misrepresented as a contiguous session', () => {
  const placement = Q.nextPlacement({ start: 540, duration: 120, dayEnd: 840,
    slots: [{ start: 600, end: 630 }, { start: 690, end: 720 }, { start: 780, end: 810 }] });
  assert.deepEqual(placement, { start: null, end: null, reason: 'no-contiguous-space',
    availableMinutes: 210, largestGapMinutes: 60 });
});

test('a session may end exactly at midnight but cannot spill into the next day', () => {
  assert.deepEqual(Q.nextPlacement({ start: 1320, duration: 120, slots: [] }),
    { start: 1320, end: 1440, reason: null, availableMinutes: 120, largestGapMinutes: 120 });
  assert.deepEqual(Q.nextPlacement({ start: 1321, duration: 120, slots: [] }),
    { start: null, end: null, reason: 'no-contiguous-space', availableMinutes: 119, largestGapMinutes: 119 });
  assert.equal(Q.nextPlacement({ start: 1440, duration: 120, slots: [] }).reason, 'no-contiguous-space');
});

test('placement respects custom day ends and clips occupancy crossing the planning boundary', () => {
  const placement = Q.nextPlacement({ start: 540, duration: 60, dayEnd: 720,
    slots: [{ start: 500, duration: 100 }, { start: 680, end: 800 }] });
  assert.deepEqual(placement, { start: 600, end: 660, reason: null,
    availableMinutes: 80, largestGapMinutes: 80 });
  assert.equal(Q.nextPlacement({ start: 800, duration: 60, dayEnd: 720 }).reason, 'no-contiguous-space');
});

test('invalid placement inputs fail closed instead of ignoring an occupied interval', () => {
  const valid = { start: 540, duration: 120, slots: [] };
  const inputs = [undefined, null, {}, { ...valid, start: NaN }, { ...valid, start: '540' },
    { ...valid, duration: 0 }, { ...valid, duration: Infinity }, { ...valid, dayEnd: 1441 },
    { ...valid, slots: null }, { ...valid, slots: [null] },
    { ...valid, slots: [{ start: 550, end: 550 }] },
    { ...valid, slots: [{ start: 550, end: NaN, duration: 30 }] }];
  for (const input of inputs) {
    assert.deepEqual(Q.nextPlacement(input), { start: null, end: null,
      reason: 'invalid-input', availableMinutes: 0, largestGapMinutes: 0 });
  }
});
