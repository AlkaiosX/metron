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
const quickDirection = id => `#minimalGoalQuick [data-direction-goal="${id}"]`;
const dialogDirection = id => `#minimalGoalChoices [data-direction-goal="${id}"]`;
const figurePlan = { id: 'figure', text: GOALS[0].text };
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
const goalOrder = (f, day = DAY) => f.state().days[day]?.priorities.map(goal=>goal.id) || [];
const visibleGoalOrder = f => [...f.q('#priorityList').querySelectorAll('[data-goal-id]')].map(row=>row.dataset.goalId);
const reorderHandle = id => `[data-reorder-goal="${id}"]`;
function goalKey(f, id, key) {
  const handle=f.q(reorderHandle(id));assert.ok(handle,reorderHandle(id));
  handle.focus();
  handle.dispatchEvent(new f.w.KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
}
function goalPointer(f, type, target, clientY, pointerType = 'mouse') {
  target.dispatchEvent(new f.w.PointerEvent(type,{bubbles:true,cancelable:true,
    pointerId:1,pointerType,isPrimary:true,button:0,buttons:type==='pointerup'||type==='pointercancel'?0:1,
    clientX:24,clientY}));
}
function beginGoalDrag(f, id, pointerType = 'mouse') {
  // jsdom has no layout. Give the real event handlers stable row rectangles;
  // each rectangle follows the row's current place in the preview DOM.
  const list=f.q('#priorityList');
  list.getBoundingClientRect=()=>f.w.DOMRect.fromRect({x:0,y:100,width:600,height:list.children.length*60});
  for(const row of list.children)row.getBoundingClientRect=()=>f.w.DOMRect.fromRect({
    x:0,y:100+[...list.children].indexOf(row)*60,width:600,height:50
  });
  const handle=f.q(reorderHandle(id));assert.ok(handle,reorderHandle(id));
  const rect=handle.closest('[data-goal-id]').getBoundingClientRect();
  goalPointer(f,'pointerdown',handle,rect.top+rect.height/2,pointerType);
}
function dropGoalAt(f, id, clientY, pointerType = 'mouse') {
  beginGoalDrag(f,id,pointerType);
  goalPointer(f,'pointermove',f.document,clientY,pointerType);
  goalPointer(f,'pointerup',f.document,clientY,pointerType);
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

test('one click sets a single direction for the selected block without altering the daily note or recording time', async t => {
  const f=await fixture(t);seed(f);
  f.eval("getDay().deliverable='Keep this daily note';getDay().deliverableDone=true;save();renderDaily()");
  const totals=f.totals();
  assert.equal(f.q(quickDirection('figure')).type,'button');
  f.click(quickDirection('figure'));
  assert.deepEqual(f.block('focus').intendedGoal,figurePlan);
  assert.equal(f.q('#minimalGoalDialog').open,false);
  assert.equal(f.q('#minimalGoalText').textContent,figurePlan.text);
  f.click('[data-mini-block="next"]');
  assert.ok(!f.block('next').intendedGoal);
  assert.notEqual(f.q('#minimalGoalText').textContent,figurePlan.text);
  f.click('#minimalGoal');
  assert.equal(f.q('#minimalGoalDialog').open,true);
  assert.deepEqual([...f.document.querySelectorAll('#minimalGoalChoices [data-direction-goal]')].map(b=>b.dataset.directionGoal),['figure','methods']);
  f.click(dialogDirection('methods'));
  assert.equal(f.q('#minimalGoalDialog').open,false);
  assert.deepEqual(f.block('next').intendedGoal,{id:'methods',text:GOALS[1].text});
  f.click('[data-mini-block="focus"]');
  assert.deepEqual(f.block('focus').intendedGoal,figurePlan);
  assert.equal(f.q('#minimalGoalText').textContent,figurePlan.text);
  assert.equal(f.state().days[DAY].deliverable,'Keep this daily note');
  assert.equal(f.state().days[DAY].deliverableDone,true);
  assert.deepEqual(f.state().days[DAY].priorities,GOALS);
  assert.equal(f.state().timer,null);assert.deepEqual(ledger(f),[]);assert.deepEqual(f.totals(),totals);
});

const recentQuick = '#minimalGoalQuick [data-recent-goal]';
const recentDialog = '#minimalGoalChoices [data-recent-goal]';
function withHistory(f, days) {
  f.eval(`for(const [date,goals] of Object.entries(${JSON.stringify(days)}))getDay(date).priorities=goals;
    save();window.MetronGoals.renderDirection()`);
}

test('recent goals use the two calendar dates before the block, exclude completed work and do not write while browsing', async t => {
  const f=await fixture(t);seed(f,{goals:[]});
  withHistory(f,{
    '2026-12-06':[{id:'old',text:'Too old',done:false}],
    '2026-12-07':[{id:'a',text:'Older task',done:false},{id:'b',text:'ΑΝΆΛΥΣΗ  ΔΕΔΟΜΈΝΩΝ',done:false}],
    '2026-12-08':[{id:'mail',text:'Emails',done:true},{id:'work',text:'Ανάλυση δεδομένων'.normalize('NFD'),done:false}],
    [TOMORROW]:[{id:'future',text:'Future task',done:false}]
  });
  f.click('#libraryShortcut');f.click('#goalTomorrow');f.eval('setView("daily")');
  const before=f.w.localStorage.getItem('metron.local.record');
  const titles=selector=>[...f.document.querySelectorAll(selector)].map(n=>n.querySelector('span').textContent.normalize());
  assert.deepEqual(titles(recentQuick),['Ανάλυση δεδομένων','Older task']);
  assert.deepEqual([...f.document.querySelectorAll(recentQuick+' small')].map(n=>n.textContent),['Yesterday','2 days ago']);
  f.click('#minimalGoal');
  assert.deepEqual(titles(recentDialog),titles(recentQuick));
  assert.equal(f.q('#minimalGoalForm').hidden,true);
  assert.equal(f.document.activeElement,f.q(recentDialog));
  f.click('#minimalGoalCancel');
  assert.equal(f.w.localStorage.getItem('metron.local.record'),before);
  assert.deepEqual(choices(f),[]);assert.ok(!f.block('focus').intendedGoal);
  f.click(recentQuick);
  assert.equal(f.state().days[DAY].priorities.length,1);
  assert.deepEqual(goalOrder(f,TOMORROW),['future']);
});

test('recent goal selection preserves settings and the next step, with a fresh ID and no inherited time', async t => {
  const f=await fixture(t);seed(f,{goals:[]});
  const yesterday='2026-12-08',text='Review <b>private</b> "draft"',pace={label:'deep',min:15,target:60};
  withHistory(f,{[yesterday]:[{id:'prior',text,done:false,pace}]});
  f.eval(`getDay('2026-12-08').goalSessions=[{token:'before',blockId:'earlier',completedAt:Date.now()-86400000,
    totalMs:1200000,goals:[{id:'prior',text:${JSON.stringify(text)},ms:1200000}],step:{id:'prior',text:'Revisit Figure 4'}}];save()`);
  const history=f.state().days[yesterday],summary=f.summary();
  assert.equal(f.q(recentQuick+' b'),null);
  assert.equal(f.q(recentQuick+' span').textContent,text);
  f.click(recentQuick+' span');
  const intended=f.block('focus').intendedGoal;
  assert.ok(intended.id);assert.notEqual(intended.id,'prior');
  assert.equal(intended.text,text);
  assert.deepEqual(choices(f),[{...intended,done:false,pace,trackedMs:0,origin:yesterday+':prior'}]);
  assert.match(f.q('#paceResume').textContent,/Revisit Figure 4/);
  assert.deepEqual(f.summary(),summary);assert.deepEqual(ledger(f),[]);
  assert.deepEqual(f.state().days[yesterday],history);
  const loaded=await restore(t,f);
  assert.deepEqual(loaded.block('focus').intendedGoal,intended);
  loaded.click('#minimalGoal');assert.equal(loaded.q(recentDialog),null);
  loaded.click('#minimalGoalClear');loaded.click(quickDirection(intended.id));
  assert.deepEqual(goalOrder(loaded),[intended.id]);
  await finish(loaded);
  assert.deepEqual(goalInfo(loaded).selectedIds,[intended.id]);
  assert.deepEqual(ledger(loaded),[]);
  await answer(loaded);
  assert.equal(choices(loaded)[0].trackedMs,25*MINUTE);
  assert.equal(choices(loaded,yesterday)[0].trackedMs,20*MINUTE);
  assert.equal(ledger(loaded).length,1);
  assert.doesNotMatch(JSON.stringify(loaded.summary()),/private|Revisit Figure/);
});

test('recent suggestions leave today’s order intact, collapse duplicates and expose overflow in the picker',async t=>{
  const f=await fixture(t);seed(f);
  withHistory(f,{
    '2026-12-08':[{id:'figure',text:'Finish   the FIGURE',done:false},{id:'x',text:'Outline',done:false,pace:{label:'shallow'}}],
    '2026-12-07':[{id:'x',text:'outline',done:false,pace:{label:'deep'}},{id:'y',text:'Run model',done:false}]
  });
  assert.deepEqual([...f.document.querySelectorAll('#minimalGoalQuick [data-direction-goal]')].map(n=>n.dataset.directionGoal),['figure','methods']);
  assert.equal(f.document.querySelectorAll(recentQuick).length,1);
  f.click('#minimalGoalAll');
  assert.deepEqual([...f.document.querySelectorAll(recentDialog+' span')].map(n=>n.textContent),['Outline','Run model']);
  f.click(recentDialog);
  assert.equal(choices(f).at(-1).pace.label,'shallow');
  f.click('[data-mini-block="next"]');f.click(recentQuick);
  assert.equal(f.block('next').intendedGoal.text,'Run model');
  assert.equal(choices(f).length,5);
  assert.equal(f.block('focus').intendedGoal.text,'Outline');
});

test('recent suggestions skip gaps and archived goals and refresh on changes of year and block date',async t=>{
  const f=await fixture(t,{now:new Date('2027-01-01T12:00:00').getTime()});seed(f,{goals:[]});
  withHistory(f,{'2026-12-30':GOALS,'2026-12-29':[{id:'old',text:'Before the window',done:false}]});
  assert.equal(f.q(recentQuick+' small').textContent,'2 days ago');
  assert.equal(f.document.querySelectorAll(recentQuick).length,2);
  assert.ok(!f.state().days['2026-12-31']);
  f.eval("removeGoal('2026-12-30','figure');window.MetronGoals.renderDirection()");
  assert.equal(f.q(recentQuick+' span').textContent,GOALS[1].text);
  f.eval("setDate('2026-12-31');window.MetronGoals.renderDirection()");
  assert.equal(f.q(recentQuick+' small').textContent,'30 Dec');
  assert.deepEqual([...f.document.querySelectorAll(recentQuick+' span')].map(n=>n.textContent),
    [GOALS[1].text,'Before the window'],'29 December enters the two-day window on 31 December');
});

test('recent goals respect the daily limit and reject stale suggestions after a source edit',async t=>{
  const f=await fixture(t);seed(f,{goals:[]});
  withHistory(f,{'2026-12-08':GOALS});
  f.click('#minimalGoal');
  f.eval("saveGoal('2026-12-08',{id:'figure',text:'Replacement'})");
  f.click(recentDialog);
  assert.ok(!f.block('focus').intendedGoal);assert.deepEqual(goalOrder(f),[]);
  assert.equal(f.q('#minimalGoalError').hidden,false);
  f.click('#minimalGoalCancel');
  seed(f,{goals:Array.from({length:50},(_,i)=>({id:'goal'+i,text:'Task '+i,done:false}))});
  assert.equal(f.q(recentQuick),null);
  f.click('#minimalGoalAll');assert.equal(f.q(recentDialog),null);
  assert.equal(f.document.querySelectorAll('#minimalGoalChoices [data-direction-goal]').length,50);
});

test('recent goals roll back together with the direction on a failed local save',async t=>{
  const f=await fixture(t);seed(f,{goals:[],selectedId:'rest'});
  withHistory(f,{'2026-12-08':GOALS});
  const before=f.w.localStorage.getItem('metron.local.record');
  f.storage.fail=true;f.click(recentQuick);
  assert.equal(f.q('#minimalGoalError').hidden,false);
  assert.ok(!f.block('next').intendedGoal);assert.ok(!f.block('rest').intendedGoal);
  assert.deepEqual(goalOrder(f),[]);
  assert.equal(f.w.localStorage.getItem('metron.local.record'),before);
});

function reopenOn(t, f, date) {
  return fixture(t, {record:f.w.localStorage.getItem('metron.local.record'),now:new Date(date+'T12:00:00').getTime()});
}
function progressRows(f, keys = [DAY,TOMORROW]) {
  return plain(f.eval(`MetronPaceCore.consistency(state.days,${JSON.stringify(keys)},dateKey())`));
}

function fullRecord(f,count=2000){
  const copy=f.saved(),days=copy.data.days;
  for(let offset=1;offset<count;offset++){
    const date=new Date(Date.UTC(2026,11,9-offset)).toISOString().slice(0,10);
    days[date]={blocks:[],deliverable:'Saved '+date};
  }
  // Old backups may predate automatic carry. The selected historical day
  // must never become a synthetic rollover target just because today is full.
  delete days[DAY].goalCarry;
  return JSON.stringify(copy);
}
const nextNoon=new Date(TOMORROW+'T12:00:00').getTime();
function assertHistoryVisible(f,original){
  const expected=JSON.parse(original).data.days, visible=f.state().days;
  assert.equal(f.eval('saveBlocked'),false);
  assert.equal(f.eval('currentDate'),DAY);
  assert.deepEqual(Object.keys(visible).sort(),Object.keys(expected).sort());
  assert.equal(visible[DAY].goalCarry,undefined);
  assert.deepEqual(visible[DAY].priorities,expected[DAY].priorities);
  for(const [date,day] of Object.entries(expected))assert.equal(visible[date].deliverable,day.deliverable);
  assert.equal(f.q('#workspaceNotice').hidden,false);
  assert.match(f.q('#workspaceNoticeText').textContent,/2,000-day history/);
  assert.equal(f.q('#noticeToday').hidden,true);
}
test('Full history opens an existing date, preserves every day and never writes an unreadable 2,001st day on reload',async t=>{
  const f=await fixture(t);seed(f);
  const record=fullRecord(f),g=await fixture(t,{record,now:nextNoon});
  assertHistoryVisible(g,record);
  const before=g.saved();
  assert.equal(Object.keys(before.data.days).length,2000);
  change(g,'#datePicker',TOMORROW);
  assert.equal(g.q('#datePicker').value,DAY);assert.equal(g.eval('currentDate'),DAY);
  assert.equal(g.eval("saveGoal(dateKey(),{text:'New task'}).ok"),false);
  assert.deepEqual(g.saved(),before);
  const h=await restore(t,g);assertHistoryVisible(h,record);
  h.eval("setDate('2026-12-08')");
  assert.equal(h.eval("getDay().deliverable"),'Saved 2026-12-08');
});
test('Restoring or refreshing a complete history when today is absent preserves all 2,000 dates',async t=>{
  const f=await fixture(t);seed(f);
  const record=fullRecord(f),backup=JSON.parse(record).data;
  const g=await fixture(t,{now:nextNoon});
  const text=JSON.stringify(backup);
  g.w.upload={files:[{size:text.length,name:'history.json',text:async()=>text}],value:'history.json'};
  const pending=g.eval('importWorkspace({target:window.upload})');
  await until(()=>g.q('#confirmDialog').open,'confirm complete restore');
  g.click('#confirmAccept');await pending;
  assertHistoryVisible(g,record);assertHistoryVisible(await restore(t,g),record);
  const h=await fixture(t,{now:nextNoon});
  storageEvent(h,JSON.stringify({data:backup,revision:h.saved().revision+1}));
  assertHistoryVisible(h,record);
  h.eval('save()');assertHistoryVisible(await restore(t,h),record);
});
test('The 2,000th day can carry open goals once, while a later midnight cannot create a new date',async t=>{
  const f=await fixture(t);seed(f);
  const g=await fixture(t,{record:fullRecord(f,1999),now:nextNoon});
  assert.equal(g.eval('currentDate'),TOMORROW);
  assert.deepEqual(choices(g,TOMORROW).map(goal=>goal.text),GOALS.slice(0,2).map(goal=>goal.text));
  assert.equal(Object.keys(g.saved().data.days).length,2000);
  const before=g.saved().data.days;
  g.advance(24*60*MINUTE);
  assert.deepEqual(g.saved().data.days,before);
  assert.match(g.q('#workspaceNoticeText').textContent,/2,000-day history/);
  assert.equal(g.q('#workspaceNotice').hidden,false);
  const h=await restore(t,g);
  assert.equal(h.eval('currentDate'),TOMORROW);
  // On first reload a fresh block gains explicit zero timer fields.
  const normalized=plain(g.eval("normalizeState(JSON.parse(localStorage.getItem('metron.local.record')).data).days"));
  assert.deepEqual(h.saved().data.days,normalized);
});
test('Local persistence refuses a snapshot outside the restore limit and recovers after rollback',async t=>{
  const f=await fixture(t);seed(f);
  const original=f.saved();
  f.w.tooMany=JSON.parse(fullRecord(f,2001)).data;
  assert.throws(()=>f.eval('normalizeState(window.tooMany)'),/too many days/);
  f.eval('ThesisCloud.queue(window.tooMany)');
  assert.equal(f.eval('ThesisCloud.cacheOK'),false);
  assert.deepEqual(f.saved(),original);
  f.eval('ThesisCloud.queue(state)');
  assert.equal(f.eval('ThesisCloud.cacheOK'),true);
  assert.deepEqual(f.saved().data,original.data);
});

test('new goals appear before carries in Plan and Focus until the user chooses another order',async t=>{
  const f=await fixture(t);seed(f,{goals:[GOALS[0],GOALS[2]]});
  const g=await reopenOn(t,f,TOMORROW),carried=goalOrder(g,TOMORROW)[0];
  g.click('#libraryShortcut');
  g.input('#priorityInput','Today only');g.submit('#priorityForm');
  const fresh=choices(g,TOMORROW).find(x=>x.text==='Today only').id;
  assert.deepEqual(visibleGoalOrder(g),[fresh,carried]);
  assert.match(g.q('#priorityList .goal-carry-heading').textContent,/Carried over/);
  assert.match(g.q('#priorityList .goal-since').textContent,/9/);
  assert.equal(g.q('#minimalGoalQuick [data-direction-goal]').dataset.directionGoal,fresh);
  assert.equal(g.q(recentQuick),null);
  goalKey(g,carried,'Home');
  const h=await restore(t,g);
  assert.deepEqual(visibleGoalOrder(h),[carried,fresh]);
  assert.equal(h.q('#minimalGoalQuick [data-direction-goal]').dataset.directionGoal,carried);
  assert.equal(h.q('#priorityList .goal-carry-heading'),null);
});

test('a crossed-out goal shadows older open copies and clears only an unstarted direction',async t=>{
  const f=await fixture(t);seed(f,{goals:[GOALS[0]]});
  withHistory(f,{'2026-12-08':[GOALS[0],GOALS[2]],'2026-12-07':[{...GOALS[2],done:false}]});
  f.click(quickDirection('figure'));f.click('#libraryShortcut');f.click('[data-priority-check="figure"]');
  assert.equal(f.block('focus').intendedGoal,undefined);
  assert.equal(f.q(quickDirection('figure')),null);assert.equal(f.q(recentQuick),null);
  assert.ok(f.q('#goalEarlier').hidden);
  f.click('[data-priority-check="figure"]');
  assert.ok(f.q(quickDirection('figure')));
  f.eval('setView("daily")');f.click(quickDirection('figure'));f.click('#minimalToggle');f.advance(MINUTE);
  f.eval("saveGoal(currentDate,{id:'figure',done:true})");
  assert.deepEqual(f.block('focus').intendedGoal,figurePlan);
});

test('dismiss an earlier suggestion in either view without changing historical records or the selected block',async t=>{
  for(const plan of [true,false]){
    const f=await fixture(t);seed(f,{goals:[]});
    const old={id:'old',text:'Research <em>notes</em>',done:false};
    withHistory(f,{'2026-12-08':[old],'2026-12-07':[{...old,id:'older'}]});
    f.w.MetronGoals.render(true);
    const previous=f.saved().data.days['2026-12-08'],summary=f.summary();
    if(plan)f.click('#libraryShortcut');else f.click('#minimalGoal');
    const list=plan?'#goalEarlierList':'#minimalGoalChoices';
    assert.equal(f.q(list+' em'),null);
    const hide=list+' [data-hide-recent]';
    f.click(hide);f.click('#confirmCancel');await turn();
    assert.ok(f.q(hide));
    f.click(hide);f.click('#confirmAccept');await turn();
    assert.equal(f.q(recentQuick),null);assert.equal(f.q(recentDialog),null);
    assert.equal(f.q('#goalEarlier').hidden,true);
    assert.deepEqual(f.saved().data.days['2026-12-08'],previous);
    assert.deepEqual(f.summary(),summary);
    assert.equal(f.block('focus').intendedGoal,undefined);
    assert.equal((await restore(t,f)).q(recentQuick),null);
    assert.equal((await reopenOn(t,f,TOMORROW)).q(recentQuick),null);
  }
});

test('the picker removes a renamed carry once and keeps the original minutes after reload',async t=>{
  const f=await fixture(t);seed(f,{goals:[GOALS[0]]});
  f.click(quickDirection('figure'));await finish(f);await answer(f);
  const g=await reopenOn(t,f,TOMORROW),id=goalOrder(g,TOMORROW)[0];
  g.eval(`saveGoal(currentDate,{id:${JSON.stringify(id)},text:'Renamed'});window.MetronGoals.render(true)`);
  assert.equal(g.q(recentQuick),null);
  g.click(quickDirection(id));g.click('#minimalGoal');
  g.click(`#minimalGoalChoices [data-remove-direction="${id}"]`);g.click('#confirmAccept');await turn();
  assert.ok(g.q('#minimalGoalDialog').open);
  assert.equal(g.q(dialogDirection(id)),null);assert.equal(g.q(recentDialog),null);
  assert.equal(g.eval('getSelected().intendedGoal'),undefined);
  const h=await restore(t,g);
  assert.equal(h.q(recentQuick),null);assert.deepEqual(goalOrder(h,TOMORROW),[]);
  assert.deepEqual(ledger(h),ledger(f));
  assert.equal(progressRows(h).find(row=>row.cells[0]?.id==='figure').totalMs,25*MINUTE);
  h.click('#minimalGoalQuickOther');h.input('#minimalGoalInput',GOALS[0].text);h.submit('#minimalGoalForm');
  assert.equal(choices(h,TOMORROW)[0].text,GOALS[0].text);
});

test('a failed quick removal rolls back the list and dismissal together',async t=>{
  const f=await fixture(t);seed(f,{goals:[GOALS[0]]});
  const g=await reopenOn(t,f,TOMORROW),before=g.saved(),id=goalOrder(g,TOMORROW)[0];
  g.click(`#minimalGoalQuick [data-remove-direction="${id}"]`);
  g.storage.fail=true;g.click('#confirmAccept');await turn();
  assert.deepEqual(g.saved(),before);
  assert.deepEqual(g.state().days[TOMORROW].priorities,before.data.days[TOMORROW].priorities);
  assert.ok(g.q(quickDirection(id)));
  assert.equal(g.state().days[TOMORROW].dismissedGoals,undefined);
});

test('carry only unchecked goals on opening the next day, keeping settings local and starting at zero',async t=>{
  const f=await fixture(t);
  const text='Draft <em>private</em> "results"',pace={label:'deep',min:10,target:25};
  seed(f,{goals:[{id:'draft',text,pace,done:false},...GOALS]});
  f.click(quickDirection('draft'));await finish(f);await answer(f);
  f.click('#libraryShortcut');f.click('[data-priority-check="methods"]');
  const previous=f.saved().data.days[DAY];
  assert.equal(previous.priorities[2].done,true);
  assert.equal(choices(f)[0].trackedMs,25*MINUTE);
  const g=await reopenOn(t,f,TOMORROW);
  const current=choices(g,TOMORROW);
  assert.deepEqual(current.map(x=>x.text),[text,GOALS[0].text],'reaching a target alone does not cross a goal off');
  assert.ok(current.every(x=>!x.done && x.trackedMs===0 && !goalOrder(f).includes(x.id)));
  assert.deepEqual(current[0].pace,pace);
  assert.deepEqual(ledger(g,TOMORROW),[]);
  assert.deepEqual(g.saved().data.days[DAY].priorities,previous.priorities);
  assert.deepEqual(ledger(g),previous.goalSessions);
  assert.deepEqual(visibleGoalOrder(g),current.map(x=>x.id));
  assert.equal(g.q(quickDirection(current[0].id)+' span').textContent,text);
  assert.equal(g.q('#priorityList em'),null);assert.equal(g.q('#minimalGoalQuick em'),null);
  const withoutGoals=plain(g.eval(`(() => {
    const copy=structuredClone(state);copy.days[dateKey()].priorities=[];
    return MetronFriendsCore.buildSummary(copy);
  })()`));
  assert.deepEqual(g.summary(),withoutGoals);
  assert.doesNotMatch(JSON.stringify(g.summary()),/private|Finish the figure/);
});

test('carry preserves a preplanned list and reuses an existing title, even after reload and deliberate removal',async t=>{
  const f=await fixture(t);seed(f);
  const planned=[{id:'first',text:'Book travel',done:false},
    {id:'linked',text:'FINISH  the Figure',done:false,pace:{label:'shallow',min:5,target:10}}];
  withHistory(f,{[TOMORROW]:planned});
  f.click('#libraryShortcut');f.click('#goalTomorrow');
  assert.deepEqual(visibleGoalOrder(f),['first','linked'],'previewing a future plan cannot trigger carry');
  const g=await reopenOn(t,f,TOMORROW);
  const goals=choices(g,TOMORROW);
  assert.deepEqual(goals.map(x=>x.text),[...planned.map(x=>x.text),GOALS[1].text]);
  assert.deepEqual(goals.slice(0,2).map(x=>x.id),['first','linked']);
  assert.deepEqual(goals[1].pace,planned[1].pace);
  const h=await restore(t,g);
  assert.deepEqual(choices(h,TOMORROW),goals);
  assert.equal(h.eval(`removeGoal(currentDate,${JSON.stringify(goals[2].id)})`).ok,true);
  const reloaded=await restore(t,h);
  assert.deepEqual(goalOrder(reloaded,TOMORROW),['first','linked']);
  assert.deepEqual(goalOrder(reloaded),goalOrder(f));
});

test('carry at midnight leaves a live countdown and direction on the original date',async t=>{
  const f=await fixture(t,{now:new Date(DAY+'T23:59:30').getTime()});seed(f);
  f.click(quickDirection('figure'));f.click('#minimalToggle');
  const timer=f.state().timer;assert.equal(timer.date,DAY);
  f.advance(MINUTE);
  assert.deepEqual(f.state().timer,timer);
  assert.equal(f.eval('currentDate'),DAY);
  assert.deepEqual(f.block('focus').intendedGoal,figurePlan);
  assert.deepEqual(choices(f,TOMORROW).map(x=>x.text),GOALS.slice(0,2).map(x=>x.text));
  const ids=goalOrder(f,TOMORROW);
  f.advance(MINUTE);
  assert.deepEqual(goalOrder(f,TOMORROW),ids);
  assert.deepEqual(ledger(f),[]);assert.deepEqual(ledger(f,TOMORROW),[]);
  assert.deepEqual(f.saved().data.days[TOMORROW].priorities.map(x=>x.id),ids);
});

test('carry resumes after an unopened date without creating work or filling missed dates',async t=>{
  const f=await fixture(t);seed(f,{goals:[GOALS[0]]});
  const dest='2026-12-12',g=await reopenOn(t,f,dest);
  assert.deepEqual(choices(g,dest).map(x=>[x.text,x.trackedMs]),[[GOALS[0].text,0]]);
  assert.ok(!g.state().days[TOMORROW] && !g.state().days['2026-12-11']);
  g.click('#libraryShortcut');g.click(`[data-priority-check="${goalOrder(g,dest)[0]}"]`);
  assert.ok(choices(g,dest)[0].done);
  const h=await reopenOn(t,g,'2026-12-13');
  assert.deepEqual(choices(h,'2026-12-13'),[],'an older unchecked copy cannot revive a completed goal');
});

test('carry keeps distinct same-title goals separate and assigns the prior time to the right copy',async t=>{
  const f=await fixture(t);
  seed(f,{goals:['deep','shallow'].map(id=>({id,text:'Reading',done:false,pace:{label:id,min:0,target:0}}))});
  f.click(quickDirection('shallow'));await finish(f);await answer(f);
  const g=await reopenOn(t,f,TOMORROW),goals=choices(g,TOMORROW);
  assert.equal(new Set(goals.map(x=>x.id)).size,2);
  assert.deepEqual(goals.map(x=>x.pace.label),['deep','shallow']);
  const ids=goalOrder(g,TOMORROW);
  assert.equal(g.eval(`reorderGoals(currentDate,${JSON.stringify([...ids].reverse())},${JSON.stringify(ids)})`).ok,true);
  const rows=progressRows(g);
  assert.equal(rows.length,2);
  for(const [i,goal] of goals.entries()){
    const row=rows.find(r=>r.cells[1]?.id===goal.id);
    assert.equal(row.cells[0].id,goal.pace.label);
    assert.equal(row.cells[1].ms,0);
    assert.equal(row.totalMs,i===1?25*MINUTE:0);
  }
});

test('carry respects the 50-goal cap without replacing a planned item or erasing history',async t=>{
  const f=await fixture(t);seed(f);
  const planned=Array.from({length:50},(_,i)=>({id:'g'+i,text:'Planned '+i,done:false}));
  withHistory(f,{[TOMORROW]:planned});
  const g=await reopenOn(t,f,TOMORROW);
  assert.deepEqual(goalOrder(g,TOMORROW),planned.map(x=>x.id));
  assert.deepEqual(choices(g),choices(f));
  assert.deepEqual(g.saved().data.days[TOMORROW].priorities.map(x=>x.text),planned.map(x=>x.text));
});

test('carry combines only confirmed allocations across a rename, new block and reload',async t=>{
  const f=await fixture(t);seed(f);
  f.click(quickDirection('figure'));await finish(f);
  f.click(goalSelector('methods'));await answer(f);
  const prior=ledger(f);
  f.eval(`(() => {
    const d=getDay('${TOMORROW}');
    d.blocks=[freshBlock({title:'Second day',type:'writing',minutes:15,startMinute:720})];
    d.selectedId=d.blocks[0].id;save();
  })()`);
  const g=await reopenOn(t,f,TOMORROW);
  const id=goalOrder(g,TOMORROW)[0];assert.ok(id);
  g.click('#libraryShortcut');g.click(`[data-edit-goal="${id}"]`);
  g.input('#goalEditText','Finish the revised figure');g.submit('#goalEditForm');
  assert.equal(choices(g,TOMORROW)[0].text,'Finish the revised figure');
  g.eval('setView("daily");window.MetronGoals.renderDirection()');
  g.click(quickDirection(id));await finish(g,15);
  assert.deepEqual(goalInfo(g).selectedIds,[id]);
  assert.equal(progressRows(g).find(r=>r.cells[1]?.id===id).totalMs,12.5*MINUTE);
  await answer(g);
  const h=await restore(t,g),rows=progressRows(h);
  const row=rows.find(r=>r.cells[1]?.id===id);
  assert.deepEqual(row.cells.map(c=>c.ms),[12.5*MINUTE,15*MINUTE]);
  assert.equal(row.totalMs,27.5*MINUTE);
  assert.equal(rows.reduce((sum,r)=>sum+r.totalMs,0),40*MINUTE);
  assert.equal(progressRows(h,[TOMORROW]).find(r=>r.cells[0]?.id===id).totalMs,27.5*MINUTE);
  assert.deepEqual(ledger(h),prior);assert.equal(ledger(h,TOMORROW).length,1);
  assert.ok(h.eval(`removeGoal(currentDate,${JSON.stringify(id)})`).ok);
  const archived=await restore(t,h);
  const kept=progressRows(archived).find(r=>r.cells[1]?.id===id);
  assert.equal(kept.totalMs,27.5*MINUTE);
  assert.deepEqual(kept.cells.map(c=>c.ms),[12.5*MINUTE,15*MINUTE]);
  assert.ok(!goalOrder(archived,TOMORROW).includes(id));
});

test('carry at midnight preserves a draft and only changes the day being planned when safe',async t=>{
  const f=await fixture(t,{now:new Date(DAY+'T23:59:30').getTime()});seed(f);
  f.click('#libraryShortcut');f.input('#priorityInput','Keep typing');
  f.advance(MINUTE);
  assert.equal(f.w.MetronGoals.selectedDate,DAY);
  assert.equal(f.q('#priorityInput').value,'Keep typing');
  f.click('#goalToday');
  assert.equal(f.w.MetronGoals.selectedDate,TOMORROW);
  assert.deepEqual(visibleGoalOrder(f),goalOrder(f,TOMORROW));
  assert.equal(visibleGoalOrder(f).length,2);
  assert.equal(f.q('#priorityInput').value,'');
  f.w.MetronGoals.selectDate(DAY);
  assert.equal(f.q('#priorityInput').value,'Keep typing');
});

test('carry rolls back after a failed local write and a later reload transfers only once',async t=>{
  const f=await fixture(t,{now:new Date(DAY+'T23:59:30').getTime()});seed(f);
  const saved=f.w.localStorage.getItem('metron.local.record');
  f.storage.fail=true;f.advance(MINUTE);
  assert.equal(f.w.ThesisCloud.pending,true);
  assert.equal(f.w.localStorage.getItem('metron.local.record'),saved);
  assert.deepEqual(choices(f,TOMORROW),[]);
  const loaded=await reopenOn(t,f,TOMORROW);
  assert.equal(choices(loaded,TOMORROW).length,2);
  const again=await restore(t,loaded);
  assert.deepEqual(choices(again,TOMORROW),choices(loaded,TOMORROW));
});

test('Something else appends a checklist goal to the focus date and reuses an existing name on the next block', async t => {
  const f=await fixture(t);seed(f,{goals:[]});
  f.click('#libraryShortcut');f.click('#goalTomorrow');f.eval('setView("daily")');
  assert.equal(f.w.MetronGoals.selectedDate,TOMORROW);
  f.click('#minimalGoalQuickOther');
  assert.equal(f.q('#minimalGoalDialog').open,true);
  assert.equal(f.q('#minimalGoalInput').closest('[hidden]'),null);
  f.input('#minimalGoalInput','  Check <em>draft</em>  ');f.submit('#minimalGoalForm');
  assert.equal(f.q('#minimalGoalDialog').open,false);
  const intended=f.block('focus').intendedGoal;
  assert.ok(intended.id);assert.equal(intended.text,'Check <em>draft</em>');
  assert.deepEqual(f.state().days[DAY].priorities,[{...intended,done:false}]);
  assert.deepEqual(goalOrder(f,TOMORROW),[]);
  assert.equal(f.q('#minimalGoalText em'),null,'a custom goal is plain text');
  f.click('[data-mini-block="next"]');
  assert.ok(f.q(quickDirection(intended.id)));
  f.click('#minimalGoal');f.click('#minimalGoalOther');
  f.input('#minimalGoalInput','  CHECK <em>DRAFT</em> ');f.submit('#minimalGoalForm');
  assert.deepEqual(f.block('next').intendedGoal,intended);
  assert.deepEqual(goalOrder(f),[intended.id]);
  const loaded=await restore(t,f);
  assert.deepEqual(loaded.block('focus').intendedGoal,intended);
  assert.deepEqual(loaded.block('next').intendedGoal,intended);
  assert.deepEqual(visibleGoalOrder(loaded),[intended.id]);
  assert.equal(loaded.q('#priorityList em'),null);
});

test('a failed custom direction save leaves both the previous plan and the checklist intact', async t => {
  const f=await fixture(t);seed(f);
  f.click(quickDirection('figure'));
  const record=f.w.localStorage.getItem('metron.local.record');
  f.click('#minimalGoal');f.click('#minimalGoalOther');
  f.input('#minimalGoalInput','Retry this goal');
  f.storage.fail=true;f.submit('#minimalGoalForm');
  assert.equal(f.w.ThesisCloud.pending,true);
  assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
  assert.deepEqual(f.block('focus').intendedGoal,figurePlan);
  assert.deepEqual(f.state().days[DAY].priorities,GOALS);
  assert.equal(f.q('#minimalGoalDialog').open,true);
  assert.equal(f.q('#minimalGoalInput').value,'Retry this goal');
});

test('a planned goal survives pause and reload, but only the work confirmed in the check-in receives time', async t => {
  const f=await fixture(t);seed(f);
  f.click(quickDirection('figure'));
  f.click('#minimalToggle');f.advance(2*MINUTE);f.click('#minimalToggle');
  const loaded=await restore(t,f);
  assert.deepEqual(loaded.block('focus').intendedGoal,figurePlan);
  loaded.advance(3*MINUTE);
  loaded.click('#minimalToggle');loaded.advance(MINUTE);loaded.click('#minimalFinish');await shown(loaded);
  assert.match(loaded.q('#completionFeedbackPlanned').textContent,/Finish the figure/);
  assert.deepEqual(goalInfo(loaded).selectedIds,['figure']);
  assert.equal(loaded.q(goalSelector('figure')).checked,true);
  assert.equal(loaded.w.MetronCompletionFeedback.hasDraft(),false);
  assert.deepEqual(ledger(loaded),[]);
  loaded.click(goalSelector('figure'));loaded.click(goalSelector('methods'));
  assert.equal(loaded.w.MetronCompletionFeedback.hasDraft(),true);
  await answer(loaded);
  const rows=ledger(loaded);
  assert.equal(rows.length,1);assert.deepEqual(rows[0].intendedGoal,figurePlan);
  assert.deepEqual(rows[0].goals,[{id:'methods',text:GOALS[1].text,ms:3*MINUTE}]);
  assert.deepEqual(choices(loaded).map(g=>g.trackedMs),[0,3*MINUTE,0]);
  assert.equal(loaded.totals().todayMs,3*MINUTE);
  assert.deepEqual(ledger(await restore(t,loaded)),rows);
});

test('renaming or removing a goal during work preserves the intended title without crediting a missing goal', async t => {
  for(const removed of [false,true])await t.test(removed?'removed':'renamed',async t=>{
    const f=await fixture(t);seed(f);
    f.click(quickDirection('figure'));f.click('#minimalToggle');f.advance(MINUTE);
    const change=removed?"removeGoal(currentDate,'figure')":"saveGoal(currentDate,{id:'figure',text:'Revised figure'})";
    assert.equal(f.eval(change).ok,true);
    f.click('#minimalFinish');await shown(f);
    assert.match(f.q('#completionFeedbackPlanned').textContent,/Finish the figure/);
    assert.deepEqual(goalInfo(f).selectedIds,removed?[]:['figure']);
    if(removed)assert.equal(f.q(goalSelector('figure')),null);
    else assert.equal(f.q(goalSelector('figure')).checked,true);
    await answer(f);
    assert.deepEqual(ledger(f)[0].intendedGoal,figurePlan);
    assert.deepEqual(ledger(f)[0].goals,removed?[]:[{id:'figure',text:'Revised figure',ms:MINUTE}]);
    assert.equal(f.totals().todayMs,MINUTE);
  });
});

test('a long list keeps three quick choices, and the full picker supports clearing and the daily limit', async t => {
  const f=await fixture(t);
  const goals=Array.from({length:50},(_,i)=>({id:'goal'+i,text:'Goal '+i,done:i===2}));
  seed(f,{goals});
  assert.equal(f.document.querySelectorAll('#minimalGoalQuick [data-direction-goal]').length,3);
  f.click('#minimalGoalAll');
  assert.equal(f.document.querySelectorAll('#minimalGoalChoices [data-direction-goal]').length,49);
  assert.equal(f.q(dialogDirection('goal2')),null);
  f.click(dialogDirection('goal49'));
  assert.equal(f.block('focus').intendedGoal.id,'goal49');
  f.click('#minimalGoal');f.click('#minimalGoalClear');
  assert.ok(!f.block('focus').intendedGoal);
  f.click('#minimalGoalQuickOther');f.input('#minimalGoalInput','Extra');f.submit('#minimalGoalForm');
  assert.ok(f.q('#minimalGoalDialog').open);assert.match(f.q('#minimalGoalError').textContent,/50/);
  assert.ok(!f.block('focus').intendedGoal);
  f.input('#minimalGoalInput',' goal 49 ');f.submit('#minimalGoalForm');
  assert.equal(f.block('focus').intendedGoal.id,'goal49');
  assert.deepEqual(f.state().days[DAY].priorities,goals);
  await finish(f);
  assert.equal(f.q('#completionFeedbackTitle').textContent,'What did you work on?');
  assert.equal(f.q(goalSelector('goal49')).checked,true);
  f.click(goalSelector('goal49'));await answer(f);
  assert.deepEqual(ledger(f)[0].goals,[],'clearing an initial suggestion assigns no goal time');
  assert.equal(ledger(f)[0].intendedGoal.id,'goal49');
});

test('a direction chosen during a break belongs only to the next focus block and follows edits before starting', async t => {
  const f=await fixture(t);seed(f,{selectedId:'rest'});
  f.click('#minimalToggle');f.advance(MINUTE);
  const timer=f.state().timer;
  f.click(quickDirection('figure'));
  assert.equal(f.q('#minimalDirectionLabel').textContent,'NEXT FOCUS');
  assert.ok(!f.block('rest').intendedGoal);assert.ok(!f.block('focus').intendedGoal);
  assert.deepEqual(f.block('next').intendedGoal,figurePlan);
  assert.equal(f.eval("saveGoal(currentDate,{id:'figure',text:'Revised figure'})").ok,true);
  assert.equal(f.block('next').intendedGoal.text,'Revised figure');
  assert.equal(f.eval("removeGoal(currentDate,'figure')").ok,true);
  assert.ok(!f.block('next').intendedGoal);
  assert.deepEqual(f.state().timer,timer);assert.deepEqual(ledger(f),[]);
});

test('a goal editor left open at expiry cannot put a draft on the following block', async t => {
  const f=await fixture(t);seed(f);
  f.click('#minimalToggle');f.click('#minimalGoalQuickOther');f.input('#minimalGoalInput','Stale draft');
  f.advance(25*MINUTE);await shown(f);
  assert.equal(f.q('#minimalGoalDialog').open,false);
  await answer(f);
  assert.deepEqual(f.state().days[DAY].priorities,GOALS);
  assert.ok(!f.block('focus').intendedGoal);assert.ok(!f.block('next').intendedGoal);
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
  assert.equal(f.q('#completionReturn').hidden,true);
  f.advance(10*MINUTE);f.click(goalSelector('figure'));
  await until(()=>f.q('#completionFeedbackDialog[open] #completionReturn:not([hidden])'),'the elapsed interval appears inside the work check-in');
  assert.equal(f.q('#focusReturnDialog').open,false);
  assert.equal(f.q(goalSelector('figure')).checked,true,'the first click selects the goal');
  f.click('#completionReturn #focusReturnCredit');
  await until(()=>f.q('#completionReturn').hidden,'the elapsed interval is resolved in place');
  assert.equal(f.q(goalSelector('figure')).checked,true);
  await answer(f);
  assert.equal(ledger(f)[0].totalMs,5*MINUTE);assert.equal(ledger(f)[0].goals[0].ms,5*MINUTE);
  assert.equal(f.eval(`actualBreakTimeMs(state.days[${JSON.stringify(DAY)}],${JSON.stringify(DAY)})`),10*MINUTE);
  assert.equal(f.totals().todayMs,5*MINUTE);
});

test('a late first rating waits for the inline work choice and saves the revised selection without a second rating', async t => {
  const f=await fixture(t);seed(f);
  f.click(quickDirection('figure'));await finish(f);
  f.advance(3*MINUTE);f.click(rating);
  assert.equal(f.q(rating).getAttribute('aria-pressed'),'true');
  assert.equal(f.q('#focusReturnDialog').open,false);
  assert.ok(f.q('#completionFeedbackDialog[open] #completionReturn:not([hidden]) #focusReturnWork'));
  assert.deepEqual(ledger(f),[]);assert.ok(f.pending());
  f.click(goalSelector('methods'));f.advance(MINUTE);
  f.click('#completionReturn #focusReturnWork');
  await until(()=>!f.pending()&&!f.q('#completionFeedbackDialog').open,'one rating saves the final selection');
  const rows=ledger(f);
  assert.equal(rows.length,1);assert.deepEqual(rows[0].intendedGoal,figurePlan);
  assert.deepEqual(rows[0].goals.map(goal=>[goal.id,goal.ms]),[['figure',14*MINUTE],['methods',14*MINUTE]]);
  assert.equal(f.block('focus').completionFeedback.rating,0);
  assert.equal(f.totals().todayMs,28*MINUTE,'time spent on the check-in stays outside recorded work');
  assert.equal(f.state().timer,null);
});

test('manually completed work without recorded time cannot invent goal minutes', async t => {
  const f=await fixture(t);seed(f);
  f.click(quickDirection('figure'));
  f.click('#minimalFinish');await shown(f);
  assert.equal(goalInfo(f).totalMs,0);
  assert.deepEqual(goalInfo(f).selectedIds,[]);
  assert.equal(f.q(goalSelector('figure')).checked,false);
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
  f.click(quickDirection('figure'));
  await finish(f,1);const firstToken=f.pending().token;
  assert.equal(f.q(goalSelector('figure')).checked,true);await answer(f);
  f.click('#minimalReset');f.click('#confirmAccept');
  await until(()=>!f.block('focus').done,'restart reopens work');
  assert.ok(!f.block('focus').intendedGoal);
  assert.deepEqual(ledger(f)[0].intendedGoal,figurePlan);
  f.click(quickDirection('methods'));
  await finish(f,1);assert.notEqual(f.pending().token,firstToken);
  assert.equal(goalInfo(f).totalMs,MINUTE);
  assert.deepEqual(goalInfo(f).selectedIds,['methods']);
  f.click(goalSelector('methods'));f.click(goalSelector('figure'));await answer(f);
  assert.equal(f.block('focus').trackedMs,2*MINUTE);
  assert.equal(ledger(f).length,2);assert.ok(ledger(f).every(r=>r.totalMs===MINUTE));
  assert.equal(choices(f).find(g=>g.id==='figure').trackedMs,2*MINUTE);
  f.click(rating);await turn();assert.equal(ledger(f).length,2,'a repeated rating event cannot credit again');
  f.eval("completeBlock('focus')");
  assert.equal(f.block('focus').done,false);
  assert.ok(!f.block('focus').intendedGoal);
  assert.deepEqual(ledger(f).map(row=>row.intendedGoal.id),['figure','methods']);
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


test('a recovered missed-break choice preserves selected goals and a drafted note in the same check-in', async t => {
  const f=await fixture(t);seed(f);await finish(f);
  const returnRecord=f.state().focusReturn;
  f.click(goalSelector('figure'));f.click(goalSelector('methods'));
  f.click('#completionFeedbackOther');f.input('#completionFeedbackNote','Keep this note while deciding about rest');
  // Recreate a valid recovered return record for this same completion.
  f.advance(3*MINUTE);
  f.w.__recoveredReturn={...returnRecord,phase:'captured',returnedAt:f.clock.now};
  f.eval('state.focusReturn=window.__recoveredReturn;delete window.__recoveredReturn;save()');
  await until(()=>f.q('#completionFeedbackDialog[open] #completionReturn:not([hidden])'),'recovered absence stays in the work check-in');
  assert.equal(f.q('#focusReturnDialog').open,false);
  f.click('#completionReturn #focusReturnIgnore');
  await until(()=>f.q('#completionReturn').hidden,'the inline return choice is complete');
  assert.equal(f.q('#completionFeedbackDialog').open,true);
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

test('pointer dragging previews goal order without saving, then commits the drop and survives reload', async t => {
  const f=await fixture(t);seed(f);f.click('#libraryShortcut');
  const before=goalOrder(f),record=f.w.localStorage.getItem('metron.local.record');
  const expected=['methods','read','figure'];
  beginGoalDrag(f,'figure');
  assert.equal(f.w.MetronGoals.hasDraft(),true,'a held handle protects the list from remote replacement');
  goalPointer(f,'pointermove',f.document,275);
  assert.deepEqual(visibleGoalOrder(f),expected,'dragging shows the proposed order');
  assert.deepEqual(goalOrder(f),before,'previewing does not mutate the saved list');
  assert.equal(f.w.localStorage.getItem('metron.local.record'),record,'moving a pointer does not save');
  goalPointer(f,'pointerup',f.document,275);
  assert.deepEqual(goalOrder(f),expected);assert.deepEqual(visibleGoalOrder(f),expected);
  assert.deepEqual(f.saved().data.days[DAY].priorities.map(goal=>goal.id),expected);
  assert.equal(f.w.MetronGoals.hasDraft(),false);
  const reloaded=await restore(t,f);
  assert.deepEqual(goalOrder(reloaded),expected);assert.deepEqual(visibleGoalOrder(reloaded),expected);
});

test('touch reordering tomorrow changes only tomorrow and leaves today’s running timer untouched', async t => {
  const f=await fixture(t);seed(f);
  const tomorrowGoals=GOALS.map(goal=>({...goal,id:'tomorrow-'+goal.id,text:'Tomorrow: '+goal.text}));
  f.eval(`getDay(${JSON.stringify(TOMORROW)}).priorities=${JSON.stringify(tomorrowGoals)};save()`);
  f.click('#minimalToggle');f.advance(MINUTE);
  f.click('#libraryShortcut');f.click('#goalTomorrow');
  const before=f.state(),totals=f.totals();
  dropGoalAt(f,'tomorrow-read',90,'touch');
  assert.deepEqual(goalOrder(f,TOMORROW),['tomorrow-read','tomorrow-figure','tomorrow-methods']);
  assert.equal(f.w.MetronGoals.selectedDate,TOMORROW);assert.equal(f.eval('currentDate'),DAY);
  assert.deepEqual(f.state().timer,before.timer);assert.deepEqual(f.state().days[DAY],before.days[DAY]);
  assert.deepEqual(f.state().planner,before.planner);assert.deepEqual(f.totals(),totals);
  f.click('#goalToday');assert.deepEqual(visibleGoalOrder(f),GOALS.map(goal=>goal.id));
  f.click('#goalTomorrow');assert.deepEqual(visibleGoalOrder(f),['tomorrow-read','tomorrow-figure','tomorrow-methods']);
});

test('keyboard reordering keeps focus on its handle and the next completion picker follows the saved order', async t => {
  const f=await fixture(t);seed(f);f.click('#libraryShortcut');
  for(const row of f.q('#priorityList').children){
    const handle=row.querySelector('[data-reorder-goal]');
    assert.equal(row.firstElementChild,handle,'the reorder control leads each goal row');
    assert.equal(handle.type,'button');assert.ok(handle.getAttribute('aria-label'));
  }
  goalKey(f,'methods','ArrowUp');
  assert.deepEqual(goalOrder(f),['methods','figure','read']);
  assert.equal(f.document.activeElement?.dataset.reorderGoal,'methods');
  goalKey(f,'methods','ArrowDown');
  assert.deepEqual(goalOrder(f),['figure','methods','read']);
  assert.equal(f.document.activeElement?.dataset.reorderGoal,'methods');
  goalKey(f,'read','Home');
  assert.deepEqual(goalOrder(f),['read','figure','methods']);
  assert.equal(f.document.activeElement?.dataset.reorderGoal,'read');
  const expected=['read','methods','figure'];
  goalKey(f,'figure','End');
  assert.deepEqual(goalOrder(f),expected);assert.deepEqual(visibleGoalOrder(f),expected);
  assert.equal(f.document.activeElement?.dataset.reorderGoal,'figure');
  assert.equal(f.q('#goalReorderStatus').getAttribute('aria-live'),'polite');
  assert.ok(f.q('#goalReorderStatus').textContent.trim());
  f.eval('setView("daily")');
  f.click('#minimalToggle');f.advance(1001);f.click('#minimalFinish');await shown(f);
  assert.deepEqual([...f.document.querySelectorAll('[data-completion-goal]')].map(input=>input.dataset.completionGoal),expected);
  assert.deepEqual(choices(f).map(goal=>goal.id),expected);
});

test('reordering preserves goal identities, text, completion checks and exact fractional focus allocations', async t => {
  const f=await fixture(t);seed(f);
  f.click('#minimalToggle');f.advance(1001);f.click('#minimalFinish');await shown(f);
  for(const goal of GOALS)f.click(goalSelector(goal.id));
  await answer(f);
  const before=f.state(),beforeLedger=ledger(f),totals=f.totals();
  const originals=new Map([...f.eval('getDay().priorities')].map(goal=>[goal.id,goal]));
  assert.ok(beforeLedger[0].goals.some(goal=>goal.ms%1!==0),'the ledger includes submillisecond shares');
  f.click('#libraryShortcut');dropGoalAt(f,'read',90);
  assert.deepEqual(f.state().days[DAY].priorities,[GOALS[2],GOALS[0],GOALS[1]]);
  for(const goal of f.eval('getDay().priorities')){
    assert.equal(goal,originals.get(goal.id),'reordering retains the original goal object');
    assert.equal(f.q(`[data-priority-check="${goal.id}"]`).checked,goal.done);
  }
  assert.deepEqual(ledger(f),beforeLedger);assert.deepEqual(f.totals(),totals);
  assert.deepEqual(f.state().days[DAY].blocks,before.days[DAY].blocks);
  assert.deepEqual(f.state().planner,before.planner);
  const reloaded=await restore(t,f);
  assert.deepEqual(ledger(reloaded),beforeLedger);
  assert.deepEqual(reloaded.state().days[DAY].priorities,[GOALS[2],GOALS[0],GOALS[1]]);
});

test('Escape, pointer cancellation and a day change discard previews while add and edit drafts stay intact', async t => {
  const f=await fixture(t);seed(f);f.click('#libraryShortcut');
  f.input('#priorityInput','Keep this new goal draft');
  const before=goalOrder(f),record=f.w.localStorage.getItem('metron.local.record');
  for(const cancel of ['Escape','pointercancel','day']){
    beginGoalDrag(f,'figure',cancel==='pointercancel'?'touch':'mouse');
    goalPointer(f,'pointermove',f.document,275,cancel==='pointercancel'?'touch':'mouse');
    assert.deepEqual(visibleGoalOrder(f),['methods','read','figure']);
    if(cancel==='Escape')f.document.dispatchEvent(new f.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    else if(cancel==='pointercancel')goalPointer(f,'pointercancel',f.document,275,'touch');
    else{f.click('#goalTomorrow');f.click('#goalToday');}
    assert.deepEqual(goalOrder(f),before);assert.deepEqual(visibleGoalOrder(f),before);
    assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
    assert.equal(f.q('#priorityInput').value,'Keep this new goal draft');
  }
  f.input('#priorityInput','');assert.equal(f.w.MetronGoals.hasDraft(),false);
  f.click('[data-edit-goal="figure"]');f.input('#goalEditText','Keep the revised figure draft');
  dropGoalAt(f,'methods',90);goalKey(f,'methods','ArrowUp');
  assert.equal(f.q('#goalEditText').value,'Keep the revised figure draft');
  assert.equal(f.q('#goalEditForm').closest('[data-goal-id]').dataset.goalId,'figure');
  assert.match(f.q('#goalPlanError').textContent,/save or cancel/i);
  assert.equal(f.w.MetronGoals.hasDraft(),true);assert.deepEqual(goalOrder(f),before);
  assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
});

test('goal reordering rejects incomplete, malformed and stale orders without writing or creating a day', async t => {
  const f=await fixture(t);seed(f);
  const before=f.state(),record=f.w.localStorage.getItem('metron.local.record'),baseline=goalOrder(f);
  const invalidOrders=[['figure','methods'],['figure','figure','read'],['figure','methods','foreign'],
    ['figure','methods','read','extra'],[, 'figure','methods']];
  for(const order of invalidOrders){
    f.w.__goalOrder=order;
    assert.equal(f.eval(`reorderGoals(${JSON.stringify(DAY)},window.__goalOrder,${JSON.stringify(baseline)}).ok`),false);
  }
  delete f.w.__goalOrder;
  assert.equal(f.eval(`reorderGoals('invalid-date',${JSON.stringify(baseline)},${JSON.stringify(baseline)}).ok`),false);
  assert.equal(f.eval(`reorderGoals(${JSON.stringify(TOMORROW)},${JSON.stringify(baseline)},[]).ok`),false);
  assert.equal(f.eval(`reorderGoals(${JSON.stringify(DAY)},${JSON.stringify(baseline)}).ok`),false);
  assert.equal(f.eval(`reorderGoals(${JSON.stringify(DAY)},${JSON.stringify(baseline)},${JSON.stringify(baseline)}).ok`),true);
  assert.equal(f.eval(`reorderGoals(${JSON.stringify(TOMORROW)},[],[]).ok`),true);
  assert.deepEqual(f.state(),before);assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
  assert.equal(f.eval(`reorderGoals(${JSON.stringify(DAY)},['read','figure','methods'],${JSON.stringify(baseline)}).ok`),true);
  const latest=f.state(),latestRecord=f.w.localStorage.getItem('metron.local.record');
  assert.equal(f.eval(`reorderGoals(${JSON.stringify(DAY)},['methods','read','figure'],${JSON.stringify(baseline)}).ok`),false);
  assert.deepEqual(f.state(),latest);assert.equal(f.w.localStorage.getItem('metron.local.record'),latestRecord);
});

test('a goal update from another tab blocks a drag from overwriting the newer saved list', async t => {
  const f=await fixture(t);seed(f);f.click('#libraryShortcut');
  // A reminder tick below must leave the complete workspace unchanged.
  const other=await restore(t,f);
  assert.equal(other.eval(`reorderGoals(${JSON.stringify(DAY)},['read','figure','methods'],['figure','methods','read']).ok`),true);
  assert.equal(other.eval(`saveGoal(${JSON.stringify(DAY)},{id:'read',text:'Read the updated paper'}).ok`),true);
  const remoteRecord=other.w.localStorage.getItem('metron.local.record'),before=f.state();
  beginGoalDrag(f,'figure');goalPointer(f,'pointermove',f.document,275);
  f.q(reorderHandle('figure')).blur();
  assert.equal(f.w.MetronGoals.hasDraft(),true);
  storageEvent(f,remoteRecord);await turn();
  f.w.Metron.tick();
  assert.equal(f.w.ThesisCloud.pending,true);assert.deepEqual(f.state(),before);
  goalPointer(f,'pointerup',f.document,275);
  assert.deepEqual(f.state(),before);assert.deepEqual(visibleGoalOrder(f),GOALS.map(goal=>goal.id));
  assert.equal(f.w.localStorage.getItem('metron.local.record'),remoteRecord,'the stale drop cannot overwrite another tab');
  assert.deepEqual(other.state().days[DAY].priorities.map(goal=>[goal.id,goal.text]),[
    ['read','Read the updated paper'],['figure','Finish the figure'],['methods','Revise the methods']
  ]);
});

test('a failed reorder save restores the prior order and recovery allows a fresh successful drag', async t => {
  const f=await fixture(t);seed(f);f.click('#libraryShortcut');
  const before=f.state(),record=f.w.localStorage.getItem('metron.local.record');
  beginGoalDrag(f,'figure');goalPointer(f,'pointermove',f.document,275);
  f.storage.fail=true;goalPointer(f,'pointerup',f.document,275);
  assert.deepEqual(f.state(),before);assert.deepEqual(visibleGoalOrder(f),GOALS.map(goal=>goal.id));
  assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
  assert.equal(f.w.ThesisCloud.pending,true);assert.ok(f.q('#goalPlanError').textContent.trim());
  f.storage.fail=false;f.click('#goalPlanRecovery');f.click('#cloudRetry');f.click('#cloudClose');
  await until(()=>!f.w.ThesisCloud.pending,'local recovery clears the failed save');
  assert.deepEqual(goalOrder(f),GOALS.map(goal=>goal.id));
  assert.deepEqual(f.saved().data.days[DAY].priorities,before.days[DAY].priorities,'recovery does not silently commit the failed drop');
  dropGoalAt(f,'figure',275);
  assert.deepEqual(goalOrder(f),['methods','read','figure']);
  assert.deepEqual(f.saved().data.days[DAY].priorities.map(goal=>goal.id),['methods','read','figure']);
  assert.equal(f.w.ThesisCloud.pending,false);assert.equal(f.w.MetronGoals.hasDraft(),false);
});

const sceneryRadio = '#workspaceSettingsForm input[type="radio"][name="scenery"]';

test('scenery previews are reversible and saving a background preserves recorded goal time', async t => {
  const f=await fixture(t);seed(f);
  f.click(quickDirection('figure'));await finish(f);await answer(f);
  assert.equal(ledger(f).length,1);
  const before=f.state(),record=f.saved(),summary=f.summary();
  assert.equal(f.document.body.dataset.scenery,'lake');
  f.click('#settingsShortcut');
  assert.ok(f.q('#workspaceSettings').open);
  assert.equal(f.q(sceneryRadio+':checked').value,'lake');
  for(const scene of ['dawn','forest','dusk','night','plain']){
    f.click(`${sceneryRadio}[value="${scene}"]`);
    assert.equal(f.document.body.dataset.scenery,scene);
    assert.deepEqual(f.state().ui,before.ui,'the preview does not edit workspace settings');
    assert.deepEqual(f.saved(),record,'the preview does not write to storage');
  }
  f.click('#workspaceSettingsForm .dialog-footer [data-close-sage="workspaceSettings"]');
  await until(()=>f.document.body.dataset.scenery==='lake','Cancel restores the saved background');
  assert.equal(f.document.body.classList.contains('hide-scenery'),false);
  assert.deepEqual(f.saved(),record);

  f.click('#settingsShortcut');
  assert.equal(f.q(sceneryRadio+':checked').value,'lake');
  f.click(sceneryRadio+'[value="dusk"]');
  f.click('#workspaceSettingsForm [type="submit"]');
  assert.equal(f.q('#workspaceSettings').open,false);
  assert.equal(f.saved().data.ui.scenery,'dusk');
  assert.deepEqual(f.saved().data.days[DAY].goalSessions,record.data.days[DAY].goalSessions);
  assert.deepEqual(f.saved().data.days[DAY].priorities,record.data.days[DAY].priorities);
  assert.deepEqual(f.summary(),summary,'a background change does not affect Friends');
  const g=await restore(t,f);
  assert.equal(g.document.body.dataset.scenery,'dusk');
  assert.deepEqual(ledger(g),ledger(f));
});

test('Plain respects legacy scenery opt-outs and unknown imported scenes use the default', async t => {
  const f=await fixture(t);seed(f);
  f.click('#settingsShortcut');
  f.click(sceneryRadio+'[value="plain"]');
  f.click('#workspaceSettingsForm [type="submit"]');
  const legacy=f.saved();
  assert.equal(legacy.data.ui.scenery,'plain');
  assert.equal(legacy.data.ui.hideScenery,true);
  assert.ok(f.document.body.classList.contains('hide-scenery'));
  delete legacy.data.ui.scenery;
  const g=await fixture(t,{record:JSON.stringify(legacy)});
  assert.equal(g.document.body.dataset.scenery,'plain');
  assert.ok(g.document.body.classList.contains('hide-scenery'));
  g.click('#settingsShortcut');
  assert.equal(g.q(sceneryRadio+':checked').value,'plain');
  g.click(sceneryRadio+'[value="forest"]');
  g.click('#workspaceSettingsForm [type="submit"]');
  assert.equal(g.saved().data.ui.hideScenery,false);
  assert.equal(g.document.body.classList.contains('hide-scenery'),false);
  const imported=g.saved();
  imported.data.ui.scenery='unrecognised-scene';
  const h=await fixture(t,{record:JSON.stringify(imported)});
  assert.equal(h.state().ui.scenery,'lake');
  assert.equal(h.document.body.dataset.scenery,'lake');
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

