'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../static/metron-core.js');
const P = require('../static/planner-engine.js');
const Q = require('../static/quick-plan-core.js');

const defaults = { preset: 'balanced', minutes: 120,
  slow: { introBreak: 2, work: 10, step: 5, max: 40, rest: 5, long: 15, every: 4 }, used: false };
const asActivity = (session, overrides = {}) => ({ id: 'quick-group',
  title: session.title, category: 'work', start: 540, duration: session.duration,
  rhythm: session.rhythm, workType: 'writing', plannerSource: 'quick', ...overrides });
const workParts = session => session.segments.filter(s => s.type !== 'break');
const focusTotal = parts => parts.filter(s => s.type !== 'break').reduce((n, s) => n + s.minutes, 0);

const replanBlock = (id, overrides = {}) => ({id, type:'writing', minutes:50, remainingMs:3000000, trackedMs:0, done:false, ...overrides});
const replanActivity = (id, overrides = {}) => ({id, title:'Earlier plan', category:'work', start:540, duration:480, rhythm:{id:'balanced'}, ...overrides});
const replanSlots = blocks => blocks.map((b,i)=>({id:b.id,start:540+i*60,end:540+i*60+b.minutes}));

test('Start now releases an old work plan while preserving completed and one-second interrupted history', () => {
  const blocks=[
    replanBlock('finished',{done:true,trackedMs:2099000,remainingMs:0,activityId:'old'}),
    replanBlock('one-second',{trackedMs:1000,remainingMs:2999000,activityId:'old',lockedSlot:{start:600,end:650}}),
    replanBlock('rest',{type:'break',minutes:10,remainingMs:600000,activityId:'old'}),
    replanBlock('later',{activityId:'old'}),
    replanBlock('gym',{type:'exercise',minutes:60,remainingMs:3600000,activityId:'personal'})
  ];
  const activities=[replanActivity('old'),replanActivity('personal',{category:'exercise',start:1080,duration:60})];
  const slots=[{id:'finished',start:600,end:680},{id:'one-second',start:600,end:650},{id:'rest',start:650,end:660},{id:'later',start:660,end:710},{id:'gym',start:1080,end:1140}];
  const before=structuredClone({blocks,activities,slots});
  const result=Q.replanImpact({blocks,activities,slots,start:637,duration:100});
  assert.deepEqual(result.removeIds,['rest','later']);
  assert.deepEqual(result.archiveIds,['one-second']);
  assert.deepEqual(result.keepIds,['finished','gym']);
  assert.deepEqual(result.occupiedSlots,[{id:'gym',start:1080,end:1140}]);
  assert.equal(result.conflict,null,'an already completed planned reservation is not a current commitment');
  assert.equal(result.archivedTrackedMs,1000);
  assert.equal(result.archivedFocusMs,1000);
  assert.equal(result.archivedRemainingMs,2999000);
  assert.equal(result.removeMinutes,60);
  assert.deepEqual({blocks,activities,slots},before,'projection does not finish, retime, remove or mutate any record');
});

test('Start now preserves fixed work and personal commitments and reports an exact conflict', () => {
  const blocks=[replanBlock('fixed',{activityId:'pinned'}),replanBlock('call',{type:'admin'}),replanBlock('meal',{type:'cooking'}),replanBlock('new-work')];
  const activities=[replanActivity('pinned',{start:650,duration:50,fixed:true})];
  const slots=[{id:'fixed',start:650,end:700},{id:'call',start:637,end:642},{id:'meal',start:700,end:750},{id:'new-work',start:750,end:800}];
  const result=Q.replanImpact({blocks,activities,slots,start:637,duration:120});
  assert.deepEqual(result.keepIds,['fixed','call','meal']);
  assert.deepEqual(result.removeIds,['new-work']);
  assert.deepEqual(result.archiveIds,[]);
  assert.deepEqual(result.conflict,{id:'call',start:637,end:642});
  assert.equal(Object.hasOwn(result,'start'),false,'the immediate plan is never silently moved to later free time');
});

test('ratings retain their target records rather than deleting unworked reviewed blocks', () => {
  const blocks=[replanBlock('rated-interval'),replanBlock('rated-parent-child',{activityId:'rated-parent'}),replanBlock('untouched')];
  const result=Q.replanImpact({blocks,activities:[replanActivity('rated-parent')],slots:replanSlots(blocks),start:637,duration:120,feedbackTargetIds:['rated-interval','rated-parent']});
  assert.deepEqual(result.archiveIds,['rated-interval','rated-parent-child']);
  assert.deepEqual(result.removeIds,['untouched']);
  assert.equal(result.archivedTrackedMs,0,'preserving a rating never invents worked time');
  assert.equal(result.archivedRemainingMs,6000000);
});

test('live or observed starts are retained while a mere calendar lock does not reserve unused work', () => {
  const blocks=[
    replanBlock('live'),
    replanBlock('observed',{actualStartedAt:1796630400000}),
    replanBlock('run',{feedbackRun:{startedAt:1796630400000,trackedAtStart:0}}),
    replanBlock('anchor-only',{lockedSlot:{start:720,end:770}}),
    replanBlock('used-rest',{type:'relax',trackedMs:5000,remainingMs:2995000})
  ];
  const result=Q.replanImpact({blocks,slots:replanSlots(blocks),start:637,duration:120,runningBlockId:'live'});
  assert.deepEqual(result.archiveIds,['live','observed','run','used-rest']);
  assert.deepEqual(result.removeIds,['anchor-only']);
  assert.equal(result.archivedTrackedMs,5000);
  assert.equal(result.archivedFocusMs,0,'logged rest is not labelled focused work');
});

test('replanning checks exact protected interval boundaries without requiring later work to move', () => {
  const blocks=[replanBlock('appointment',{type:'life'})];
  const slots=[{id:'appointment',start:720,end:750}];
  assert.equal(Q.replanImpact({blocks,slots,start:600,duration:120}).conflict,null);
  assert.equal(Q.replanImpact({blocks,slots,start:750,duration:120}).conflict,null);
  assert.equal(Q.replanImpact({blocks,slots,start:601,duration:120}).conflict.id,'appointment');
});

test('invalid replan inputs fail closed instead of releasing an unchecked commitment', () => {
  const blocks=[replanBlock('protected',{type:'life'})],slots=[{id:'protected',start:637,end:680}],base={blocks,slots,start:637,duration:120};
  for(const change of [
    {start:1430,duration:120},
    {slots:[]},
    {slots:[...slots,...slots]},
    {slots:[{id:'unknown',start:637,end:680}]},
    {slots:[{id:'protected',start:637,end:636}]},
    {slots:[{id:'protected',start:637,end:637}]},
    {runningBlockId:'unknown'},
    {feedbackTargetIds:['invalid target']},
    {blocks:[...blocks,...blocks]},
    {blocks:[{...blocks[0],trackedMs:NaN}]},
    {activities:[{id:'malformed',fixed:true}]}
  ]) assert.throws(()=>Q.replanImpact({...base,...change}));
});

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

test('Start slow opens with one goal, two breaks and a warm-up, then fits whole regular rounds', () => {
  for (const introBreak of [2,3,4,5]) {
    const two = Q.makeSession({ preset: 'slow', minutes: 120, slow:{ introBreak } });
    assert.equal(two.duration, 112 + introBreak);
    assert.equal(two.freeMinutes, 8 - introBreak);
    assert.equal(two.focusMinutes, 77);
    assert.equal(two.breakMinutes, 35 + introBreak);
    assert.equal(two.rhythm.id, 'progressive');
    assert.deepEqual(two.segments.map(s => s.minutes), [2, introBreak, 5, 5, 10, 5, 15, 5, 20, 5, 25, 15]);
    assert.deepEqual(two.segments.slice(0,4).map(s => [s.title,s.type,s.offset]), [
      ['Write today’s goal','planning',0], ['Break','break',2],
      ['Warm-up','writing',2+introBreak], ['Break','break',7+introBreak]
    ]);
    assert.equal(two.segments[4].title, 'Start slow · focus 1');
    assert.equal(two.segments.at(-1).title, 'Long break · Start slow');
    const three = Q.makeSession({ preset: 'slow', minutes: 180, slow:{ introBreak } });
    assert.equal(three.duration, 147 + introBreak);
    assert.equal(three.freeMinutes, 33 - introBreak);
    assert.equal(three.focusMinutes, 107);
    assert.equal(three.breakMinutes, 40 + introBreak);
    assert.deepEqual(workParts(three).map(s => s.minutes), [2, 5, 10, 15, 20, 25, 30]);
    assert.equal(three.segments.at(-1).type, 'break');
    for (const session of [two,three]) {
      assert.deepEqual(session.segments, D.segments(asActivity(session)));
      assert.equal(P.focusMinutes(asActivity(session)), session.focusMinutes);
    }
  }
});

test('older progressive activities retain the exact original calendar, new plans use the gentle start', () => {
  const old = { id:'progressive', work:10, step:5, max:40, rest:5, long:15, every:4 };
  const group = asActivity({ title:'Previously saved', rhythm:old, duration:100 });
  const calendar = D.normalizePlanner({days:{ '2026-12-07':[group] }});
  const restored = calendar.days['2026-12-07'][0];
  assert.deepEqual(D.segments(restored).map(s => s.minutes), [10,5,15,5,20,5,25,15]);
  assert.equal(P.focusMinutes(restored), 70);
  assert.equal(restored.rhythm.introBreak, undefined);
  for (const introBreak of [undefined, null, 0, 1, 2.5, 6, '4', Infinity, {}, 'invalid']) {
    const slow = { ...old, introBreak };
    assert.deepEqual(Q.makeSession({preset:'slow', slow}).segments.slice(0,4).map(s=>s.minutes), [2,2,5,5]);
    assert.equal(D.rhythm(slow).introBreak, undefined);
  }
});

test('shortened activities stop at the exact minute throughout the opening steps', () => {
  const session = Q.makeSession({preset:'slow', slow:{introBreak:5}});
  for (let duration=1; duration<=session.duration; duration++) {
    const a=asActivity(session,{duration}), parts=D.segments(a);
    const expected=session.segments.filter(s=>s.offset<duration).map(s=>({...s,minutes:Math.min(duration-s.offset,s.minutes)}));
    assert.deepEqual(parts,expected);
    assert.equal(P.focusMinutes(a),focusTotal(expected));
  }
});

for (const every of [3, 4, 5]) {
  test(`progressive long breaks occur every ${every} completed work periods`, () => {
    const session = Q.makeSession({ preset: 'slow', minutes: 180,
      slow: { work: 3, step: 1, max: 8, rest: 2, long: 7, every } });
    const regular = session.segments.slice(4), rounds = regular.length / 2;
    assert.ok(rounds >= every * 2, 'exercise more than one long-break boundary');
    let offset = 14;
    for (let i = 0; i < rounds; i++) {
      const work = regular[i * 2], rest = regular[i * 2 + 1];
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
  assert.deepEqual(work, [2, 5, 5, 15, 23, 23, 23]);
  assert.equal(session.duration, 119);
  assert.equal(session.freeMinutes, 1);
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
  assert.deepEqual(segments.map(s => s.minutes), [2, 2, 5, 5, 10, 5, 15, 5, 20, 5, 1]);
  assert.equal(P.focusMinutes(activity), 53);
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
    slow: { introBreak: 4, work: 12, step: 6, max: 48, rest: 4, long: 16, every: 3 } };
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
  assert.deepEqual(extreme.slow, { introBreak: 2, work: 60, step: 30, max: 60, rest: 30, long: 31, every: 5 });
  const { id, name, ...coreSettings } = D.rhythm({ id: 'progressive', ...extreme.slow });
  const { id: plannerId, ...plannerSettings } = P.normalRhythm({ id: 'progressive', ...extreme.slow });
  assert.deepEqual(coreSettings, extreme.slow);
  assert.deepEqual(plannerSettings, extreme.slow);
  assert.equal(Q.makeSession(extreme).duration, 104);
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
