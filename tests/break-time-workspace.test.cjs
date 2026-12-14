'use strict';
/* Actual break time through the real local app scripts.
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
  f.w.__breakSeed = options;
  f.eval(`(() => {
    const s = window.__breakSeed;
    currentDate = s.date || dateKey();
    const d = getDay();
    d.blocks = (s.blocks || [
      {id:'focus',title:'First focus',type:'writing',minutes:5,startMinute:720},
      {id:'rest',title:'Planned break',type:'break',minutes:1,startMinute:725},
      {id:'admin',title:'Admin',type:'admin',minutes:1,startMinute:726},
      {id:'next',title:'Next focus',type:'analysis',minutes:3,startMinute:727}
    ]).map((b,index)=>({...freshBlock({title:'Existing '+index,type:'writing',minutes:5,...b}),...b}));
    d.selectedId = s.selectedId || d.blocks[0]?.id || null;
    state.timer = null; state.entryTimer = null;
    state.breakFlow = {active:null,ready:null,history:[]};
    state.assistant = MetronPlannerEngine.normalize({consent:{enabled:s.learning===true,updatedAt:Date.now()}});
    state.planner.days[currentDate] = s.activities || [];
    save(); renderDaily(); window.MetronUX.refresh(); window.MetronBreakControls.changed();
    delete window.__breakSeed;
  })()`);
}

const reasonSelector = value => `[data-break-reason="${value}"]`;
async function readyShown(f) {
  await until(()=>f.q('#readinessDialog')?.open, 'the completed break must ask whether the user is ready');
  assert.ok(f.flow().ready);
  assert.equal(f.state().timer, null);
  return f.flow().ready;
}
async function reasonShown(f) {
  await until(()=>f.q('#breakReasonDialog')?.open, 'Continue must ask for one break reason');
  assert.equal(f.flow().active.phase, 'reason');
  return f.flow().active;
}
async function openBreak(f, button = '#manualBreakButton') {
  f.click(button);
  await until(()=>f.flow().active?.phase === 'resting', 'BREAK must establish an open-ended pause');
  assert.equal(f.state().timer, null);
  assert.equal(f.state().entryTimer, null);
  return f.flow().active;
}
async function returnFromBreak(f, reason='food') {
  f.click('#breakContinueButton'); await reasonShown(f);
  f.click(reasonSelector(reason));
  if(reason==='other')f.click('#breakOtherContinue');
  await until(()=>!f.flow().active, 'one valid reason must end the open break');
}
function storageEvent(f, record) {
  const oldValue = f.w.localStorage.getItem('metron.local.record');
  f.w.localStorage.setItem('metron.local.record', record);
  f.w.dispatchEvent(new f.w.StorageEvent('storage', {key:'metron.local.record',oldValue,newValue:record,
    storageArea:f.w.localStorage,url:BASE}));
}
async function readDownload(f, index=f.downloads.length-1) {
  assert.ok(f.downloads[index], 'the real export handler created a Blob');
  const text = await new Promise((resolve,reject)=>{
    const reader = new f.w.FileReader(); reader.onload=()=>resolve(reader.result); reader.onerror=reject;
    reader.readAsText(f.downloads[index]);
  });
  return JSON.parse(text);
}


const standardBlocks = () => [
  {id:'focus',title:'First focus',type:'writing',minutes:20,startMinute:720},
  {id:'rest',title:'Planned break',type:'break',minutes:10,startMinute:740},
  {id:'next',title:'Next focus',type:'analysis',minutes:20,startMinute:750}
];
const slots = (f,date=DAY) => plain(f.eval(`scheduleSlots(state.days[${JSON.stringify(date)}],${JSON.stringify(date)})`));
const slot = (f,id,date=DAY) => slots(f,date).find(s=>s.id===id);
const metric = (f,name,date=DAY) => f.eval(`${name}(state.days[${JSON.stringify(date)}],${JSON.stringify(date)})`);
const program = (f,date=DAY) => metric(f,'programDurationMs',date);
const rest = (f,date=DAY) => metric(f,'programBreakMs',date);
const actualRest = (f,date=DAY) => metric(f,'actualBreakTimeMs',date);
const ledger = (f,date=DAY) => f.state().days[date]?.breakLog || [];
const extra = (f,id,date=DAY) => f.eval(`blockExtraBreakMs(state.days[${JSON.stringify(date)}],state.days[${JSON.stringify(date)}].blocks.find(b=>b.id===${JSON.stringify(id)}),${JSON.stringify(date)})`);
async function extendScheduled(f, minutes=7) {
  f.click('#minimalToggle');f.advance(10*MINUTE);const ready=await readyShown(f);
  f.click('#readinessNotYet');await until(()=>f.flow().ready?.waiting,'Not yet starts the extension');
  f.advance(minutes*MINUTE);return ready;
}
async function recover(f) {f.storage.fail=false;f.click('#cloudOpen');f.click('#cloudRetry');f.click('#cloudClose');await until(()=>!f.w.ThesisCloud.pending,'local recovery succeeds');}

// Both totals and schedule are checked: elapsed rest is never focused work.
test('manual BREAK projects exact elapsed rest, then commits it once and resumes the unchanged focus countdown',async t=>{
  const f=await fixture(t);seed(f,{blocks:standardBlocks()});
  const baseline=program(f),guide=f.eval('timeGuideMs(getDay(),currentDate)');
  assert.equal(baseline,50*MINUTE);assert.equal(rest(f),10*MINUTE);
  f.click('#minimalToggle');f.advance(MINUTE);const active=await openBreak(f);
  const saved=f.w.localStorage.getItem('metron.local.record');f.advance(7*MINUTE+123);
  assert.equal(program(f),baseline+7*MINUTE+123);assert.equal(rest(f),17*MINUTE+123);
  assert.equal(actualRest(f),7*MINUTE+123);assert.equal(extra(f,'focus'),7*MINUTE+123);
  assert.equal(ledger(f).length,0,'a live projection does not append repeatedly');
  assert.equal(f.w.localStorage.getItem('metron.local.record'),saved,'display ticks do not write hypothetical records');
  assert.equal(slot(f,'focus').start,720);assert.equal(slot(f,'focus').end,748);
  assert.equal(slot(f,'rest').start,748);assert.equal(slot(f,'next').start,758);
  assert.equal(f.summary().today.focusMs,MINUTE);assert.equal(f.eval('timeGuideMs(getDay(),currentDate)'),guide);
  await returnFromBreak(f);
  assert.equal(ledger(f).length,1);assert.equal(ledger(f)[0].eventToken,active.token);
  assert.equal(ledger(f)[0].durationMs,7*MINUTE+123);assert.equal(ledger(f)[0].kind,'manual');
  assert.equal(f.block('focus').minutes,20);assert.equal(f.block('focus').breakExtraMs,7*MINUTE+123);
  assert.equal(f.block('focus').remainingMs,19*MINUTE);assert.equal(f.state().timer.deadline-f.clock.now,19*MINUTE);
  assert.equal(program(f),baseline+7*MINUTE+123);assert.equal(slot(f,'next').start,758);
  const after=plain(f.state().days[DAY]);
  assert.equal(f.eval(`resumeOpenBreak('food',${JSON.stringify(active.token)})`).ok,false);
  assert.deepEqual(f.state().days[DAY],after,'a stale repeated return cannot add the same rest again');
  const summary=JSON.stringify(f.summary());assert.equal(summary.includes('breakLog'),false);assert.equal(summary.includes('food'),false);
});

test('subminute pauses retain exact milliseconds and round only the aggregate slot extension',async t=>{
  const f=await fixture(t);seed(f,{blocks:standardBlocks()});f.click('#minimalToggle');f.advance(MINUTE);
  const base=program(f);let total=0;
  for(const elapsed of [10000,20000,30000,1001]){
    await openBreak(f);f.advance(elapsed);await returnFromBreak(f);total+=elapsed;
    assert.equal(program(f),base+total);assert.equal(extra(f,'focus'),total);
    assert.equal(slot(f,'next').start,750+Math.ceil(total/MINUTE));
    assert.equal(f.summary().today.focusMs,MINUTE);
  }
  assert.equal(ledger(f).length,4);assert.equal(f.block('focus').minutes,20);
});

test('a scheduled ten-minute break plus seven-minute Not yet extension becomes seventeen without changing its default',async t=>{
  const f=await fixture(t);seed(f,{blocks:standardBlocks(),selectedId:'rest'});
  const base=program(f);const ready=await extendScheduled(f);
  assert.equal(f.block('rest').minutes,10);assert.equal(f.block('rest').trackedMs,10*MINUTE);
  assert.equal(extra(f,'rest'),7*MINUTE);assert.equal(actualRest(f),17*MINUTE);
  assert.equal(rest(f),17*MINUTE);assert.equal(program(f),base+7*MINUTE);
  assert.equal(slot(f,'rest').start,740);assert.equal(slot(f,'rest').end,757);assert.equal(slot(f,'next').start,757);
  assert.equal(f.state().timer,null);assert.equal(f.summary().today.focusMs,0);
  f.click('#breakReadyButton');
  assert.equal(f.flow().ready,null);assert.equal(f.state().timer.blockId,'next');
  assert.equal(ledger(f).length,1);assert.equal(ledger(f)[0].eventToken,ready.token);assert.equal(ledger(f)[0].kind,'extension');
  assert.equal(f.block('rest').breakExtraMs,7*MINUTE);assert.equal(f.block('rest').minutes,10);
  assert.equal(f.eval("blockProgramMs(getDay(),getDay().blocks.find(b=>b.id==='rest'),currentDate)"),17*MINUTE);
  assert.equal(f.state().timer.deadline-f.clock.now,20*MINUTE);assert.equal(program(f),base+7*MINUTE);
  assert.equal(f.eval(`resolveReadiness(true,${JSON.stringify(ready.token)})`).ok,false);assert.equal(ledger(f).length,1);
});

test('a delayed direct readiness Yes and tiny-start Not yet do not invent a scheduled-break extension',async t=>{
  for(const kind of ['direct Yes','tiny start'])await t.test(kind,async t=>{
    const f=await fixture(t);seed(f,{blocks:standardBlocks(),selectedId:kind==='direct Yes'?'rest':'focus'});const base=program(f);
    if(kind==='direct Yes'){
      f.click('#minimalToggle');f.advance(10*MINUTE);await readyShown(f);f.advance(7*MINUTE);f.click('#readinessYes');
      assert.equal(actualRest(f),10*MINUTE);
    }else{
      f.eval('openEntry(true)');f.advance(2*MINUTE);await readyShown(f);f.click('#readinessNotYet');f.advance(7*MINUTE);f.click('#breakReadyButton');
      assert.equal(actualRest(f),0);
    }
    assert.equal(program(f),base);assert.equal(ledger(f).length,0);assert.equal(slot(f,'next').start,750);
  });
});


test('live and committed break time survive reload, normalized backup and actual restore without double counting',async t=>{
  const f=await fixture(t);seed(f,{blocks:standardBlocks()});f.click('#minimalToggle');f.advance(MINUTE);await openBreak(f);f.advance(7*MINUTE+123);
  const expected=program(f),expectedRest=actualRest(f);
  const reloaded=await fixture(t,{record:f.w.localStorage.getItem('metron.local.record'),now:f.clock.now});
  assert.equal(program(reloaded),expected);assert.equal(actualRest(reloaded),expectedRest);assert.equal(ledger(reloaded).length,0);
  await returnFromBreak(reloaded);reloaded.eval('pauseTimer(true)');
  const committed=await fixture(t,{record:reloaded.w.localStorage.getItem('metron.local.record'),now:f.clock.now});
  assert.equal(program(committed),expected);assert.equal(actualRest(committed),expectedRest);assert.equal(ledger(committed).length,1);
  assert.equal(slot(committed,'next').start,758);assert.equal(committed.block('focus').breakExtraMs,7*MINUTE+123);
  committed.eval('exportWorkspace()');const backup=await readDownload(committed);
  committed.w.__breakBackup=backup;
  const once=plain(committed.eval('normalizeState(window.__breakBackup)'));
  committed.w.__breakBackup=once;const twice=plain(committed.eval('normalizeState(window.__breakBackup)'));delete committed.w.__breakBackup;
  assert.deepEqual(twice.days[DAY].breakLog,once.days[DAY].breakLog);assert.deepEqual(twice.days[DAY].blocks,once.days[DAY].blocks);
  const target=await fixture(t,{now:f.clock.now});seed(target,{blocks:standardBlocks()});target.w.__breakBackup=JSON.stringify(backup);
  const restore=target.eval('importWorkspace({target:{files:[{size:window.__breakBackup.length,text:async()=>window.__breakBackup}],value:"break-time.json"}})');
  await until(()=>target.q('#confirmDialog').open,'restore asks before replacing workspace');
  // Simulate the first reminder tick on a fresh day while restore is awaiting confirmation.
  target.w.Metron.tick();
  target.click('#confirmAccept');await restore;
  assert.equal(program(target),expected);assert.equal(actualRest(target),expectedRest);assert.equal(ledger(target).length,1);
  assert.equal(target.state().timer,null);assert.equal(target.block('focus').trackedMs,MINUTE);assert.equal(target.summary().today.focusMs,MINUTE);
});

test('a waiting scheduled extension survives reload and is committed only once on explicit return',async t=>{
  const f=await fixture(t);seed(f,{blocks:standardBlocks(),selectedId:'rest'});const ready=await extendScheduled(f);
  const loaded=await fixture(t,{record:f.w.localStorage.getItem('metron.local.record'),now:f.clock.now});
  assert.equal(loaded.flow().ready.token,ready.token);assert.equal(loaded.flow().ready.waiting,true);
  assert.equal(rest(loaded),17*MINUTE);assert.equal(actualRest(loaded),17*MINUTE);assert.equal(ledger(loaded).length,0);
  assert.equal(slot(loaded,'next').start,757);loaded.click('#breakReadyButton');
  assert.equal(ledger(loaded).length,1);assert.equal(rest(loaded),17*MINUTE);assert.equal(loaded.block('rest').minutes,10);
  assert.equal(loaded.state().timer.blockId,'next');assert.equal(loaded.summary().today.focusMs,0);
});

test('failed and blocked break returns roll back the entire schedule and ledger before an explicit recovery',async t=>{
  for(const kind of ['manual','extension'])await t.test(kind,async t=>{
    const f=await fixture(t);seed(f,{blocks:standardBlocks(),selectedId:kind==='extension'?'rest':'focus'});let token;
    if(kind==='manual'){
      f.click('#minimalToggle');f.advance(MINUTE);await openBreak(f);f.advance(7*MINUTE);
      f.click('#breakContinueButton');token=(await reasonShown(f)).token;
    }else token=(await extendScheduled(f)).token;
    const before=f.state(),beforeSlots=slots(f),expected=program(f),record=f.w.localStorage.getItem('metron.local.record');
    const attempt=()=>f.eval(kind==='manual'?`resumeOpenBreak('food',${JSON.stringify(token)})`:`resolveReadiness(true,${JSON.stringify(token)})`);
    f.storage.fail=true;assert.equal(attempt().ok,false);
    assert.deepEqual(f.state(),before,'failed return restores block fields, anchors, ledger and pending state');
    assert.deepEqual(slots(f),beforeSlots);assert.equal(program(f),expected);
    assert.equal(f.w.localStorage.getItem('metron.local.record'),record);assert.equal(f.state().timer,null);assert.equal(ledger(f).length,0);
    assert.equal(attempt().ok,false);assert.deepEqual(f.state(),before);
    await recover(f);assert.equal(attempt().ok,true);
    assert.equal(ledger(f).length,1);assert.equal(program(f),expected);assert.ok(f.state().timer);
    assert.equal(f.block(kind==='manual'?'focus':'rest').breakExtraMs,7*MINUTE);
  });
});

test('a pinned appointment absorbs a shift without moving its anchor or rewriting already started work',async t=>{
  const blocks=[
    {id:'earlier',title:'Earlier focus',type:'writing',minutes:10,startMinute:700,done:true,remainingMs:0,trackedMs:10*MINUTE,completedAt:START-10*MINUTE,lockedSlot:{start:700,end:710}},
    {id:'focus',title:'Current focus',type:'writing',minutes:5,startMinute:720},
    {id:'move',title:'Next work',type:'analysis',minutes:5,startMinute:725},
    {id:'fixed',title:'Pinned call',type:'admin',minutes:10,startMinute:750,activityId:'appointment'},
    {id:'after',title:'After call',type:'reading',minutes:10,startMinute:760}
  ];
  const f=await fixture(t);seed(f,{blocks,selectedId:'focus',activities:[{id:'appointment',title:'Pinned call',category:'life',kind:'other',start:750,duration:10,fixed:true,rhythm:{id:'continuous'}}]});
  const oldEarlier=plain(f.block('earlier'));f.click('#minimalToggle');f.advance(MINUTE);await openBreak(f);f.advance(7*MINUTE);
  assert.equal(slot(f,'focus').start,720);assert.equal(slot(f,'move').start,732);assert.equal(slot(f,'fixed').start,750);assert.equal(slot(f,'after').start,760);
  await returnFromBreak(f);
  assert.deepEqual(f.block('earlier'),oldEarlier);assert.equal(slot(f,'fixed').start,750);assert.equal(slot(f,'after').start,760);
  assert.equal(f.state().planner.days[DAY][0].start,750);assert.equal(f.summary().today.focusMs,11*MINUTE);
});

test('BREAK during a waiting scheduled extension accounts for one continuous pause without overlapping minutes',async t=>{
  const f=await fixture(t);seed(f,{blocks:standardBlocks(),selectedId:'rest'});const base=program(f);
  await extendScheduled(f,3);assert.equal(rest(f),13*MINUTE);await openBreak(f);f.advance(4*MINUTE);
  assert.equal(program(f),base+7*MINUTE);assert.equal(actualRest(f),17*MINUTE);
  await returnFromBreak(f);
  assert.equal(program(f),base+7*MINUTE);assert.equal(rest(f),17*MINUTE);assert.equal(actualRest(f),17*MINUTE);
  assert.equal(ledger(f).reduce((sum,row)=>sum+row.durationMs,0),7*MINUTE);
  assert.equal(f.state().timer.blockId,'next');assert.equal(f.flow().ready,null);assert.equal(f.block('rest').minutes,10);
});


test('an open BREAK before any focus starts adds waiting time before the block without adding work',async t=>{
  const f=await fixture(t);seed(f,{blocks:standardBlocks()});const base=program(f);await openBreak(f);f.advance(7*MINUTE);
  assert.equal(program(f),base+7*MINUTE);assert.equal(actualRest(f),7*MINUTE);
  assert.equal(slot(f,'focus').start,727);assert.equal(slot(f,'next').start,757);
  await returnFromBreak(f);
  assert.equal(f.block('focus').breakBeforeMs,7*MINUTE);assert.equal(f.block('focus').breakExtraMs||0,0);
  assert.equal(ledger(f)[0].placement,'before');assert.equal(f.block('focus').remainingMs,20*MINUTE);
  assert.equal(f.summary().today.focusMs,0);assert.equal(f.state().timer.blockId,'focus');
});

test('deleting a break reason and erasing planner learning preserve exact recorded break time and its schedule',async t=>{
  const f=await fixture(t);seed(f,{blocks:standardBlocks(),learning:true});f.click('#minimalToggle');f.advance(MINUTE);
  await openBreak(f);f.advance(7*MINUTE);await returnFromBreak(f,'food');f.eval('pauseTimer(true)');
  const expected=program(f),expectedRest=actualRest(f),expectedSlots=slots(f),log=plain(ledger(f)),focus=f.summary().today.focusMs;
  const token=f.flow().history[0].token;f.w.MetronAI.open('history');f.click(`[data-break-delete="${token}"]`);f.click('#confirmAccept');
  await until(()=>!f.flow().history.length,'deleting feedback removes the reason');
  assert.equal(program(f),expected);assert.equal(actualRest(f),expectedRest);assert.deepEqual(ledger(f),log);assert.deepEqual(slots(f),expectedSlots);
  f.w.MetronAI.open('privacy');f.click('#aiEraseLearning');f.click('#confirmAccept');
  await until(()=>!f.state().assistant.consent.enabled,'erasure turns learning off');
  assert.equal(program(f),expected);assert.equal(actualRest(f),expectedRest);assert.deepEqual(ledger(f),log);assert.deepEqual(slots(f),expectedSlots);
  assert.equal(f.summary().today.focusMs,focus);assert.equal(f.block('focus').remainingMs,19*MINUTE);
  assert.equal(JSON.stringify(ledger(f)).includes('food'),false,'timing ledger contains no private break reason');
});

test('recorded break time outlives optional reason retention and duplicate imported event rows cannot inflate it',async t=>{
  const f=await fixture(t);seed(f,{blocks:standardBlocks()});f.click('#minimalToggle');f.advance(MINUTE);await openBreak(f);f.advance(7*MINUTE);await returnFromBreak(f);f.eval('pauseTimer(true)');
  const expected=program(f),expectedRest=actualRest(f),raw=f.state();
  raw.days[DAY].breakLog.push({...raw.days[DAY].breakLog[0]});
  f.clock.now+=181*86400000;f.w.__breakRaw=raw;
  const normalized=plain(f.eval('normalizeState(window.__breakRaw)'));delete f.w.__breakRaw;
  assert.equal(normalized.breakFlow.history.length,0,'optional reasons follow their existing retention');
  assert.equal(normalized.days[DAY].breakLog.length,1,'identical event record is deduplicated');
  f.w.__normalizedBreakState=normalized;
  assert.equal(f.eval(`programDurationMs(window.__normalizedBreakState.days['${DAY}'],'${DAY}',window.__normalizedBreakState)`),expected);
  assert.equal(f.eval(`actualBreakTimeMs(window.__normalizedBreakState.days['${DAY}'],'${DAY}',window.__normalizedBreakState)`),expectedRest);
  delete f.w.__normalizedBreakState;
});

test('a BREAK crossing local midnight is split between dates without moving or starting the new day plan',async t=>{
  const start=new Date('2026-12-09T23:57:00').getTime(),f=await fixture(t,{now:start});
  seed(f,{blocks:[{id:'focus',title:'Late work',type:'writing',minutes:20,startMinute:1437}],selectedId:'focus'});
  f.eval(`(() => {const d=getDay('2026-12-10');d.blocks=[{...freshBlock({title:'Tomorrow',type:'writing',minutes:25}),id:'tomorrow',startMinute:540}];d.selectedId='tomorrow';save();})()`);
  const beforeDayOne=program(f),beforeDayTwo=program(f,'2026-12-10'),tomorrow=plain(f.state().days['2026-12-10'].blocks),tomorrowSlots=slots(f,'2026-12-10');
  f.click('#minimalToggle');f.advance(MINUTE);await openBreak(f);f.advance(5*MINUTE);
  await returnFromBreak(f);
  assert.equal(ledger(f).reduce((sum,row)=>sum+row.durationMs,0),2*MINUTE);
  assert.equal(ledger(f,'2026-12-10').reduce((sum,row)=>sum+row.durationMs,0),3*MINUTE);
  assert.equal(program(f),beforeDayOne+2*MINUTE);assert.equal(program(f,'2026-12-10'),beforeDayTwo+3*MINUTE);
  assert.equal(actualRest(f),2*MINUTE);assert.equal(actualRest(f,'2026-12-10'),3*MINUTE);
  assert.deepEqual(f.state().days['2026-12-10'].blocks,tomorrow);assert.deepEqual(slots(f,'2026-12-10'),tomorrowSlots);
  assert.equal(f.state().timer,null);assert.equal(f.state().entryTimer,null);assert.equal(f.block('focus').trackedMs,MINUTE);
  assert.equal(f.flow().history[0].durationMs,5*MINUTE,'feedback still describes the whole pause');
});




test('calendar totals and append planning include a manual pause in grouped work exactly once',async t=>{
  const f=await fixture(t),blocks=standardBlocks().map(b=>({...b,activityId:'work-window'}));
  seed(f,{blocks,activities:[{id:'work-window',title:'My next hour',category:'work',kind:'work',start:720,duration:50,fixed:false,rhythm:{id:'continuous'},workType:'writing'}]});
  f.click('#minimalToggle');f.advance(MINUTE);await openBreak(f);f.advance(7*MINUTE);await returnFromBreak(f);
  f.eval('state.ui.mode="full";setView("plan");MetronUX.refresh();Metron.refresh();');
  await until(()=>f.q('#uxCalendarSummary').textContent.includes('57m'),'Plan displays the updated program total');
  assert.match(f.q('#uxCalendarSummary').textContent,/17m/);
  await until(()=>f.q('#dmPlannedSummary').textContent.includes('57m program'),'Full calendar displays the updated program total');
  const entries=plain(f.w.MetronUX.entries()),group=entries.find(x=>x.id==='work-window');
  assert.equal(group.start,720);assert.equal(group.end,777);assert.equal(entries.filter(x=>x.recorded).length,1);
  assert.equal(program(f),57*MINUTE);assert.equal(f.summary().today.focusMs,MINUTE);
  f.click('#qpFocusPlan');f.click('#qpPlacementAfter');
  assert.equal(f.w.MetronQuickPlan.snapshot().preview.activity.start,777,'After my plan starts after its added break');
});

test('the readiness and calendar detail show a planned break plus its extension as one total',async t=>{
  const f=await fixture(t);seed(f,{blocks:standardBlocks(),selectedId:'rest'});await extendScheduled(f);
  await until(()=>f.q('#breakBannerHint').textContent.includes('17:00'),'live banner shows total elapsed rest');
  assert.match(f.q('#breakBannerHint').textContent,/10m planned/);assert.match(f.q('#breakBannerHint').textContent,/07:00 extra/);
  f.click('#breakReadyButton');f.eval('setView("plan");MetronUX.refresh();');
  await until(()=>f.q('[data-ux-event="rest"]'),'the extended rest remains on the calendar');
  f.click('[data-ux-event="rest"]');
  assert.match(f.q('#uxBlockDetails').textContent,/17m/);assert.match(f.q('.ux-break-duration-detail').textContent,/10m planned \+ 7m extra/);
  assert.equal(f.block('rest').minutes,10);assert.equal(f.summary().today.focusMs,0);
});

test('structural edits during BREAK wait for its return and then save the adjusted schedule only once',async t=>{
  for(const kind of ['single block','unstarted group'])await t.test(kind,async t=>{
    const f=await fixture(t),blocks=standardBlocks(),activities=[];
    if(kind==='unstarted group'){
      blocks[2].activityId='future';activities.push({id:'future',title:'Future work',category:'work',kind:'work',start:750,duration:20,fixed:false,rhythm:{id:'continuous'},workType:'analysis'});
    }
    seed(f,{blocks,activities});const baseline=program(f);f.click('#minimalToggle');f.advance(MINUTE);await openBreak(f);f.advance(7*MINUTE);
    if(kind==='single block'){f.eval('openBlock("next")');f.input('#blockTitle','Revised future work');}
    else{f.w.Metron.openActivity('future');f.input('#dmActivityName','Revised future work');}
    const beforeBlocks=plain(f.state().days[DAY].blocks),beforeActivities=plain(f.state().planner.days[DAY]),beforeLedger=plain(ledger(f));
    const form=kind==='single block'?'#blockForm':'#dmActivityForm';f.submit(form);await turn();
    assert.deepEqual(f.state().days[DAY].blocks,beforeBlocks,'pending calendar projection is not saved into anchors');
    assert.deepEqual(f.state().planner.days[DAY],beforeActivities);assert.deepEqual(ledger(f),beforeLedger);
    assert.equal(f.state().timer,null);assert.equal(program(f),baseline+7*MINUTE);
    await reasonShown(f);f.click('[data-break-reason="food"]');await until(()=>!f.flow().active,'finish the break before retrying the structural edit');
    assert.equal(ledger(f).length,1);f.submit(form);await turn();
    const next=f.state().days[DAY].blocks.find(b=>kind==='single block'?b.id==='next':b.activityId==='future');
    assert.equal(next.title,'Revised future work');assert.equal(slot(f,next.id).start,757);assert.equal(slot(f,next.id).end,777);
    assert.equal(program(f),baseline+7*MINUTE);assert.equal(ledger(f).length,1);assert.equal(f.summary().today.focusMs,MINUTE);
  });
});

test('an unrelated future day can be planned while today’s BREAK keeps its original pause',async t=>{
  const f=await fixture(t);seed(f,{blocks:standardBlocks()});f.click('#minimalToggle');f.advance(MINUTE);const active=await openBreak(f);f.advance(7*MINUTE);
  const today=plain(f.state().days[DAY].blocks);
  f.eval(`(() => {const d=getDay('2026-12-10');d.blocks=[];d.selectedId=null;state.planner.days['2026-12-10']=[];setDate('2026-12-10');})()`);
  f.click('#qpFocusAdd');f.change('#qpName','Tomorrow’s work');f.click('#qpApply');
  assert.equal(f.state().planner.days['2026-12-10'].length,1);assert.equal(f.flow().active.token,active.token);
  assert.deepEqual(f.state().days[DAY].blocks,today);assert.equal(f.state().timer,null);assert.equal(ledger(f).length,0);
  f.eval(`setDate('${DAY}')`);await returnFromBreak(f);
  assert.equal(ledger(f).length,1);assert.equal(f.state().timer.blockId,'focus');assert.equal(f.block('focus').remainingMs,19*MINUTE);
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

