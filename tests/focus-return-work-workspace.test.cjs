'use strict';
/* Confirm continued work after a focus bell through real app scripts.
   Resource loading is local only; native dialogs and download plumbing are stubbed, not layout. */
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
const DAY = '2026-12-09';
const MINUTE = 60000;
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
  f.w.__returnSeed = options;
  f.eval(`(() => {
    const s = window.__returnSeed;
    currentDate = s.date || dateKey();
    const d = getDay();
    d.blocks = (s.blocks || [
      {id:'focus',title:'First focus',type:'writing',minutes:25,startMinute:720},
      {id:'rest',title:'Planned break',type:'break',minutes:5,startMinute:745},
      {id:'next',title:'Next focus',type:'analysis',minutes:25,startMinute:750}
    ]).map(b => ({...freshBlock(b), ...b}));
    d.selectedId = s.selectedId || d.blocks[0]?.id || null;
    d.priorities = [{id:'figure',text:'Finish the figure',done:false},{id:'methods',text:'Revise the methods',done:false}];
    d.goalSessions = []; d.workLog = [];
    state.timer = null; state.entryTimer = null; state.focusReturn = null;
    state.breakFlow = {active:null,ready:null,history:[]};
    state.assistant = MetronPlannerEngine.normalize({consent:{enabled:s.learning===true,updatedAt:Date.now()}});
    state.planner.days[currentDate] = s.activities || [];
    save(); renderDaily(); window.MetronUX.refresh();
    delete window.__returnSeed;
  })()`);
}

const info = f => plain(f.eval('focusReturnInfo()') || null);
const program = (f,date=DAY) => f.eval(`programDurationMs(state.days[${JSON.stringify(date)}],${JSON.stringify(date)})`);
const actualRest = (f,date=DAY) => f.eval(`actualBreakTimeMs(state.days[${JSON.stringify(date)}],${JSON.stringify(date)})`);
const ledger = (f,date=DAY) => f.state().days[date]?.breakLog || [];
const slot = (f,id,date=DAY) => plain(f.eval(`scheduleSlots(state.days[${JSON.stringify(date)}],${JSON.stringify(date)}).find(s=>s.id===${JSON.stringify(id)})`));
const feedback = '[data-completion-rating="0"]';
const inlineReturn = f => !!f.q('#completionFeedbackDialog[open] #completionReturn:not([hidden]) #focusReturnWork') && !f.q('#focusReturnDialog').open;
async function finish(f, minutes=25) {
  f.click('#minimalToggle');
  assert.equal(f.state().timer.blockId, 'focus');
  f.advance(minutes*MINUTE);
  await until(() => f.pendingFeedback(), 'natural focus completion queues its check-in');
  await until(() => f.q('#completionFeedbackDialog')?.open, 'the work check-in renders before any return gesture');
  assert.equal(f.state().timer, null);
  assert.ok(info(f), 'natural focus completion arms the return check');
  return info(f);
}
async function capture(f, elapsed) {
  f.advance(elapsed);
  const result = plain(f.eval('captureFocusReturn()'));
  assert.equal(result.ok, true);
  if(result.needsPrompt)await until(()=>inlineReturn(f),'the captured absence is presented in the same check-in');
  return info(f);
}
function resolve(f, choice, token=info(f)?.token) {
  return plain(f.eval(`resolveFocusReturn(${JSON.stringify(choice)},${JSON.stringify(token)})`));
}
async function rate(f) {
  await until(()=>f.q('#completionFeedbackDialog')?.open,'focus feedback stays required');
  f.click(feedback);
  await until(()=>!f.pendingFeedback(),'one rating resolves the work check-in');
}
async function started(f, id) {
  await until(()=>f.state().timer?.blockId===id, 'the confirmed timer starts after the rating');
}
async function recover(f) {
  f.storage.fail=false;
  f.click('#cloudOpen');f.click('#cloudRetry');f.click('#cloudClose');
  await until(()=>!f.w.ThesisCloud.pending,'local saving recovers');
}
function storageEvent(f, record) {
  const oldValue = f.w.localStorage.getItem('metron.local.record');
  f.w.localStorage.setItem('metron.local.record', record);
  f.w.dispatchEvent(new f.w.StorageEvent('storage', {key:'metron.local.record',oldValue,newValue:record,
    storageArea:f.w.localStorage,url:BASE}));
}
async function readDownload(f, index=f.downloads.length-1) {
  assert.ok(f.downloads[index]);
  const text = await new Promise((resolve,reject)=>{
    const reader=new f.w.FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;
    reader.readAsText(f.downloads[index]);
  });
  return JSON.parse(text);
}


const workLedger = (f,date=DAY) => f.state().days[date]?.workLog || [];
const goalLedger = (f,date=DAY) => f.state().days[date]?.goalSessions || [];
const focused = (f,date=DAY) => f.eval(`focusTime(state.days[${JSON.stringify(date)}],${JSON.stringify(date)})`);
const goalInfo = f => plain(f.eval('goalFeedbackInfo(pendingBlockFeedback())'));
const goalSelector = id => `[data-completion-goal="${id}"]`;
async function chooseWork(f) {
  await until(()=>inlineReturn(f),'the time choices are visible');
  assert.equal(f.q('#focusReturnWork').disabled,false);
  f.click('#focusReturnWork');
  await until(()=>!inlineReturn(f)&&f.q('#completionFeedbackDialog').open,'work choice keeps the required check-in open');
}
function selectGoals(f) { f.click(goalSelector('figure')); f.click(goalSelector('methods')); }

test('work choice freezes the first return, leaves the full break and shares 35 focused minutes across two goals',async t=>{
  const f=await fixture(t);seed(f);const baseline=program(f);
  await finish(f);const rest=f.block('rest');
  const checkin=f.q('#completionFeedbackDialog');let closed=0;
  checkin.addEventListener('close',()=>closed++);
  f.advance(10*MINUTE);f.click(goalSelector('figure'));
  await until(()=>inlineReturn(f),'the first goal click keeps the same check-in open');
  assert.equal(f.q(goalSelector('figure')).checked,true);
  const captured=info(f);assert.equal(captured.elapsedMs,10*MINUTE);
  assert.match(f.q('#focusReturnWork').textContent,/work/i);
  f.advance(4*MINUTE);
  await chooseWork(f);
  assert.equal(info(f),null);assert.equal(f.pendingFeedback().token,captured.completionToken);
  assert.equal(f.block('focus').trackedMs,25*MINUTE,'the original observed timer remains separately accounted');
  assert.equal(focused(f),35*MINUTE);assert.equal(f.summary().today.focusMs,35*MINUTE);
  assert.equal(program(f),baseline+10*MINUTE);assert.equal(actualRest(f),0);assert.deepEqual(ledger(f),[]);
  assert.equal(f.block('rest').minutes,rest.minutes);assert.equal(f.block('rest').remainingMs,rest.remainingMs);
  assert.equal(f.block('rest').trackedMs,0);assert.equal(f.block('rest').done,false);
  assert.equal(f.state().timer,null);assert.equal(f.state().breakFlow.active,null);
  assert.equal(workLedger(f).length,1);assert.equal(workLedger(f)[0].startedAt,captured.completedAt);
  assert.equal(workLedger(f)[0].endedAt,captured.returnedAt);assert.equal(workLedger(f)[0].durationMs,10*MINUTE);
  assert.equal(goalInfo(f).totalMs,35*MINUTE);
  assert.equal(closed,0);
  f.click(goalSelector('methods'));assert.match(f.q('#completionFeedbackGoalSummary').textContent,/17\s*m\s*30\s*s/i);
  f.advance(2*MINUTE);await rate(f);await turn();
  assert.deepEqual(goalLedger(f)[0].goals.map(g=>g.ms),[17.5*MINUTE,17.5*MINUTE]);
  assert.equal(f.state().timer,null,'saving the classification and rating does not start another timer');
  assert.equal(focused(f),35*MINUTE,'reading and feedback time are not counted');
  assert.equal(f.state().days[DAY].priorities.some(g=>g.done),false);
});

test('a late rating saves once after choosing work, including any goal and note edits made in between',async t=>{
  const f=await fixture(t);seed(f);await finish(f);
  f.advance(3*MINUTE);f.click(feedback);
  await until(()=>inlineReturn(f),'the same check-in also offers the work choice');
  const captured=info(f);
  assert.equal(f.q(feedback).getAttribute('aria-pressed'),'true');
  assert.equal(f.block('focus').completionFeedback.rating,null);
  assert.deepEqual(goalLedger(f),[]);
  f.click(goalSelector('methods'));f.click('#completionFeedbackOther');
  f.input('#completionFeedbackNote','Worked on the methods instead');
  f.advance(2*MINUTE);f.click('#focusReturnWork');
  await until(()=>!f.pendingFeedback(),'the time choice completes the original rating');
  assert.equal(f.block('focus').completionFeedback.rating,0);
  assert.equal(f.block('focus').completionFeedback.note,'Worked on the methods instead');
  assert.equal(workLedger(f).length,1);assert.equal(goalLedger(f).length,1);
  assert.deepEqual(goalLedger(f)[0].goals.map(goal=>[goal.id,goal.ms]),[['methods',28*MINUTE]]);
  assert.equal(focused(f),28*MINUTE);assert.equal(f.state().timer,null);
  assert.equal(resolve(f,'work',captured.token).ok,false);
  assert.equal(workLedger(f).length,1);assert.equal(goalLedger(f).length,1);
});

test('a failed time decision keeps a drafted rating for one successful retry',async t=>{
  const f=await fixture(t);seed(f);await finish(f);f.advance(3*MINUTE);
  f.click(feedback);await until(()=>inlineReturn(f),'the first rating waits for the extra time choice');
  f.storage.fail=true;f.click('#focusReturnWork');
  assert.equal(f.q('#focusReturnError').hidden,false);
  assert.equal(f.q(feedback).getAttribute('aria-pressed'),'true');
  assert.equal(f.block('focus').completionFeedback.rating,null);
  assert.equal(workLedger(f).length,0);assert.equal(goalLedger(f).length,0);
  await recover(f);f.advance(4*MINUTE);
  await until(()=>inlineReturn(f),'the unresolved time choice returns after recovery');
  f.click('#focusReturnWork');
  assert.equal(f.pendingFeedback(),null);assert.equal(f.block('focus').completionFeedback.rating,0);
  assert.equal(workLedger(f).length,1);assert.equal(goalLedger(f).length,1);
  assert.equal(focused(f),28*MINUTE);
});

test('a previewed time choice can be the first click and freezes at that click',async t=>{
  const f=await fixture(t);seed(f);await finish(f);f.advance(3*MINUTE);
  await until(()=>inlineReturn(f),'the timer tick previews late-time choices before interaction');
  assert.equal(info(f).returnedAt,0);
  f.advance(2*MINUTE);f.click('#focusReturnWork');
  assert.equal(info(f),null);assert.equal(focused(f),30*MINUTE);
  assert.ok(f.pendingFeedback());assert.equal(f.q('#completionFeedbackDialog').open,true);
  f.click(goalSelector('figure'));await rate(f);
  assert.equal(goalLedger(f)[0].goals[0].ms,30*MINUTE);
});

test('a short return keeps exact milliseconds as work instead of consuming any scheduled rest',async t=>{
  const f=await fixture(t);seed(f);await finish(f);const elapsed=3*MINUTE+123;
  await capture(f,elapsed);assert.equal(resolve(f,'work').ok,true);
  assert.equal(workLedger(f)[0].durationMs,elapsed);
  assert.equal(focused(f),25*MINUTE+elapsed);assert.equal(program(f),55*MINUTE+elapsed);
  assert.equal(f.block('focus').minutes,25);assert.equal(f.block('focus').workExtraMs,elapsed);
  assert.equal(f.block('rest').remainingMs,5*MINUTE);assert.equal(actualRest(f),0);
  assert.equal(slot(f,'focus').end,749,'calendar rounds its boundary up, without rounding recorded milliseconds');
  assert.equal(slot(f,'rest').start,749);assert.equal(slot(f,'next').start,754);
  await rate(f);assert.equal(f.state().timer,null);
  const loaded=await fixture(t,{record:f.w.localStorage.getItem('metron.local.record'),now:f.clock.now});
  assert.equal(focused(loaded),25*MINUTE+elapsed);assert.equal(program(loaded),55*MINUTE+elapsed);
});

test('the final focus block can record continued work without a scheduled break or next timer',async t=>{
  const f=await fixture(t);seed(f,{blocks:[{id:'focus',title:'Final work',type:'writing',minutes:25,startMinute:720}]});
  await finish(f);await capture(f,2*MINUTE);assert.equal(info(f).breakId,'');
  await chooseWork(f);assert.equal(focused(f),27*MINUTE);assert.equal(program(f),27*MINUTE);
  assert.equal(actualRest(f),0);assert.equal(workLedger(f).length,1);
  await rate(f);await turn();assert.equal(f.state().timer,null);assert.equal(info(f),null);
  assert.deepEqual(goalLedger(f)[0].goals,[],'unassigned work stays unassigned when no goal is chosen');
});

test('work confirmation refreshes the same feedback draft without losing its note or selected goals',async t=>{
  const f=await fixture(t);seed(f);await finish(f);const returnRecord=f.state().focusReturn;
  selectGoals(f);f.click('#completionFeedbackOther');f.input('#completionFeedbackNote','Worked through the bell on both goals');
  // A restored pending return can appear alongside existing user input.
  f.advance(10*MINUTE);f.w.__workReturn={...returnRecord,phase:'captured',returnedAt:f.clock.now};
  f.eval('state.focusReturn=window.__workReturn;delete window.__workReturn;save()');
  await until(()=>inlineReturn(f),'the recovered return appears in the check-in');
  await chooseWork(f);
  assert.equal(f.q(goalSelector('figure')).checked,true);assert.equal(f.q(goalSelector('methods')).checked,true);
  assert.equal(f.q('#completionFeedbackNote').value,'Worked through the bell on both goals');
  assert.match(f.q('#completionFeedbackGoalSummary').textContent,/35\s*m.*17\s*m\s*30\s*s/i);
  await rate(f);
  assert.equal(f.block('focus').completionFeedback.note,'Worked through the bell on both goals');
  assert.deepEqual(goalLedger(f)[0].goals.map(g=>g.ms),[17.5*MINUTE,17.5*MINUTE]);
});

test('continued work splits at midnight for daily focus and program totals while retaining source-day goal attribution',async t=>{
  const tomorrow='2026-12-10',start=new Date('2026-12-09T23:30:00').getTime();
  const f=await fixture(t,{now:start});seed(f,{blocks:[
    {id:'focus',title:'Late focus',type:'writing',minutes:25,startMinute:1410},
    {id:'rest',title:'Late break',type:'break',minutes:5,startMinute:1435},
    {id:'next',title:'Later work',type:'analysis',minutes:25,startMinute:1440}
  ]});
  f.eval(`(() => {const d=getDay('${tomorrow}');d.blocks=[{...freshBlock({title:'Tomorrow',type:'writing',minutes:20}),id:'tomorrow',startMinute:600}];d.selectedId='tomorrow';save();})()`);
  const tomorrowBlocks=plain(f.state().days[tomorrow].blocks);
  await finish(f);await capture(f,10*MINUTE);await chooseWork(f);
  assert.equal(workLedger(f,DAY)[0].durationMs,5*MINUTE);assert.equal(workLedger(f,tomorrow)[0].durationMs,5*MINUTE);
  assert.equal(focused(f,DAY),30*MINUTE);assert.equal(focused(f,tomorrow),5*MINUTE);
  assert.equal(f.summary().today.focusMs,5*MINUTE,'Friends uses the wall-calendar day for the extra work');
  assert.equal(program(f,DAY),60*MINUTE);assert.equal(program(f,tomorrow),25*MINUTE);
  assert.equal(actualRest(f,DAY),0);assert.equal(actualRest(f,tomorrow),0);
  assert.deepEqual(f.state().days[tomorrow].blocks,tomorrowBlocks,'a late confirmation cannot move the next day’s appointments');
  assert.equal(workLedger(f,tomorrow)[0].blockId,'');assert.equal(workLedger(f,tomorrow)[0].sourceDate,DAY);
  assert.equal(goalInfo(f).totalMs,35*MINUTE);selectGoals(f);await rate(f);
  assert.deepEqual(goalLedger(f,DAY)[0].goals.map(g=>g.ms),[17.5*MINUTE,17.5*MINUTE]);
  assert.deepEqual(goalLedger(f,tomorrow),[]);assert.equal(f.state().timer,null);
});

test('failed work saving rolls back the ledger, source schedule and prompt before a single explicit retry',async t=>{
  const f=await fixture(t);seed(f);await finish(f);const captured=await capture(f,10*MINUTE+123);
  const before=f.state(),record=f.w.localStorage.getItem('metron.local.record');
  f.storage.fail=true;assert.equal(resolve(f,'work',captured.token).ok,false);
  assert.deepEqual(f.state(),before);assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
  assert.equal(focused(f),25*MINUTE);assert.equal(workLedger(f).length,0);
  await recover(f);assert.equal(resolve(f,'work',captured.token).ok,true);
  const accepted=f.state();assert.equal(resolve(f,'work',captured.token).ok,false);
  assert.deepEqual(f.state(),accepted,'duplicate clicks cannot replay accepted work');
  assert.equal(focused(f),35*MINUTE+123);assert.equal(workLedger(f).length,1);
  const loaded=await fixture(t,{record:f.w.localStorage.getItem('metron.local.record'),now:f.clock.now+3*MINUTE});
  assert.equal(info(loaded),null);assert.equal(workLedger(loaded).length,1);assert.equal(focused(loaded),35*MINUTE+123);
  assert.equal(goalInfo(loaded).totalMs,35*MINUTE+123);await rate(loaded);assert.equal(loaded.state().timer,null);
});

test('another tab’s work confirmation replaces the pending prompt without double credit',async t=>{
  const first=await fixture(t);seed(first);await finish(first);const captured=await capture(first,10*MINUTE);
  const other=await fixture(t,{record:first.w.localStorage.getItem('metron.local.record'),now:first.clock.now});
  await until(()=>inlineReturn(other),'another tab recovers the captured token');
  assert.equal(resolve(other,'work',captured.token).ok,true);
  storageEvent(first,other.w.localStorage.getItem('metron.local.record'));
  await until(()=>!inlineReturn(first),'remote work confirmation removes the stale choices');
  assert.equal(first.w.ThesisCloud.pending,false);assert.equal(resolve(first,'work',captured.token).ok,false);
  assert.equal(focused(first),35*MINUTE);assert.equal(focused(other),35*MINUTE);
  assert.deepEqual(workLedger(first),workLedger(other));assert.equal(workLedger(first).length,1);
  assert.equal(first.block('rest').remainingMs,5*MINUTE);assert.equal(first.state().timer,null);
  await rate(first);assert.equal(first.state().timer,null);
});

test('a changed schedule blocks delayed work classification until the stale return is dismissed',async t=>{
  const f=await fixture(t);seed(f);await finish(f);await capture(f,10*MINUTE);
  f.eval('getDay().blocks.find(b=>b.id==="next").minutes=30;save()');
  const before=f.state();assert.equal(info(f).stale,true);
  const result=resolve(f,'work');assert.equal(result.ok,false);assert.match(result.message,/plan changed/i);
  assert.deepEqual(f.state(),before);assert.equal(focused(f),25*MINUTE);assert.equal(workLedger(f).length,0);
  await until(()=>f.q('#focusReturnWork').disabled,'the stale choice is disabled in the prompt');
  assert.equal(resolve(f,'ignore').ok,true);await rate(f);assert.equal(f.state().timer,null);
});

test('extending focus keeps pinned commitments at their original start and reports overlaps',async t=>{
  const f=await fixture(t);seed(f,{blocks:[
    {id:'focus',title:'First work',type:'writing',minutes:25,startMinute:720},
    {id:'rest',title:'Planned break',type:'break',minutes:5,startMinute:745},
    {id:'next',title:'Fixed meeting',type:'analysis',minutes:25,startMinute:750,activityId:'fixed-meeting'}
  ],activities:[{id:'fixed-meeting',title:'Fixed meeting',category:'work',kind:'work',start:750,duration:25,fixed:true,rhythm:{id:'continuous'}}]});
  await finish(f);await capture(f,10*MINUTE);const result=resolve(f,'work');
  assert.equal(result.ok,true);assert.equal(slot(f,'focus').end,755);assert.equal(slot(f,'rest').start,755);
  assert.equal(slot(f,'next').start,750);assert.equal(f.state().planner.days[DAY][0].start,750);
  assert.match(result.message,/overlap|fixed/i);assert.equal(actualRest(f),0);
  assert.equal(focused(f),35*MINUTE);assert.equal(program(f),65*MINUTE);
});

test('reopened runs and erasing optional learning retain separate work events and exact goal totals',async t=>{
  const f=await fixture(t);seed(f,{learning:true});await finish(f);await capture(f,10*MINUTE);await chooseWork(f);
  selectGoals(f);await rate(f);const firstToken=goalLedger(f)[0].token;
  f.eval('completeBlock("focus");selectBlock("focus")');await finish(f);await capture(f,2*MINUTE);await chooseWork(f);
  assert.equal(goalInfo(f).totalMs,27*MINUTE,'the new run does not reassign the previous confirmed overtime');
  selectGoals(f);await rate(f);
  assert.equal(workLedger(f).length,2);assert.equal(goalLedger(f).length,2);assert.notEqual(goalLedger(f)[1].token,firstToken);
  assert.equal(f.block('focus').trackedMs,50*MINUTE);assert.equal(focused(f),62*MINUTE);
  assert.equal(f.eval(`goalChoices('${DAY}').reduce((n,g)=>n+g.trackedMs,0)`),62*MINUTE);
  const work=workLedger(f),goals=goalLedger(f),schedule=program(f);
  f.w.MetronAI.open('privacy');f.click('#aiEraseLearning');f.click('#confirmAccept');
  await until(()=>!f.state().assistant.consent.enabled,'optional learning is erased');
  assert.deepEqual(workLedger(f),work);assert.deepEqual(goalLedger(f),goals);
  assert.equal(focused(f),62*MINUTE);assert.equal(program(f),schedule);assert.equal(actualRest(f),0);
  const loaded=await fixture(t,{record:f.w.localStorage.getItem('metron.local.record'),now:f.clock.now});
  assert.deepEqual(workLedger(loaded),work);assert.equal(focused(loaded),62*MINUTE);
});

test('backup normalization deduplicates work tokens and derives exact duration without replaying schedule changes',async t=>{
  const f=await fixture(t);seed(f);await finish(f);await capture(f,10*MINUTE+123);await chooseWork(f);await rate(f);
  f.eval('exportWorkspace()');const backup=await readDownload(f),saved=plain(backup.days[DAY].workLog[0]);
  backup.days[DAY].workLog[0].durationMs=1e12;
  backup.days[DAY].workLog.push(plain(saved),{...plain(saved),token:'invalid token'});
  f.w.__workBackup=backup;const once=plain(f.eval('normalizeState(window.__workBackup)'));
  f.w.__workBackup=once;const twice=plain(f.eval('normalizeState(window.__workBackup)'));delete f.w.__workBackup;
  assert.equal(once.days[DAY].workLog.length,1);assert.equal(once.days[DAY].workLog[0].durationMs,10*MINUTE+123);
  assert.deepEqual(once.days[DAY],twice.days[DAY]);assert.equal(twice.focusReturn,null);assert.equal(twice.timer,null);
  const loaded=await fixture(t,{record:JSON.stringify({data:twice,revision:1,updatedAt:f.clock.now}),now:f.clock.now});
  assert.equal(focused(loaded),35*MINUTE+123);assert.equal(program(loaded),65*MINUTE+123);
  assert.equal(slot(loaded,'rest').start,756);assert.equal(workLedger(loaded).length,1);
});

test('a recovered return after saved feedback expands the existing goal allocation once and preserves its snapshots',async t=>{
  const f=await fixture(t);seed(f);await finish(f);const captured=f.state().focusReturn;
  selectGoals(f);f.click('#completionFeedbackOther');f.input('#completionFeedbackNote','Original saved answer');await rate(f);
  const old=goalLedger(f)[0];assert.equal(f.pendingFeedback(),null);
  assert.equal(plain(f.eval(`removeGoal('${DAY}','figure')`)).ok,true);
  f.advance(10*MINUTE);f.w.__lateWork={...captured,phase:'captured',returnedAt:f.clock.now};
  f.eval('state.focusReturn=window.__lateWork;delete window.__lateWork;save()');
  await until(()=>f.q('#focusReturnDialog').open,'a recovered return can reference the same already-rated completion');
  assert.equal(resolve(f,'work').ok,true);await turn();
  assert.equal(goalLedger(f).length,1);assert.equal(goalLedger(f)[0].token,old.token);
  assert.deepEqual(goalLedger(f)[0].goals.map(g=>[g.id,g.text]),old.goals.map(g=>[g.id,g.text]));
  assert.deepEqual(goalLedger(f)[0].goals.map(g=>g.ms),[17.5*MINUTE,17.5*MINUTE]);
  assert.equal(f.block('focus').completionFeedback.note,'Original saved answer');
  assert.equal(f.block('focus').completionFeedback.rating,0);assert.equal(f.pendingFeedback(),null);
  assert.equal(focused(f),35*MINUTE);assert.equal(f.state().timer,null);
});

async function fixture(t, options = {}) {
  const requests = [], outside = [], errors = [], cssWarnings = [];
  const clock = { now: options.now ?? START };
  const storage = { fail:false }, downloads = [];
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
      window.URL.createObjectURL = blob => { downloads.push(blob); return 'blob:' + BASE + 'test-download-' + downloads.length; };
      window.URL.revokeObjectURL = () => {};
      window.HTMLAnchorElement.prototype.click = function () {};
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
  assert.ok(w.MetronBreakControls, 'the actual index must load break controls');
  assert.ok(w.MetronFocusReturn, 'the actual index must load focus-return controls');
  const q = selector => document.querySelector(selector);
  const click = selector => { const node = q(selector); assert.ok(node, selector); node.click(); };
  const input = (selector, value) => {
    const node = q(selector); assert.ok(node, selector); node.value = value;
    node.dispatchEvent(new w.Event('input', { bubbles: true }));
  };
  const change = (selector, value) => {
    input(selector, String(value));
    q(selector).dispatchEvent(new w.Event('change', { bubbles:true }));
  };
  const submit = selector => q(selector).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  return { w, document, q, click, input, change, submit, storage, downloads, requests, outside, errors, cssWarnings, clock,
    eval: source => w.eval(source),
    state: () => plain(w.eval('state')),
    flow: () => plain(w.eval('state.breakFlow')),
    block: (id, day = '2026-12-09') => plain(w.eval('state').days[day]?.blocks.find(b => b.id === id) || null),
    pendingFeedback: () => plain(w.eval('pendingBlockFeedback()') || null),
    saved: () => JSON.parse(w.localStorage.getItem('metron.local.record')),
    summary: () => plain(w.eval('MetronFriendsCore.buildSummary(state)')),
    totals: () => plain(w.eval('MetronFriendsCore.displayTotals(MetronFriendsCore.buildSummary(state))')),
    advance(ms) { clock.now += ms; w.tick(); } };
}

