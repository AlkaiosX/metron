'use strict';
/* Day goal checklists and focus attribution through the real local app scripts.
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

async function until(check, message) {
  const deadline = Date.now() + 1500;
  while (!check()) {
    if (Date.now() >= deadline) assert.fail(message);
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}



const DAY = '2026-12-09';
const TOMORROW = '2026-12-10';
const MINUTE = 60000;
const GOALS = [
  { id: 'figure', text: 'Finish the figure', done: false },
  { id: 'methods', text: 'Revise the methods', done: false },
  { id: 'read', text: 'Read the paper', done: true }
];
const rating = '[data-completion-rating="0"]';
const goalSelector = id => `[data-completion-goal="${id}"]`;
const ledger = (f, day = DAY) => f.state().days[day]?.goalSessions || [];
const choices = (f, day = DAY) => plain(f.eval(`goalChoices(${JSON.stringify(day)})`));
const goalInfo = f => plain(f.eval('goalFeedbackInfo(pendingBlockFeedback())'));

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
    d.priorities = s.goals || ${JSON.stringify(GOALS)};
    d.goalSessions = [];
    state.timer = null; state.entryTimer = null; state.focusReturn = null;
    state.breakFlow = {active:null,ready:null,history:[]};
    state.assistant = MetronPlannerEngine.normalize({consent:{enabled:s.learning===true,updatedAt:Date.now()}});
    state.planner.days[currentDate] = [];
    save(); renderDaily(); window.MetronUX.refresh(); window.MetronGoals.selectDate(currentDate);
    delete window.__goalSeed;
  })()`);
}
async function shown(f) {
  await until(() => f.q('#completionFeedbackDialog')?.open, 'completed focus opens its required feedback');
  return f.pending();
}
async function finish(f, minutes = 25) {
  f.click('#minimalToggle');
  f.advance(minutes * MINUTE);
  return shown(f);
}
async function answer(f) {
  f.click(rating);
  await until(() => !f.pending() && !f.q('#completionFeedbackDialog').open, 'rating and goals save together');
}
async function restore(t, f) {
  return fixture(t, {record:f.w.localStorage.getItem('metron.local.record'),now:f.clock.now});
}
function change(f, selector, value) {
  const node = f.q(selector); assert.ok(node, selector);
  node.value = value; node.dispatchEvent(new f.w.Event('change', {bubbles:true}));
}
function storageEvent(f, record) {
  const oldValue=f.w.localStorage.getItem('metron.local.record');
  f.w.localStorage.setItem('metron.local.record',record);
  f.w.dispatchEvent(new f.w.StorageEvent('storage',{key:'metron.local.record',oldValue,newValue:record,storageArea:f.w.localStorage,url:BASE}));
}

test('today and tomorrow are independent checklists, and planning tomorrow does not pause today’s timer', async t => {
  const f=await fixture(t);seed(f,{goals:[]});
  f.click('#minimalToggle');f.advance(MINUTE);
  const timer=f.state().timer;
  f.click('#libraryShortcut');f.click('#goalTomorrow');
  assert.equal(f.w.MetronGoals.selectedDate,TOMORROW);
  assert.equal(f.eval('currentDate'),DAY);
  assert.deepEqual(f.state().timer,timer);
  f.input('#priorityInput','Write the discussion');f.submit('#priorityForm');
  await until(()=>f.state().days[TOMORROW]?.priorities.length===1,'tomorrow goal is saved to tomorrow');
  assert.equal(f.state().days[DAY].priorities.length,0);
  const goal=f.state().days[TOMORROW].priorities[0];
  assert.equal(goal.text,'Write the discussion');assert.equal(goal.done,false);
  f.click(`[data-priority-check="${goal.id}"]`);
  assert.equal(f.state().days[TOMORROW].priorities[0].done,true);
  assert.equal(f.eval('currentDate'),DAY);assert.deepEqual(f.state().timer,timer);
  f.click('#goalToday');
  assert.equal(f.w.MetronGoals.selectedDate,DAY);
  assert.equal(f.q('#priorityList').textContent.includes('Write the discussion'),false);
  f.input('#priorityInput','Finish today’s figure');f.submit('#priorityForm');
  await until(()=>f.state().days[DAY].priorities.length===1,'today goal is separate');
  f.eval('pauseTimer(true)');
  const reloaded=await restore(t,f);
  assert.equal(reloaded.state().days[DAY].priorities[0].text,'Finish today’s figure');
  assert.equal(reloaded.state().days[TOMORROW].priorities[0].done,true);
});

test('twenty-five recorded minutes split exactly into twelve minutes thirty seconds for two goals with learning off', async t => {
  const f=await fixture(t);seed(f);
  await finish(f);
  assert.equal(goalInfo(f).totalMs,25*MINUTE);
  assert.equal(f.state().assistant.consent.enabled,false);
  assert.equal(f.block('focus').completionFeedback.timing,undefined);
  const totals=f.totals();
  f.click(goalSelector('figure'));f.click(goalSelector('methods'));
  assert.match(f.q('#completionFeedbackGoalSummary').textContent,/12\s*m(?:in(?:utes)?)?\s*30\s*s/i);
  assert.equal(f.w.MetronCompletionFeedback.hasDraft(),true);
  await answer(f);
  const rows=ledger(f);assert.equal(rows.length,1);
  assert.equal(rows[0].totalMs,25*MINUTE);
  assert.deepEqual(rows[0].goals.map(g=>[g.id,g.ms]),[['figure',750000],['methods',750000]]);
  assert.deepEqual(choices(f).map(g=>g.trackedMs),[750000,750000,0]);
  assert.deepEqual(f.state().days[DAY].priorities,GOALS,'working on goals does not check them off');
  assert.deepEqual(f.feedback(),[]);assert.deepEqual(f.totals(),totals);
  const reloaded=await restore(t,f);
  assert.deepEqual(ledger(reloaded),rows);
  assert.deepEqual(choices(reloaded),choices(f));assert.equal(reloaded.pending(),null);
});

test('equal attribution retains subsecond precision rather than rounding each goal to whole minutes', async t => {
  const f=await fixture(t);seed(f);
  f.click('#minimalToggle');f.advance(1001);f.click('#minimalFinish');await shown(f);
  for(const g of GOALS)f.click(goalSelector(g.id));
  await answer(f);
  const row=ledger(f)[0];assert.equal(row.totalMs,1001);assert.equal(row.goals.length,3);
  for(const g of row.goals)assert.ok(Math.abs(g.ms-1001/3)<1e-8,'each goal gets precisely one third');
  assert.ok(Math.abs(row.goals.reduce((sum,g)=>sum+g.ms,0)-1001)<1e-8);
  assert.equal(f.totals().todayMs,1001);
});

test('pauses and time away after the bell do not become goal focus time', async t => {
  const f=await fixture(t);seed(f,{blocks:[
    {id:'focus',title:'Paused work',type:'writing',minutes:5,startMinute:720},
    {id:'rest',title:'Planned rest',type:'break',minutes:5,startMinute:725}
  ]});
  f.click('#minimalToggle');f.advance(2*MINUTE);f.click('#minimalToggle');
  f.advance(7*MINUTE);f.click('#minimalToggle');f.advance(3*MINUTE);await shown(f);
  assert.equal(goalInfo(f).totalMs,5*MINUTE);
  f.advance(10*MINUTE);f.click(goalSelector('figure'));
  await until(()=>f.q('#focusReturnDialog').open,'the first return gesture is consumed by missed-break prompt');
  assert.equal(f.q(goalSelector('figure')).checked,false,'the intercepted first click must not silently select a goal');
  f.click('#focusReturnCredit');await shown(f);
  f.click(goalSelector('figure'));await answer(f);
  assert.equal(ledger(f)[0].totalMs,5*MINUTE);assert.equal(ledger(f)[0].goals[0].ms,5*MINUTE);
  assert.equal(f.eval(`actualBreakTimeMs(state.days[${JSON.stringify(DAY)}],${JSON.stringify(DAY)})`),10*MINUTE);
  assert.equal(f.totals().todayMs,5*MINUTE);
});

test('manually completed work without recorded time cannot invent goal minutes', async t => {
  const f=await fixture(t);seed(f);
  f.click('#minimalFinish');await shown(f);
  assert.equal(goalInfo(f).totalMs,0);
  assert.ok(f.q(goalSelector('figure')).disabled);
  f.click(goalSelector('figure'));await answer(f);
  assert.equal(ledger(f)[0].totalMs,0);assert.deepEqual(ledger(f)[0].goals,[]);
  assert.ok(choices(f).every(g=>g.trackedMs===0));assert.equal(f.totals().todayMs,0);
});

test('goal selection is optional, including when a day has no goals', async t => {
  for(const withGoals of [true,false])await t.test(withGoals?'unselected goals':'empty list',async t=>{
    const f=await fixture(t);seed(f,{goals:withGoals?GOALS:[]});
    await finish(f);await answer(f);
    assert.equal(ledger(f).length,1);assert.equal(ledger(f)[0].totalMs,25*MINUTE);
    assert.deepEqual(ledger(f)[0].goals,[]);assert.equal(f.totals().todayMs,25*MINUTE);
  });
});

test('feedback uses its block’s own date even when the Plan shows tomorrow', async t => {
  const f=await fixture(t);seed(f);
  f.eval(`getDay(${JSON.stringify(TOMORROW)}).priorities=[{id:'tomorrow-only',text:'Tomorrow only',done:false}];save()`);
  f.click('#libraryShortcut');f.click('#goalTomorrow');
  f.eval('setView("daily")');await finish(f);
  assert.equal(f.w.MetronGoals.selectedDate,TOMORROW);
  assert.ok(f.q(goalSelector('figure')));
  assert.equal(f.q(goalSelector('tomorrow-only')),null);
  f.click(goalSelector('methods'));await answer(f);
  assert.equal(ledger(f,DAY)[0].goals[0].id,'methods');assert.deepEqual(ledger(f,TOMORROW),[]);
});

test('a block finishing across midnight credits its original day instead of the next day’s goals', async t => {
  const previous='2026-12-08',now=new Date(previous+'T23:59:00').getTime();
  const f=await fixture(t,{now});seed(f,{blocks:[{id:'focus',title:'Late work',type:'writing',minutes:1,startMinute:1439}]});
  f.eval(`getDay(${JSON.stringify(DAY)}).priorities=[{id:'next-day',text:'New day goal',done:false}];save()`);
  await finish(f,1);f.eval('setDate(dateKey())');
  assert.equal(f.pending().date,previous);
  assert.ok(f.q(goalSelector('figure')));assert.equal(f.q(goalSelector('next-day')),null);
  f.click(goalSelector('figure'));await answer(f);
  assert.equal(ledger(f,previous)[0].goals[0].ms,MINUTE);assert.deepEqual(ledger(f,DAY),[]);
});

test('restart creates a fresh allocation without counting previously recorded focus again', async t => {
  const f=await fixture(t);seed(f,{blocks:[{id:'focus',title:'Repeat',type:'writing',minutes:1,startMinute:720}]});
  await finish(f,1);const firstToken=f.pending().token;
  f.click(goalSelector('figure'));await answer(f);
  f.click('#minimalReset');f.click('#confirmAccept');
  await until(()=>!f.block('focus').done,'restart reopens work');
  await finish(f,1);assert.notEqual(f.pending().token,firstToken);
  assert.equal(goalInfo(f).totalMs,MINUTE);
  f.click(goalSelector('figure'));await answer(f);
  assert.equal(f.block('focus').trackedMs,2*MINUTE);
  assert.equal(ledger(f).length,2);assert.ok(ledger(f).every(r=>r.totalMs===MINUTE));
  assert.equal(choices(f).find(g=>g.id==='figure').trackedMs,2*MINUTE);
  f.click(rating);await turn();assert.equal(ledger(f).length,2,'a repeated rating event cannot credit again');
});

test('deleting a goal or erasing optional learning preserves its recorded goal history', async t => {
  const f=await fixture(t);seed(f,{learning:true});await finish(f);
  f.click(goalSelector('figure'));await answer(f);
  const before=ledger(f);
  assert.equal(plain(f.eval(`removeGoal(${JSON.stringify(DAY)},'figure')`)).ok,true);
  assert.equal(choices(f).some(g=>g.id==='figure'),false);assert.deepEqual(ledger(f),before);
  f.w.MetronAI.open('privacy');f.click('#aiEraseLearning');f.click('#confirmAccept');
  await until(()=>!f.state().assistant.consent.enabled,'learning data erased');
  assert.deepEqual(ledger(f),before,'goal records are separate from optional learning');
  assert.equal(f.block('focus').completionFeedback,undefined);
  const reloaded=await restore(t,f);
  assert.deepEqual(ledger(reloaded),before,'removed goals retain text snapshots after normalization/reload');
  assert.equal(ledger(reloaded)[0].goals[0].text,'Finish the figure');
});

test('saving goals and a rating is atomic, and recovery preserves the exact selection and note for retry', async t => {
  const f=await fixture(t);seed(f,{learning:true});
  f.click('#minimalToggle');f.advance(2*MINUTE);f.click('#minimalFinish');await shown(f);
  f.click(goalSelector('figure'));f.click(goalSelector('methods'));
  f.click('#completionFeedbackOther');f.input('#completionFeedbackNote','Worked on the figure and methods');
  const record=f.w.localStorage.getItem('metron.local.record');
  f.storage.fail=true;f.click(rating);
  assert.equal(f.block('focus').completionFeedback.rating,null);assert.deepEqual(ledger(f),[]);assert.deepEqual(f.feedback(),[]);
  assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
  assert.equal(f.q(goalSelector('figure')).checked,true);assert.equal(f.q(goalSelector('methods')).checked,true);
  assert.equal(f.q('#completionFeedbackNote').value,'Worked on the figure and methods');
  assert.equal(f.w.ThesisCloud.pending,true);assert.ok(f.q('#completionFeedbackError').textContent.trim());
  f.storage.fail=false;f.click('#completionFeedbackRecovery');f.click('#cloudRetry');f.click('#cloudClose');await shown(f);
  assert.deepEqual(ledger(f),[],'retry does not silently accept the failed answer');
  await answer(f);
  assert.equal(ledger(f).length,1);assert.deepEqual(ledger(f)[0].goals.map(g=>g.ms),[MINUTE,MINUTE]);
  assert.equal(f.feedback().length,1);assert.equal(f.block('focus').completionFeedback.note,'Worked on the figure and methods');
});

test('a saved answer from another tab applies once when the local goal picker has no draft', async t => {
  const f=await fixture(t);seed(f);await finish(f);
  const other=await restore(t,f);await shown(other);
  other.click(goalSelector('figure'));await answer(other);
  storageEvent(f,other.w.localStorage.getItem('metron.local.record'));
  await until(()=>!f.pending(),'the saved remote answer replaces the untouched prompt');
  assert.equal(ledger(f).length,1);assert.deepEqual(ledger(f),ledger(other));
  assert.equal(choices(f).find(g=>g.id==='figure').trackedMs,25*MINUTE);
  f.click(rating);await turn();assert.equal(ledger(f).length,1);
});

test('a blurred goal-selection draft blocks cross-tab replacement and cannot overwrite a remote allocation', async t => {
  const f=await fixture(t);seed(f);await finish(f);
  const other=await restore(t,f);await shown(other);
  other.click(goalSelector('figure'));await answer(other);
  f.click(goalSelector('methods'));f.q(goalSelector('methods')).blur();
  assert.equal(f.w.MetronCompletionFeedback.hasDraft(),true);
  const before=f.state();
  storageEvent(f,other.w.localStorage.getItem('metron.local.record'));await turn();
  assert.deepEqual(f.state(),before);assert.equal(f.q(goalSelector('methods')).checked,true);
  assert.equal(f.w.ThesisCloud.pending,true);
  f.click(rating);assert.deepEqual(f.state(),before);assert.deepEqual(ledger(f),[]);
  assert.deepEqual(ledger(other)[0].goals.map(g=>g.id),['figure']);
});

test('a missing or wrong-day goal is rejected and duplicate selections split time only once per goal', async t => {
  const f=await fixture(t);seed(f);await finish(f);
  f.eval(`getDay(${JSON.stringify(TOMORROW)}).priorities=[{id:'future',text:'Future only',done:false}]`);
  const before=f.state();
  assert.throws(()=>f.eval("buildGoalSession(pendingBlockFeedback(),['missing'])"));
  assert.throws(()=>f.eval("buildGoalSession(pendingBlockFeedback(),['future'])"));
  const built=plain(f.eval("buildGoalSession(pendingBlockFeedback(),['figure','figure','methods'])"));
  assert.deepEqual(built.goals.map(g=>[g.id,g.ms]),[['figure',750000],['methods',750000]]);
  assert.deepEqual(f.state(),before,'preparing a goal allocation must not mutate the workspace');
});

test('goals and their exact ledger survive repeated normalization without double credit', async t => {
  const f=await fixture(t);seed(f);await finish(f);
  f.click(goalSelector('figure'));f.click(goalSelector('read'));await answer(f);
  const before=f.state();
  f.w.__goalBackup=before;
  const once=plain(f.eval('normalizeState(window.__goalBackup)'));
  f.w.__goalBackup=once;
  const twice=plain(f.eval('normalizeState(window.__goalBackup)'));delete f.w.__goalBackup;
  assert.deepEqual(once.days[DAY].priorities,before.days[DAY].priorities);
  assert.deepEqual(once.days[DAY].goalSessions,before.days[DAY].goalSessions);
  assert.deepEqual(twice.days[DAY].goalSessions,once.days[DAY].goalSessions);
  assert.equal(twice.days[DAY].blocks[0].trackedMs,25*MINUTE);
  const loaded=await fixture(t,{record:JSON.stringify({data:twice,revision:1,updatedAt:f.clock.now}),now:f.clock.now});
  assert.equal(choices(loaded).reduce((sum,g)=>sum+g.trackedMs,0),25*MINUTE);
});



test('legacy paused work migrates only its current countdown, while legacy completed feedback invents no goal time', async t => {
  for(const kind of ['paused','completed'])await t.test(kind,async t=>{
    const f=await fixture(t);seed(f,{blocks:[{id:'focus',title:'Existing work',type:'writing',minutes:25,startMinute:720}]});
    if(kind==='completed'){
      f.click('#minimalFinish');await shown(f);
      f.eval('delete getDay().blocks[0].completionFeedback.goalDurationMs;delete getDay().blocks[0].goalRunStartMs;save()');
    }else{
      f.eval(`(() => {const b=getDay().blocks[0];b.trackedMs=12*60000;b.remainingMs=23*60000;delete b.goalRunStartMs;save();})()`);
    }
    const loaded=await restore(t,f);
    if(kind==='completed'){
      await shown(loaded);assert.equal(goalInfo(loaded).totalMs,0);
      assert.ok(loaded.q(goalSelector('figure')).disabled);await answer(loaded);
      assert.deepEqual(ledger(loaded)[0].goals,[]);
    }else{
      loaded.click('#minimalToggle');loaded.advance(23*MINUTE);await shown(loaded);
      assert.equal(loaded.block('focus').trackedMs,35*MINUTE);
      assert.equal(goalInfo(loaded).totalMs,25*MINUTE,'ten minutes from an older run stay outside this run');
      loaded.click(goalSelector('figure'));await answer(loaded);
      assert.equal(ledger(loaded)[0].goals[0].ms,25*MINUTE);
    }
  });
});

test('backup normalization deduplicates completion tokens and recomputes goal shares from the recorded total', async t => {
  const f=await fixture(t);seed(f);await finish(f);
  f.click(goalSelector('figure'));f.click(goalSelector('methods'));await answer(f);
  const backup=f.state(),record=backup.days[DAY].goalSessions[0];
  record.goals[0].ms=1e12;record.goals[1].ms=-12;
  backup.days[DAY].goalSessions.push(plain(record));
  backup.days[DAY].goalSessions.push({...plain(record),token:'bad token with spaces'});
  f.w.__goalBackup=backup;
  const normalized=plain(f.eval('normalizeState(window.__goalBackup)'));delete f.w.__goalBackup;
  assert.equal(normalized.days[DAY].goalSessions.length,1);
  assert.deepEqual(normalized.days[DAY].goalSessions[0].goals.map(g=>g.ms),[750000,750000]);
  assert.equal(normalized.days[DAY].goalSessions[0].totalMs,25*MINUTE);
});

test('goal checklist saving rolls back if local storage rejects the write', async t => {
  const f=await fixture(t);seed(f);
  const before=f.state(),record=f.w.localStorage.getItem('metron.local.record');
  f.storage.fail=true;
  const result=plain(f.eval(`saveGoal(${JSON.stringify(DAY)},{text:'Must not appear saved'})`));
  assert.equal(result.ok,false);assert.deepEqual(f.state().days[DAY].priorities,before.days[DAY].priorities);
  assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
  assert.equal(f.w.ThesisCloud.pending,true);
});


test('a recovered missed-break prompt preserves selected goals and a drafted note while suspending feedback', async t => {
  const f=await fixture(t);seed(f);await finish(f);
  const returnRecord=f.state().focusReturn;
  f.click(goalSelector('figure'));f.click(goalSelector('methods'));
  f.click('#completionFeedbackOther');f.input('#completionFeedbackNote','Keep this note while deciding about rest');
  // Recreate a valid recovered return record for this same completion. The
  // retained feedback view must survive the return flow taking precedence.
  f.advance(3*MINUTE);
  f.w.__recoveredReturn={...returnRecord,phase:'captured',returnedAt:f.clock.now};
  f.eval('state.focusReturn=window.__recoveredReturn;delete window.__recoveredReturn;save()');
  await until(()=>f.q('#focusReturnDialog').open,'recovered absence suspends the same feedback dialog');
  assert.equal(f.q('#completionFeedbackDialog').open,false);
  f.click('#focusReturnIgnore');await shown(f);
  assert.equal(f.q(goalSelector('figure')).checked,true);assert.equal(f.q(goalSelector('methods')).checked,true);
  assert.equal(f.q('#completionFeedbackNote').value,'Keep this note while deciding about rest');
  await answer(f);
  assert.deepEqual(ledger(f)[0].goals.map(g=>g.ms),[750000,750000]);
  assert.equal(f.block('focus').completionFeedback.note,'Keep this note while deciding about rest');
});


test('an inline goal draft survives another edit attempt and day changes, then saves or cancels explicitly', async t => {
  const f=await fixture(t);seed(f);
  f.click('#libraryShortcut');
  f.click('[data-edit-goal="figure"]');
  assert.equal(f.q('#goalEditText').value,'Finish the figure');
  f.input('#goalEditText','Finish the revised figure');
  f.click('[data-edit-goal="methods"]');
  assert.equal(f.q('#goalEditForm').closest('[data-goal-id]').dataset.goalId,'figure');
  assert.equal(f.q('#goalEditText').value,'Finish the revised figure');
  assert.match(f.q('#goalPlanError').textContent,/save or cancel/i);
  assert.equal(f.state().days[DAY].priorities[0].text,'Finish the figure','typing is not a saved edit');
  f.click('#goalTomorrow');
  assert.equal(f.q('#goalEditText'),null);assert.equal(f.w.MetronGoals.hasDraft(),true);
  f.click('#goalToday');
  assert.equal(f.q('#goalEditText').value,'Finish the revised figure');
  assert.equal(f.q('#goalEditForm').closest('[data-goal-id]').dataset.goalId,'figure');
  f.submit('#goalEditForm');
  assert.equal(f.state().days[DAY].priorities[0].text,'Finish the revised figure');
  assert.equal(f.q('#goalEditText'),null);assert.equal(f.w.MetronGoals.hasDraft(),false);
  f.click('[data-edit-goal="methods"]');f.input('#goalEditText','Discard this unsaved edit');
  f.click('#goalEditCancel');
  assert.equal(f.state().days[DAY].priorities[1].text,'Revise the methods');
  assert.equal(f.q('#goalEditText'),null);assert.equal(f.w.MetronGoals.hasDraft(),false);
  const reloaded=await restore(t,f);
  assert.deepEqual(reloaded.state().days[DAY].priorities.map(g=>g.text),['Finish the revised figure','Revise the methods','Read the paper']);
});

test('checking and removing a goal through Plan keeps its recorded time and removed-goal history', async t => {
  const f=await fixture(t);seed(f);await finish(f);
  f.click(goalSelector('figure'));await answer(f);
  const before=ledger(f),totals=f.totals();
  f.click('#libraryShortcut');
  f.click('[data-priority-check="figure"]');
  assert.equal(f.state().days[DAY].priorities[0].done,true);
  assert.deepEqual(ledger(f),before);assert.deepEqual(f.totals(),totals);
  f.click('[data-priority-check="figure"]');
  assert.equal(f.state().days[DAY].priorities[0].done,false);
  f.click('[data-remove-priority="figure"]');
  assert.equal(f.q('#confirmDialog').open,true);
  f.click('#confirmCancel');await turn();
  assert.ok(f.q('[data-priority-check="figure"]'),'cancel retains the original goal');
  f.click('[data-remove-priority="figure"]');f.click('#confirmAccept');
  await until(()=>!f.state().days[DAY].priorities.some(g=>g.id==='figure'),'confirmed deletion removes the checklist row');
  assert.equal(f.q('[data-priority-check="figure"]'),null);
  assert.equal(f.q('#goalRemovedHistory').hidden,false);
  assert.match(f.q('#goalRemovedList').textContent,/Finish the figure/);
  assert.match(f.q('#goalRemovedList').textContent,/25m/);
  assert.match(f.q('#goalPlanTime').textContent,/25m/);
  assert.deepEqual(ledger(f),before);assert.deepEqual(f.totals(),totals);
  const reloaded=await restore(t,f);
  assert.deepEqual(ledger(reloaded),before);
  assert.equal(reloaded.q('#goalRemovedHistory').hidden,false);
  assert.match(reloaded.q('#goalRemovedList').textContent,/Finish the figure/);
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
    pending: () => plain(w.eval('pendingBlockFeedback()') || null),
    feedback: () => plain(w.eval('state.assistant?.feedback || []')),
    block: (id, day = '2026-12-09') => plain(w.eval('state').days[day].blocks.find(b => b.id === id)),
    saved: () => JSON.parse(w.localStorage.getItem('metron.local.record')),
    summary: () => plain(w.eval('MetronFriendsCore.buildSummary(state)')),
    totals: () => plain(w.eval('MetronFriendsCore.displayTotals(MetronFriendsCore.buildSummary(state))')),
    advance(ms) { clock.now += ms; w.tick(); } };
}

