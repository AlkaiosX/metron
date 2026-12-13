'use strict';
/* Recover missed breaks after natural focus completion through real app scripts.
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
      {id:'focus',title:'First focus',type:'writing',minutes:20,startMinute:720},
      {id:'rest',title:'Planned break',type:'break',minutes:5,startMinute:740},
      {id:'next',title:'Next focus',type:'analysis',minutes:20,startMinute:745}
    ]).map(b => ({...freshBlock(b), ...b}));
    d.selectedId = s.selectedId || d.blocks[0]?.id || null;
    state.timer = null; state.entryTimer = null; state.focusReturn = null;
    state.breakFlow = {active:null,ready:null,history:[]};
    state.assistant = MetronPlannerEngine.normalize({consent:{enabled:false,updatedAt:Date.now()}});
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
const inlineReturn = f => !!f.q('#completionFeedbackDialog[open] #completionReturn:not([hidden]) #focusReturnCredit') && !f.q('#focusReturnDialog').open;
async function finish(f, minutes=20) {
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

test('the strict one-minute threshold retains the first rating until the time choice is known', async t => {
  for(const elapsed of [60000,60001])await t.test(String(elapsed),async t=>{
    const f=await fixture(t);seed(f);await finish(f);
    f.advance(elapsed);
    f.click(feedback);
    if(elapsed===60000){
      await until(()=>!f.pendingFeedback(),'the original rating click is allowed at exactly one minute');
      assert.equal(info(f),null);assert.equal(f.q('#focusReturnDialog').open,false);
      f.advance(10*MINUTE);f.click('#minimalToggle');
      assert.equal(f.q('#focusReturnDialog').open,false,'a later interaction cannot resurrect the resolved check');
    }else{
      await until(()=>inlineReturn(f),'one minute plus one millisecond triggers the inline choices');
      assert.ok(f.pendingFeedback(),'the rating waits for the extra time decision');
      assert.equal(f.q(feedback).getAttribute('aria-pressed'),'true');
      assert.equal(f.w.MetronCompletionFeedback.hasDraft(),true);
      assert.equal(info(f).elapsedMs,elapsed);
      assert.equal(f.state().timer,null);assert.equal(actualRest(f),0);
      f.click('#focusReturnIgnore');
      assert.equal(f.pendingFeedback(),null);assert.equal(f.block('focus').completionFeedback.rating,0);
      assert.equal(f.state().days[DAY].goalSessions.length,1);
      assert.equal(f.state().timer,null);assert.equal(actualRest(f),0);
    }
  });
});

test('three minutes away consume three of the five scheduled rest minutes with no duplicated program time',async t=>{
  const f=await fixture(t);seed(f);const baseline=program(f);await finish(f);
  const pending=await capture(f,3*MINUTE);
  assert.equal(pending.plannedMs,5*MINUTE);assert.equal(pending.remainingMs,2*MINUTE);assert.equal(pending.exhausted,false);
  assert.equal(resolve(f,'credit').ok,true);
  assert.equal(f.block('rest').trackedMs,3*MINUTE);assert.equal(f.block('rest').remainingMs,2*MINUTE);
  assert.equal(f.block('rest').minutes,5);assert.equal(program(f),baseline);assert.equal(actualRest(f),3*MINUTE);
  assert.equal(slot(f,'next').start,745);assert.equal(f.state().timer,null,'the required focus rating still gates the next timer');
  assert.equal(f.summary().today.focusMs,20*MINUTE);
  await rate(f);await started(f,'rest');
  assert.equal(f.state().timer.deadline-f.clock.now,2*MINUTE);
  f.advance(2*MINUTE);
  assert.equal(actualRest(f),5*MINUTE);assert.equal(program(f),baseline);
  assert.equal(f.summary().today.focusMs,20*MINUTE);assert.equal(f.state().timer,null);
  assert.ok(f.flow().ready,'the usual explicit readiness choice still follows a remaining break');
});

test('ten minutes away replace the planned five and add only five extra minutes before the next focus block',async t=>{
  const f=await fixture(t);seed(f);const baseline=program(f);await finish(f);
  const pending=await capture(f,10*MINUTE);
  assert.equal(pending.exhausted,true);assert.equal(pending.remainingMs,0);
  assert.equal(resolve(f,'credit').ok,true);
  assert.equal(f.block('rest').done,true);assert.equal(f.block('rest').trackedMs,5*MINUTE);
  assert.equal(actualRest(f),10*MINUTE);assert.equal(program(f),baseline+5*MINUTE);
  assert.equal(slot(f,'next').start,750);assert.equal(f.summary().today.focusMs,20*MINUTE);
  assert.equal(f.state().timer,null);assert.equal(f.flow().ready,null,'the explicit next-block choice does not create a second readiness gate');
  await rate(f);await started(f,'next');
  assert.equal(f.state().timer.deadline-f.clock.now,20*MINUTE);
  assert.equal(actualRest(f),10*MINUTE);assert.equal(program(f),baseline+5*MINUTE);
  const saved=plain(f.state().days[DAY]);
  assert.equal(resolve(f,'credit',pending.token).ok,false);
  assert.deepEqual(f.state().days[DAY],saved,'a stale second answer cannot credit the absence twice');
});

test('an absence exactly as long as the break offers continuation without a zero-length timer',async t=>{
  const f=await fixture(t);seed(f);const baseline=program(f);await finish(f);
  const pending=await capture(f,5*MINUTE);
  assert.equal(pending.exhausted,true);assert.equal(pending.remainingMs,0);
  assert.equal(resolve(f,'credit').ok,true);
  assert.equal(program(f),baseline);assert.equal(actualRest(f),5*MINUTE);
  await rate(f);await started(f,'next');assert.equal(f.state().timer.deadline-f.clock.now,20*MINUTE);
});

test('taking a full break after returning records absence once and retains the complete scheduled countdown',async t=>{
  for(const absence of [3,10])await t.test(String(absence)+' minutes',async t=>{
    const f=await fixture(t);seed(f);const baseline=program(f);await finish(f);
    await capture(f,absence*MINUTE);assert.equal(resolve(f,'full').ok,true);
    assert.equal(f.block('rest').trackedMs,0);assert.equal(f.block('rest').remainingMs,5*MINUTE);
    assert.equal(f.block('rest').minutes,5);assert.equal(f.block('rest').done,false);
    assert.equal(program(f),baseline+absence*MINUTE);assert.equal(actualRest(f),absence*MINUTE);
    assert.equal(slot(f,'rest').start,740+absence);assert.equal(slot(f,'next').start,745+absence);
    assert.equal(f.state().timer,null);await rate(f);await started(f,'rest');
    assert.equal(f.state().timer.deadline-f.clock.now,5*MINUTE);
    f.advance(5*MINUTE);
    assert.equal(actualRest(f),(absence+5)*MINUTE);assert.equal(program(f),baseline+absence*MINUTE);
    assert.equal(f.summary().today.focusMs,20*MINUTE);
  });
});

test('ignoring the absence neither changes the schedule nor starts a timer',async t=>{
  const f=await fixture(t);seed(f);await finish(f);await capture(f,10*MINUTE);
  const before=plain(f.state().days[DAY]),baseline=program(f);
  assert.equal(resolve(f,'ignore').ok,true);
  assert.equal(info(f),null);assert.deepEqual(f.state().days[DAY],before);
  assert.equal(actualRest(f),0);assert.equal(program(f),baseline);assert.equal(f.state().timer,null);
  await rate(f);await turn();assert.equal(f.state().timer,null);
});

test('time freezes at the first click and stays frozen while the user reads the prompt and check-in',async t=>{
  const f=await fixture(t);seed(f);const initial=await finish(f);
  f.advance(3*MINUTE);f.click(feedback);
  await until(()=>inlineReturn(f),'first rating click keeps the check-in open');
  const captured=info(f);assert.equal(captured.completedAt,initial.completedAt);assert.equal(captured.elapsedMs,3*MINUTE);
  f.advance(7*MINUTE);
  assert.equal(info(f).elapsedMs,3*MINUTE);
  const again=plain(f.eval('captureFocusReturn()'));
  assert.equal(again.ok,true);assert.equal(info(f).returnedAt,captured.returnedAt);
  f.click('#focusReturnCredit');
  assert.equal(f.block('rest').trackedMs,3*MINUTE);assert.equal(f.block('rest').remainingMs,2*MINUTE);
  await started(f,'rest');
  assert.equal(f.pendingFeedback(),null);assert.equal(f.block('focus').completionFeedback.rating,0);
  assert.equal(f.state().timer.deadline-f.clock.now,2*MINUTE);assert.equal(actualRest(f),3*MINUTE);
});

test('visibility, focus and mouse movement do not claim the user has returned; a keypress does',async t=>{
  const f=await fixture(t);seed(f);await finish(f);f.advance(3*MINUTE);
  f.document.dispatchEvent(new f.w.Event('visibilitychange'));
  f.w.dispatchEvent(new f.w.Event('focus'));
  f.document.dispatchEvent(new f.w.MouseEvent('mousemove',{bubbles:true}));
  await until(()=>inlineReturn(f),'passive return previews the choices in place');
  assert.equal(info(f).returnedAt,0);assert.equal(f.q('#focusReturnDialog').open,false);
  const target=f.q(feedback);
  const event=new f.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true});
  target.dispatchEvent(event);
  assert.equal(event.defaultPrevented,false,'native button activation can still produce its click');
  assert.equal(info(f).elapsedMs,3*MINUTE);
  assert.ok(f.pendingFeedback());assert.equal(f.state().timer,null);
  target.click();
  assert.equal(f.q(feedback).getAttribute('aria-pressed'),'true');
  assert.equal(f.document.activeElement.id,'focusReturnTitle');
  f.click('#focusReturnFull');await started(f,'rest');
  assert.equal(f.block('focus').completionFeedback.rating,0);
  assert.equal(f.state().timer.deadline-f.clock.now,5*MINUTE);
});

test('a captured return survives reload with its original elapsed time and credits only once',async t=>{
  const f=await fixture(t);seed(f);await finish(f);const captured=await capture(f,3*MINUTE);
  const reloaded=await fixture(t,{record:f.w.localStorage.getItem('metron.local.record'),now:f.clock.now+8*MINUTE});
  await until(()=>inlineReturn(reloaded),'the unanswered captured return survives reopening');
  assert.equal(info(reloaded).token,captured.token);assert.equal(info(reloaded).elapsedMs,3*MINUTE);
  assert.equal(resolve(reloaded,'credit').ok,true);await rate(reloaded);await started(reloaded,'rest');
  assert.equal(reloaded.block('rest').trackedMs,3*MINUTE);assert.equal(reloaded.state().timer.deadline-reloaded.clock.now,2*MINUTE);
  reloaded.eval('pauseTimer(true)');
  const twice=await fixture(t,{record:reloaded.w.localStorage.getItem('metron.local.record'),now:reloaded.clock.now});
  assert.equal(info(twice),null);assert.equal(twice.block('rest').trackedMs,3*MINUTE);
  assert.equal(actualRest(twice),3*MINUTE);assert.equal(program(twice),45*MINUTE);
});

test('the first interaction settles a throttled expired timer using its saved deadline',async t=>{
  const f=await fixture(t);seed(f);f.click('#minimalToggle');
  const deadline=f.state().timer.deadline;
  f.clock.now=deadline+3*MINUTE;
  f.click('#minimalToggle');
  await until(()=>inlineReturn(f),'the return click settles a stale countdown and detects absence');
  assert.equal(info(f).completedAt,deadline);assert.equal(info(f).elapsedMs,3*MINUTE);
  assert.equal(f.block('focus').trackedMs,20*MINUTE);assert.equal(f.state().timer,null);
  assert.equal(f.block('rest').trackedMs,0);assert.ok(f.pendingFeedback());
});

test('manual completion, scheduled-break completion and historical done blocks never arm focus absence',async t=>{
  for(const scenario of ['manual','break','historical'])await t.test(scenario,async t=>{
    const f=await fixture(t);seed(f,{selectedId:scenario==='break'?'rest':'focus'});
    if(scenario==='manual'){
      f.click('#minimalToggle');f.advance(3*MINUTE);f.click('#minimalFinish');
      assert.equal(f.block('focus').trackedMs,3*MINUTE);
    }else if(scenario==='break'){
      f.click('#minimalToggle');f.advance(5*MINUTE);assert.ok(f.flow().ready);
    }else{
      f.eval(`(() => { const b=getDay().blocks[0];b.done=true;b.remainingMs=0;b.completedAt=Date.now();b.completionFeedback=null;save(); })()`);
      const loaded=await fixture(t,{record:f.w.localStorage.getItem('metron.local.record'),now:f.clock.now+10*MINUTE});
      assert.equal(info(loaded),null);
    }
    assert.equal(info(f),null);
  });
});

test('failed absence resolution rolls back credited rest, ledger and deferred action before an explicit retry',async t=>{
  const f=await fixture(t);seed(f);await finish(f);const pending=await capture(f,10*MINUTE);
  const before=f.state(),saved=f.w.localStorage.getItem('metron.local.record');
  f.storage.fail=true;
  assert.equal(resolve(f,'credit',pending.token).ok,false);
  assert.deepEqual(f.state(),before);assert.equal(f.w.localStorage.getItem('metron.local.record'),saved);
  assert.equal(f.state().timer,null);assert.equal(actualRest(f),0);assert.equal(ledger(f).length,0);
  await recover(f);
  assert.equal(resolve(f,'credit',pending.token).ok,true);
  assert.equal(actualRest(f),10*MINUTE);assert.equal(program(f),50*MINUTE);
  assert.equal(f.block('rest').trackedMs,5*MINUTE);await rate(f);await started(f,'next');
});

test('a failed short-return save stays short after recovery instead of becoming a later false absence',async t=>{
  const f=await fixture(t);seed(f);await finish(f);f.advance(30000);
  f.storage.fail=true;
  const result=plain(f.eval('captureFocusReturn()'));
  assert.equal(result.ok,false);assert.equal(result.needsPrompt,false);
  assert.equal(info(f).elapsedMs,30000);assert.equal(f.q('#focusReturnDialog').open,false);
  await recover(f);f.advance(10*MINUTE);f.click(feedback);
  await until(()=>!f.pendingFeedback(),'after recovery the original short-return timestamp allows the ordinary rating');
  assert.equal(info(f),null);assert.equal(f.q('#focusReturnDialog').open,false);
  assert.equal(actualRest(f),0);assert.equal(program(f),45*MINUTE);assert.equal(f.state().timer,null);
});

test('a final focus block records only confirmed absence and never starts an unrelated block',async t=>{
  const f=await fixture(t);seed(f,{blocks:[{id:'focus',title:'Final work',type:'writing',minutes:20,startMinute:720}]});
  await finish(f);await capture(f,10*MINUTE);
  assert.equal(info(f).plannedMs,0);assert.ok(!info(f).nextId);
  assert.equal(resolve(f,'credit').ok,true);
  assert.equal(actualRest(f),10*MINUTE);assert.equal(program(f),30*MINUTE);
  await rate(f);await turn();assert.equal(f.state().timer,null);assert.equal(info(f),null);
});

test('the next focus without a scheduled break receives an extra absence interval before its start',async t=>{
  const f=await fixture(t);seed(f,{blocks:[
    {id:'focus',title:'First work',type:'writing',minutes:20,startMinute:720},
    {id:'next',title:'Next work',type:'analysis',minutes:20,startMinute:740}
  ]});
  await finish(f);await capture(f,3*MINUTE);
  assert.equal(info(f).plannedMs,0);assert.equal(resolve(f,'credit').ok,true);
  assert.equal(actualRest(f),3*MINUTE);assert.equal(program(f),43*MINUTE);assert.equal(slot(f,'next').start,743);
  await rate(f);await started(f,'next');assert.equal(f.state().timer.deadline-f.clock.now,20*MINUTE);
});

test('normalizing and exporting a resolved absence preserve exact totals without replaying its ledger',async t=>{
  const f=await fixture(t);seed(f);await finish(f);await capture(f,10*MINUTE+123);
  assert.equal(resolve(f,'credit').ok,true);await rate(f);await started(f,'next');f.eval('pauseTimer(true)');
  f.eval('exportWorkspace()');const backup=await readDownload(f);
  f.w.__returnBackup=backup;
  const once=plain(f.eval('normalizeState(window.__returnBackup)'));
  f.w.__returnBackup=once;
  const twice=plain(f.eval('normalizeState(window.__returnBackup)'));delete f.w.__returnBackup;
  assert.deepEqual(twice.days[DAY].blocks,once.days[DAY].blocks);
  assert.deepEqual(twice.days[DAY].breakLog,once.days[DAY].breakLog);
  assert.equal(twice.timer,null);assert.equal(twice.focusReturn,null);
  const loaded=await fixture(t,{record:JSON.stringify({data:twice,revision:1,updatedAt:f.clock.now}),now:f.clock.now});
  assert.equal(actualRest(loaded),10*MINUTE+123);assert.equal(program(loaded),50*MINUTE+123);
  assert.equal(loaded.summary().today.focusMs,20*MINUTE);
});

test('overflow preserves a pinned next commitment and reports the resulting overlap',async t=>{
  const f=await fixture(t);seed(f,{blocks:[
    {id:'focus',title:'First work',type:'writing',minutes:20,startMinute:720},
    {id:'rest',title:'Planned break',type:'break',minutes:5,startMinute:740},
    {id:'next',title:'Fixed meeting',type:'analysis',minutes:20,startMinute:745,activityId:'fixed-meeting'}
  ],activities:[{id:'fixed-meeting',title:'Fixed meeting',category:'work',kind:'work',start:745,duration:20,fixed:true,rhythm:{id:'continuous'}}]});
  await finish(f);await capture(f,10*MINUTE);
  const result=resolve(f,'credit');assert.equal(result.ok,true);
  assert.equal(slot(f,'next').start,745);assert.equal(f.state().planner.days[DAY][0].start,745);
  assert.equal(actualRest(f),10*MINUTE);assert.equal(program(f),50*MINUTE);
  assert.match(result.message,/overlap|fixed/i);
});

test('absence overflow splits at midnight without resuming yesterday or moving the new day',async t=>{
  const start=new Date('2026-12-09T23:30:00').getTime(),tomorrow='2026-12-10';
  const f=await fixture(t,{now:start});seed(f,{blocks:[
    {id:'focus',title:'Late work',type:'writing',minutes:20,startMinute:1410},
    {id:'rest',title:'Planned break',type:'break',minutes:5,startMinute:1430},
    {id:'next',title:'Later work',type:'analysis',minutes:20,startMinute:1435}
  ]});
  f.eval(`(() => {const d=getDay('${tomorrow}');d.blocks=[{...freshBlock({title:'Tomorrow',type:'writing',minutes:20}),id:'tomorrow',startMinute:540}];d.selectedId='tomorrow';save();})()`);
  const nextDay=plain(f.state().days[tomorrow].blocks);
  await finish(f);await capture(f,13*MINUTE);
  assert.equal(info(f).canResume,false);assert.equal(resolve(f,'credit').ok,true);
  assert.equal(actualRest(f,DAY),10*MINUTE);assert.equal(actualRest(f,tomorrow),3*MINUTE);
  assert.equal(f.block('rest',DAY).trackedMs,5*MINUTE);
  assert.equal(ledger(f,DAY).reduce((s,r)=>s+r.durationMs,0),5*MINUTE);
  assert.equal(ledger(f,tomorrow).reduce((s,r)=>s+r.durationMs,0),3*MINUTE);
  assert.deepEqual(f.state().days[tomorrow].blocks,nextDay);
  await rate(f);await turn();assert.equal(f.state().timer,null);
  assert.equal(f.block('focus',DAY).trackedMs,20*MINUTE);
});

test('a return resolved in another tab removes the stale choices and cannot be credited again',async t=>{
  const first=await fixture(t);seed(first);await finish(first);const pending=await capture(first,10*MINUTE);
  const other=await fixture(t,{record:first.w.localStorage.getItem('metron.local.record'),now:first.clock.now});
  await until(()=>inlineReturn(other),'second tab restores the same pending token');
  assert.equal(resolve(other,'credit').ok,true);
  storageEvent(first,other.w.localStorage.getItem('metron.local.record'));
  await until(()=>!inlineReturn(first),'incoming resolution removes the stale choices');
  assert.equal(first.w.ThesisCloud.pending,false);
  assert.equal(resolve(first,'credit',pending.token).ok,false);
  assert.equal(actualRest(first),10*MINUTE);assert.equal(program(first),50*MINUTE);
  assert.equal(first.block('rest').trackedMs,5*MINUTE);assert.equal(first.state().timer,null);
});

test('an existing active timer wins over inconsistent imported or queued return state',async t=>{
  const f=await fixture(t);seed(f);await finish(f);await capture(f,10*MINUTE);
  const incoming=f.state();incoming.timer={date:DAY,blockId:'next',startedAt:f.clock.now,deadline:f.clock.now+20*MINUTE};
  f.w.__returnImport=incoming;
  const normalized=plain(f.eval('normalizeState(window.__returnImport)'));delete f.w.__returnImport;
  assert.deepEqual(normalized.timer,incoming.timer);assert.equal(normalized.focusReturn,null);
  assert.equal(resolve(f,'credit').ok,true);
  assert.equal(info(f).phase,'resume');
  f.eval(`state.timer={date:'${DAY}',blockId:'next',startedAt:Date.now(),deadline:Date.now()+20*60000}`);
  const running=plain(f.state().timer),baseline=program(f),rest=actualRest(f);
  f.eval('resumeFocusReturn()');
  assert.equal(info(f),null,'a conflicting deferred action is removed instead of being replayed later');
  assert.deepEqual(f.state().timer,running);assert.equal(program(f),baseline);assert.equal(actualRest(f),rest);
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

