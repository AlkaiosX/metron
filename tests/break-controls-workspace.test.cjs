'use strict';
/* Break and readiness flows through the real local app scripts.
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

test('a planned break waits indefinitely after Not yet and Yes explicitly starts the next focus block', async t => {
  const f = await fixture(t);
  seed(f, {selectedId:'rest'});
  f.click('#minimalToggle'); f.advance(60000);
  const ready = await readyShown(f);
  assert.equal(ready.kind, 'break');
  assert.equal(ready.sourceId, 'rest');
  assert.equal(ready.completedAt, START+60000);
  assert.equal(f.block('rest').done, true);
  assert.equal(f.block('rest').trackedMs, 60000);
  assert.equal(f.pendingFeedback(), null);
  f.click('#readinessNotYet');
  await until(()=>!f.q('#readinessDialog').open, 'Not yet dismisses the question');
  assert.equal(f.flow().ready.waiting, true);
  assert.equal(f.q('#breakStatusBanner').hidden, false);
  f.advance(2*60*60000);
  assert.equal(f.state().timer, null);
  assert.equal(f.flow().ready.token, ready.token);
  assert.equal(f.summary().today.focusMs, 0);
  f.click('#breakReadyButton');
  assert.equal(f.flow().ready, null);
  assert.equal(f.state().timer.blockId, 'next', 'skip admin and earlier unfinished work');
  assert.equal(f.state().timer.startedAt, START+121*60000);
  assert.equal(f.state().timer.deadline, START+124*60000);
  assert.equal(f.block('admin').trackedMs, 0);
  assert.equal(f.flow().history.length, 0, 'planned breaks do not invent manual break reasons');
});

test('tiny-action readiness starts focus only on Yes and never confirms the habit', async t => {
  const f = await fixture(t);
  seed(f);
  f.click('#startTiny'); f.advance(120000);
  const ready = await readyShown(f);
  assert.equal(ready.kind, 'entry');
  assert.equal(ready.sourceId, 'entry');
  assert.equal(f.state().entryTimer, null);
  assert.equal(f.state().days['2026-12-09'].habit.entryTrackedMs, 120000);
  assert.equal(Boolean(f.state().days['2026-12-09'].habit.confirmedAt), false);
  f.click('#readinessYes');
  assert.equal(f.state().timer.blockId, 'focus');
  assert.equal(f.state().entryTimer, null);
  assert.equal(f.flow().ready, null);
  assert.equal(Boolean(f.state().days['2026-12-09'].habit.confirmedAt), false);
  assert.equal(f.summary().today.entryMs, 120000);
  assert.equal(f.summary().today.focusMs, 0);
});

test('a Quick Add Break uses the same readiness gate even though its block type is relax', async t => {
  const f = await fixture(t);
  seed(f, {blocks:[]});
  f.click('#qpFocusAdd');
  f.change('#qpBlockCategory','relax'); f.change('#qpBlockMinutes',1); f.click('#qpApply');
  const rest = f.state().days['2026-12-09'].blocks[0];
  assert.equal(rest.type, 'relax');
  f.click('#qpFocusAdd'); f.change('#qpBlockMinutes',3); f.click('#qpApply');
  const work = f.state().days['2026-12-09'].blocks.find(b=>b.id!==rest.id);
  f.eval(`selectBlock(${JSON.stringify(rest.id)})`);
  f.click('#minimalToggle'); f.advance(60000);
  await readyShown(f);
  assert.equal(f.flow().ready.sourceId, rest.id);
  assert.equal(f.pendingFeedback(), null);
  f.click('#readinessYes');
  assert.equal(f.state().timer.blockId, work.id);
  assert.equal(f.summary().today.focusMs, 0);
});

test('the real wellness reminder queues readiness and resumes its exact paused focus block', async t => {
  const f=await fixture(t);
  seed(f,{blocks:[{id:'focus',title:'Long focus',type:'writing',minutes:60,startMinute:720},
    {id:'next',title:'Different work',type:'analysis',minutes:3,startMinute:780}]});
  f.eval('state.ui.mode="full";state.ui.remindersEnabled=true;state.ui.reminderInterval=30;state.ui.reminderMinutes=1;state.ui.reminderMovement=true;state.ui.reminderWater=false;getDay().care={anchorMs:0,breakId:null};save();Metron.refresh();');
  f.click('#timerToggle');f.advance(30*60000);
  assert.equal(f.q('#dmReminder').hidden,false);
  f.click('#dmTakeBreak');
  assert.equal(f.state().timer,null);
  assert.equal(f.block('focus').remainingMs,30*60000);
  f.advance(60000);const ready=await readyShown(f);
  assert.equal(ready.kind,'wellness');assert.equal(ready.sourceId,'focus');
  f.click('#readinessNotYet');f.advance(10*60000);
  f.eval('getDay().selectedId="next";renderDaily();');
  f.click('#breakReadyButton');
  assert.equal(f.state().timer.blockId,'focus');
  assert.equal(f.state().timer.deadline-f.state().timer.startedAt,30*60000);
  assert.equal(f.summary().today.focusMs,30*60000);
  assert.equal(f.flow().history.length,0);
});

test('BREAK freezes remaining focus time, keeps six explicit reasons, and resumes the original timer once', async t => {
  const f = await fixture(t);
  seed(f);
  f.click('#minimalToggle'); f.advance(30000);
  const active = await openBreak(f);
  assert.deepEqual(active.resume, {kind:'block',date:'2026-12-09',blockId:'focus'});
  assert.equal(f.block('focus').trackedMs, 30000);
  assert.equal(f.block('focus').remainingMs, 270000);
  const frozen = f.block('focus');
  f.advance(3*60*60000);
  assert.deepEqual(f.block('focus'), frozen);
  assert.equal(f.totals().todayMs, 30000);
  f.click('#breakContinueButton'); await reasonShown(f);
  assert.deepEqual([...f.q('#breakReasonDialog').querySelectorAll('[data-break-reason]')].map(b=>b.dataset.breakReason).sort(),
    ['food','phone','urgent','tired','other','unknown'].sort());
  const before = f.state();
  assert.equal(f.eval(`resumeOpenBreak("invalid-reason",${JSON.stringify(active.token)})`).ok, false);
  assert.equal(f.eval('resumeOpenBreak("food","stale-token")').ok, false);
  assert.deepEqual(f.state(), before);
  f.click(reasonSelector('food'));
  assert.equal(f.flow().active, null);
  assert.equal(f.state().timer.blockId, 'focus');
  assert.equal(f.state().timer.deadline-f.state().timer.startedAt, 270000);
  const resumed = f.state().timer;
  f.click(reasonSelector('food'));
  assert.deepEqual(f.state().timer, resumed);
  assert.equal(f.flow().history.length, 1);
  assert.equal(f.flow().history[0].reason, 'food');
  assert.equal(f.flow().history[0].durationMs, 3*60*60000);
  assert.equal(f.flow().history[0].sourceKind, 'block');
  assert.equal(f.flow().history[0].blockId, 'focus');
  assert.deepEqual(f.saved().data.timer, resumed);
});

test('an entry BREAK preserves its original countdown and cancels the reason dialog back to the break', async t => {
  const f = await fixture(t);
  seed(f);
  f.click('#startTiny'); f.advance(30000);
  const active = await openBreak(f, '#entryBreakButton');
  assert.deepEqual(active.resume, {kind:'entry',date:'2026-12-09'});
  assert.equal(f.state().days['2026-12-09'].habit.remainingMs, 90000);
  f.advance(60000);
  f.click('#entryBreakButton'); await reasonShown(f);
  f.click('#breakReasonCancel');
  assert.equal(f.flow().active.phase, 'resting');
  assert.equal(f.state().entryTimer, null);
  assert.equal(f.flow().history.length, 0);
  f.click('#breakContinueButton'); await reasonShown(f);
  const escape = new f.w.Event('cancel',{cancelable:true});
  f.q('#breakReasonDialog').dispatchEvent(escape);
  assert.equal(escape.defaultPrevented, true);
  assert.equal(f.flow().active.phase, 'resting');
  f.advance(60000);
  await returnFromBreak(f,'urgent');
  assert.equal(f.state().timer, null);
  assert.equal(f.state().entryTimer.deadline-f.state().entryTimer.startedAt, 90000);
  assert.equal(f.flow().history[0].durationMs, 120000);
  assert.equal(f.flow().history[0].sourceKind, 'entry');
  assert.equal(Boolean(f.state().days['2026-12-09'].habit.confirmedAt), false);
});

test('view or selection changes during BREAK cannot redirect the saved resume target', async t => {
  const f = await fixture(t);
  seed(f); f.click('#minimalToggle'); f.advance(30000);
  await openBreak(f);
  f.eval('setView("plan"); selectBlock("next");');
  f.eval('getDay().selectedId="next"; renderDaily();');
  assert.equal(f.flow().active.resume.blockId, 'focus');
  await returnFromBreak(f,'phone');
  assert.equal(f.state().timer.blockId, 'focus');
  assert.equal(f.block('next').trackedMs, 0);
  assert.equal(f.block('next').remainingMs, 180000);
});

test('ordinary Add block waits for BREAK to finish, then adds the kept draft without replacing the resumed timer', async t => {
  const f=await fixture(t);seed(f);f.click('#minimalToggle');f.advance(30000);
  const active=await openBreak(f),before=plain(f.state().days['2026-12-09'].blocks);
  f.click('#qpFocusAdd');f.change('#qpName','Later work');f.click('#qpApply');
  assert.equal(f.state().planner.days['2026-12-09'].length,0,'the moving break projection is not saved as an anchor');
  assert.deepEqual(f.state().days['2026-12-09'].blocks,before);
  assert.equal(f.q('#qpName').value,'Later work','the draft remains available');
  assert.equal(f.state().timer,null);assert.equal(f.state().entryTimer,null);
  assert.equal(f.flow().active.token,active.token);
  assert.equal(f.flow().active.resume.blockId,'focus');
  await returnFromBreak(f,'other');
  assert.equal(f.state().timer.blockId,'focus');
  assert.equal(f.state().timer.deadline-f.state().timer.startedAt,270000);
  f.click('#qpApply');
  if(!f.state().planner.days['2026-12-09'].length)f.click('#qpApply'); // Review the refreshed placement after the break.
  assert.equal(f.state().planner.days['2026-12-09'].length,1);
  assert.equal(f.state().timer.blockId,'focus');
  assert.equal(f.state().timer.deadline-f.state().timer.startedAt,270000);
});

test('returning from BREAK coalesces readiness from a separately completed planned break', async t => {
  const f=await fixture(t);seed(f);f.click('#minimalToggle');f.advance(30000);
  const active=await openBreak(f);
  f.eval('selectBlock("rest")');f.click('#minimalFinish');
  assert.equal(f.block('rest').done,true);
  assert.equal(f.block('rest').trackedMs,0);
  assert.equal(f.flow().active.token,active.token);
  assert.equal(f.flow().ready.sourceId,'rest');
  assert.equal(f.state().timer,null);
  await returnFromBreak(f,'food');
  assert.equal(f.state().timer.blockId,'focus','the manual break keeps its original resume target');
  assert.equal(f.state().timer.deadline-f.state().timer.startedAt,270000);
  assert.equal(f.flow().active,null);
  assert.equal(f.flow().ready,null,'the explicit return also resolves readiness for this pause');
  assert.equal(f.flow().history.length,1);
  await new Promise(resolve=>f.w.requestAnimationFrame(resolve));
  assert.equal(f.q('#readinessDialog').open,false);
  assert.equal(f.block('next').trackedMs,0);
  assert.deepEqual(f.saved().data.timer,f.state().timer);
});

test('all ordinary timer starts stay gated while an open break or Not yet readiness is active', async t => {
  for (const kind of ['active','waiting']) await t.test(kind,async t=>{
    const f = await fixture(t);
    seed(f,{selectedId:kind==='waiting'?'rest':'focus'});
    if(kind==='active') { f.click('#minimalToggle'); f.advance(30000); await openBreak(f); }
    else { f.click('#minimalToggle'); f.advance(60000); await readyShown(f); f.click('#readinessNotYet'); }
    const flow = f.flow();
    f.eval('toggleTimer()');
    f.eval('openEntry(true)');
    f.w.MetronQuickPlan.open({preset:'balanced',minutes:120});f.click('#qpPlacementAfter');
    f.click('#qpApplyStart');
    assert.equal(f.state().timer,null);
    assert.equal(f.state().entryTimer,null);
    assert.equal((f.flow().active||f.flow().ready).token,(flow.active||flow.ready).token);
    assert.equal(f.state().planner.days['2026-12-09'].length,0);
  });
});

test('BREAK at an expired work deadline preserves mandatory completion feedback priority', async t => {
  const f = await fixture(t);
  seed(f); f.click('#minimalToggle');
  f.clock.now += 5*60000;
  f.click('#manualBreakButton');
  await until(()=>f.q('#completionFeedbackDialog').open,'the completed work must be rated before another flow');
  assert.equal(f.pendingFeedback().block.id,'focus');
  assert.equal(f.block('focus').trackedMs,5*60000);
  assert.equal(f.flow().active,null);
  assert.equal(f.flow().ready,null);
  assert.equal(f.state().timer,null);
  f.click('[data-completion-rating="0"]');
  assert.equal(f.pendingFeedback(),null);
  assert.equal(f.state().timer,null);
});

test('reload preserves a manual break and a reason dialog without consuming paused time', async t => {
  const first = await fixture(t);
  seed(first); first.click('#minimalToggle'); first.advance(30000);
  const active=await openBreak(first);
  first.click('#breakContinueButton'); await reasonShown(first);
  const restored=await fixture(t,{record:first.w.localStorage.getItem('metron.local.record'),now:first.clock.now+600000});
  await reasonShown(restored);
  assert.equal(restored.flow().active.token,active.token);
  assert.equal(restored.block('focus').remainingMs,270000);
  assert.equal(restored.block('focus').trackedMs,30000);
  assert.equal(restored.state().timer,null);
  restored.click(reasonSelector('tired'));
  assert.equal(restored.state().timer.blockId,'focus');
  assert.equal(restored.state().timer.deadline-restored.state().timer.startedAt,270000);
  assert.equal(restored.flow().history[0].durationMs,600000);
});

test('Not yet survives reload without reopening a countdown or starting work', async t => {
  const first=await fixture(t);
  seed(first,{selectedId:'rest'}); first.click('#minimalToggle'); first.advance(60000);
  const ready=await readyShown(first); first.click('#readinessNotYet');
  const restored=await fixture(t,{record:first.w.localStorage.getItem('metron.local.record'),now:first.clock.now+2*60*60000});
  assert.equal(restored.flow().ready.token,ready.token);
  assert.equal(restored.flow().ready.waiting,true);
  assert.equal(restored.q('#readinessDialog').open,false);
  assert.equal(restored.q('#breakStatusBanner').hidden,false);
  assert.equal(restored.state().timer,null);
  restored.click('#breakReadyButton');
  assert.equal(restored.state().timer.blockId,'next');
});

test('startup recovers newly expired rest timers but never prompts for old completed history', async t => {
  for (const kind of ['break','entry']) await t.test(kind,async t=>{
    const first=await fixture(t);
    seed(first,{selectedId:kind==='break'?'rest':'focus'});
    first.click(kind==='break'?'#minimalToggle':'#startTiny');
    const restored=await fixture(t,{record:first.w.localStorage.getItem('metron.local.record'),now:START+180000});
    await readyShown(restored);
    assert.equal(restored.flow().ready.kind,kind);
    assert.equal(restored.state().timer,null);assert.equal(restored.state().entryTimer,null);
  });
  await t.test('legacy history',async t=>{
    const first=await fixture(t);
    seed(first,{blocks:[{id:'old-break',title:'Old break',type:'break',minutes:5,done:true,remainingMs:0,trackedMs:300000,completedAt:START-600000,startMinute:600}]});
    first.eval('getDay().habit.remainingMs=0; getDay().habit.entryTrackedMs=120000; save();');
    const restored=await fixture(t,{record:first.w.localStorage.getItem('metron.local.record')});
    assert.equal(restored.flow().ready,null);
    assert.equal(restored.flow().active,null);
    assert.equal(restored.q('#readinessDialog').open,false);
  });
});

test('cross-midnight or removed resume targets end the break safely without starting another block', async t => {
  for(const situation of ['midnight','removed']) await t.test(situation,async t=>{
    const now=situation==='midnight'?new Date('2026-12-09T23:59:30').getTime():START;
    const f=await fixture(t,{now});seed(f);
    f.click('#minimalToggle'); f.advance(15000); await openBreak(f);
    if(situation==='midnight')f.advance(60000);
    else f.eval('getDay().blocks=getDay().blocks.filter(b=>b.id!=="focus"); save(); renderDaily();');
    await returnFromBreak(f,'other');
    assert.equal(f.flow().active,null);
    assert.equal(f.flow().history.length,1);
    assert.equal(f.state().timer,null);
    assert.equal(f.state().entryTimer,null);
    assert.equal(f.block('next').trackedMs,0);
  });
});

test('failed end/readiness saves remain pending and never start an unsaved timer', async t => {
  for(const flow of ['active','ready']) await t.test(flow,async t=>{
    const f=await fixture(t); seed(f,{selectedId:flow==='ready'?'rest':'focus'});
    f.click('#minimalToggle'); f.advance(flow==='ready'?60000:30000);
    let token;
    if(flow==='active'){await openBreak(f);f.click('#breakContinueButton');token=(await reasonShown(f)).token;}
    else token=(await readyShown(f)).token;
    const record=f.w.localStorage.getItem('metron.local.record');
    f.storage.fail=true;
    const result=flow==='active'?f.eval(`resumeOpenBreak("food",${JSON.stringify(token)})`):f.eval(`resolveReadiness(true,${JSON.stringify(token)})`);
    assert.equal(result.ok,false);
    assert.equal(f.state().timer,null);assert.equal(f.state().entryTimer,null);
    assert.equal((f.flow().active||f.flow().ready).token,token);
    assert.equal(f.flow().history.length,0);
    assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
    f.storage.fail=false;
    f.click('#cloudOpen');f.click('#cloudRetry');f.click('#cloudClose');
    assert.equal(f.w.ThesisCloud.pending,false);
    if(flow==='active')await reasonShown(f);else await readyShown(f);
    if(flow==='active')f.click(reasonSelector('food'));else f.click('#readinessYes');
    assert.ok(f.state().timer,'a recovered pending choice starts its saved target');
    assert.equal(f.state().timer.blockId,flow==='active'?'focus':'next');
    assert.deepEqual(f.saved().data.timer,f.state().timer);
  });
});

test('BREAK still pauses safely when its first save fails and recovery preserves the frozen countdown', async t => {
  const f=await fixture(t);seed(f);f.click('#minimalToggle');f.advance(30000);
  const record=f.w.localStorage.getItem('metron.local.record');
  f.storage.fail=true;
  const active=await openBreak(f);
  assert.equal(f.block('focus').trackedMs,30000);
  assert.equal(f.block('focus').remainingMs,270000);
  assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
  assert.equal(f.w.ThesisCloud.pending,true);
  assert.ok(f.q('#breakBannerError').textContent.trim());
  f.advance(120000);
  assert.equal(f.block('focus').trackedMs,30000);
  assert.equal(f.state().timer,null);
  f.storage.fail=false;
  f.click('#breakBannerRecovery');f.click('#cloudRetry');f.click('#cloudClose');
  assert.equal(f.w.ThesisCloud.pending,false);
  assert.equal(f.saved().data.breakFlow.active.token,active.token);
  assert.equal(f.saved().data.timer,null);
  await returnFromBreak(f,'unknown');
  assert.equal(f.state().timer.blockId,'focus');
  assert.equal(f.state().timer.deadline-f.state().timer.startedAt,270000);
});

test('a real local-save conflict prevents ending a break or resuming work', async t => {
  const f=await fixture(t);seed(f);f.click('#minimalToggle');f.advance(30000);
  const active=await openBreak(f);f.click('#breakContinueButton');await reasonShown(f);
  f.q('#dataDialog').showModal();
  const current=f.saved(),other=plain(current);other.revision++;
  other.data.days['2026-12-09'].deliverable='Other tab edit';
  storageEvent(f,JSON.stringify(other));
  assert.equal(f.w.ThesisCloud.pending,true);
  const before=f.state();f.click(reasonSelector('phone'));
  assert.deepEqual(f.state(),before);
  assert.equal(f.flow().active.token,active.token);
  assert.equal(f.state().timer,null);
  assert.ok(f.q('#breakReasonError').textContent.trim());
});

test('cross-tab break transitions close stale dialogs and subsequent timer changes still persist', async t => {
  const first=await fixture(t);seed(first);first.click('#minimalToggle');first.advance(30000);
  const other=await fixture(t,{record:first.w.localStorage.getItem('metron.local.record'),now:first.clock.now});
  const active=await openBreak(other);
  storageEvent(first,other.w.localStorage.getItem('metron.local.record'));
  assert.equal(first.flow().active.token,active.token);
  assert.equal(first.state().timer,null);
  assert.equal(first.w.ThesisCloud.pending,false);
  first.advance(120000);
  first.click('#breakContinueButton');await reasonShown(first);
  other.clock.now=first.clock.now;
  storageEvent(other,first.w.localStorage.getItem('metron.local.record'));
  await reasonShown(other);other.click(reasonSelector('phone'));
  const incoming=other.w.localStorage.getItem('metron.local.record');
  storageEvent(first,incoming);
  await until(()=>!first.q('#breakReasonDialog').open,'an incoming completed break must close the old reason modal');
  assert.equal(first.flow().active,null);
  assert.equal(first.flow().history.length,1);
  assert.equal(first.state().timer.blockId,'focus');
  assert.equal(first.w.ThesisCloud.pending,false);
  first.click('#minimalToggle');first.clock.now+=15000;first.click('#minimalToggle');
  assert.equal(first.state().timer.blockId,'focus');
  assert.deepEqual(first.saved().data.timer,first.state().timer);
  assert.ok(first.saved().revision>JSON.parse(incoming).revision);
  assert.equal(first.flow().history.length,1);
});

test('export settles expired break and entry timers only in the backup target', async t => {
  for(const kind of ['break','entry'])await t.test(kind,async t=>{
    const f=await fixture(t);seed(f,{selectedId:kind==='break'?'rest':'focus'});
    f.click(kind==='break'?'#minimalToggle':'#startTiny');
    f.clock.now+=180000;
    const before=f.state(),record=f.w.localStorage.getItem('metron.local.record');
    f.eval('exportWorkspace()');
    assert.deepEqual(f.state(),before,'settling the export must not queue live readiness');
    assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
    const backup=await readDownload(f);
    assert.equal(backup.breakFlow.ready.kind,kind);
    assert.equal(backup.timer,null);assert.equal(backup.entryTimer,null);
    f.w.__backup=backup;
    const normalized=plain(f.eval('normalizeState(window.__backup)'));
    delete f.w.__backup;
    assert.equal(normalized.breakFlow.ready.token,backup.breakFlow.ready.token);
  });
});

test('local break history works with learning off and no reason or break minutes enter Friends summaries', async t => {
  const f=await fixture(t);seed(f);f.click('#minimalToggle');f.advance(30000);
  await openBreak(f);f.advance(180000);await returnFromBreak(f,'phone');
  f.advance(20000);
  const history=f.flow().history;
  assert.equal(history.length,1);assert.equal(history[0].durationMs,180000);
  assert.equal(history[0].reason,'phone');
  assert.equal(f.state().assistant.consent.enabled,false);
  assert.deepEqual(f.state().assistant.feedback,[]);
  assert.equal(f.summary().today.focusMs,30000);
  assert.equal(f.totals().todayMs,50000);
  for(const key of ['reason','history','breakFlow','breakHistory','durationMs'])assert.equal(JSON.stringify(f.summary()).includes('"'+key+'"'),false);
  assert.equal(f.w.MetronFriends.snapshot().phase,'idle');
  f.click('#dmModeSwitch');f.click('#dmConfirmMode');
  await until(()=>f.q('#aiDockHistory'),'full mode exposes its feedback history control');
  f.click('#aiDockHistory');
  await until(()=>f.q(`[data-break-delete="${history[0].token}"]`),'the local history shows the recorded reason');
  assert.match(f.q('#aiBody').textContent,/Break check-ins/);
  assert.match(f.q('#aiBody').textContent,/Phone|phone/);
  f.click('[data-ai-tab="privacy"]');f.click('#aiExportLearning');
  const exported=await readDownload(f);
  assert.deepEqual(exported.breakHistory,history,'planner-data export includes local break records');
  f.click('[data-ai-tab="history"]');
  f.click(`[data-break-delete="${history[0].token}"]`);f.click('#confirmAccept');
  await until(()=>f.flow().history.length===0,'the user can delete a local break record');
  assert.equal(f.totals().todayMs,50000);
});

test('break-history normalization enforces the 500-record limit and 180-day retention', async t => {
  const f=await fixture(t);seed(f);
  const rows=Array.from({length:505},(_,i)=>({token:'history-'+i,date:'2026-12-09',startedAt:START-(506-i)*1000,
    endedAt:START-(506-i)*1000+100,durationMs:100,reason:'other',sourceKind:'none',blockId:''}));
  const oldDate=new Date(START-181*86400000);
  const date=oldDate.toISOString().slice(0,10);
  const data=f.state();data.breakFlow.history=rows;f.w.__historyFixture=data;
  const normalized=plain(f.eval('normalizeState(window.__historyFixture)'));delete f.w.__historyFixture;
  assert.equal(normalized.breakFlow.history.length,500);
  assert.equal(new Set(normalized.breakFlow.history.map(row=>row.token)).size,500);
  data.breakFlow.history=[rows[0],{token:'too-old',date,startedAt:oldDate.getTime(),endedAt:oldDate.getTime()+100,
    durationMs:100,reason:'food',sourceKind:'none',blockId:''}];
  f.w.__historyFixture=data;
  const retained=plain(f.eval('normalizeState(window.__historyFixture)'));delete f.w.__historyFixture;
  assert.equal(retained.breakFlow.history.length,1);
  assert.equal(retained.breakFlow.history[0].token,rows[0].token);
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

