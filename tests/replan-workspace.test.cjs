'use strict';
/* Immediate replanning through the real local app scripts.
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
const START = new Date('2026-12-09T10:37:42.125').getTime();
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


const TODAY = '2026-12-09';
const unavailable = node => node.hidden || node.disabled || !!node.closest('[hidden]');

function seed(f, options={}) {
  f.w.__replanSeed=options;
  f.eval(`(() => {
    const s=window.__replanSeed;
    currentDate=s.date||dateKey();
    const day=getDay();
    const parent=MetronCore.activity({id:'old-plan',title:'Yesterday’s proposed day',category:'work',
      start:540,duration:480,rhythm:{id:'balanced'},workType:'writing',plannerSource:'quick'});
    day.blocks=MetronCore.segments(parent).map((segment,index)=>({...freshBlock(segment),
      id:'old-'+index,activityId:parent.id,startMinute:parent.start+segment.offset}));
    const first=day.blocks[0],rest=day.blocks[1],partial=day.blocks[2];
    if(s.completed!==false){
      Object.assign(first,{done:true,remainingMs:0,trackedMs:35*60000,completedAt:Date.now()-60*60000,lockedSlot:{start:540,end:590}});
      Object.assign(rest,{done:true,remainingMs:0,trackedMs:10*60000,completedAt:Date.now()-50*60000,lockedSlot:{start:590,end:600}});
    }
    if(s.partial!==false)Object.assign(partial,{trackedMs:1000,remainingMs:50*60000-1000,lockedSlot:{start:600,end:650}});
    day.replannedBlocks=[];
    day.selectedId='old-2';
    day.deliverable='Keep my private direction';day.progress='Keep my private notes';
    day.manualSessions=[{id:'manual',label:'Private manual work',ms:2*60000,createdAt:Date.now()-3*60*60000}];
    day.habit.entryTrackedMs=20000;day.habit.evidence='Private tiny-action evidence';
    day.timeGoalMinutes=null;
    state.planner.days[currentDate]=[parent];
    state.timer=null;state.entryTimer=null;
    state.breakFlow={active:null,ready:null,history:[]};
    state.assistant=MetronPlannerEngine.normalize({consent:{enabled:false,updatedAt:Date.now()}});
    if(s.commitment){
      const c=MetronCore.activity({id:'appointment',title:'Kept appointment',category:s.commitment.category||'life',
        start:s.commitment.start??660,duration:30,rhythm:{id:'continuous'},workType:'writing',fixed:!!s.commitment.fixed});
      state.planner.days[currentDate].push(c);
      day.blocks.push({...freshBlock({title:c.title,type:c.category==='work'?'writing':'admin',minutes:30}),
        id:'appointment-block',activityId:c.id,startMinute:c.start});
    }
    save();renderDaily();MetronUX.refresh();MetronQuickPlan.changed();
    delete window.__replanSeed;
  })()`);
}

function openNow(f, slow=false) {
  f.click(slow?'#qpFocusSlow':'#qpFocusPlan');
  assert.equal(f.q('#qpDialog').open,true);
  assert.equal(f.q('#qpPlacementNow').getAttribute('aria-pressed'),'true');
}
function chooseAfter(f) { f.click('#qpPlacementAfter'); }
function savePlan(f) { f.click('#qpApplyStart'); }
function startPlan(f) { f.click('#qpApply'); }
function plans(f) { return f.state().planner.days[TODAY]||[]; }
function newPlan(f) { return plans(f).find(a=>!['old-plan','appointment'].includes(a.id)); }
function assertNoChange(f,before,record,label) {
  assert.deepEqual(f.state(),before,label+' leaves the workspace unchanged');
  assert.equal(f.w.localStorage.getItem('metron.local.record'),record,label+' leaves saved data unchanged');
}
function storageEvent(f, record) {
  const oldValue=f.w.localStorage.getItem('metron.local.record');
  f.w.localStorage.setItem('metron.local.record',record);
  f.w.dispatchEvent(new f.w.StorageEvent('storage',{key:'metron.local.record',oldValue,newValue:record,
    storageArea:f.w.localStorage,url:BASE}));
}

test('today offers obvious Start now and After existing plan choices at 10:37 without reserving the stale day',async t=>{
  const f=await fixture(t);seed(f);
  const before=f.state(),record=f.w.localStorage.getItem('metron.local.record');
  openNow(f);
  assert.equal(f.preview().preview.activity.start,637,'today begins at the visible current minute');
  assert.match(f.q('#qpPlacementNow').textContent,/now/i);
  assert.match(f.q('#qpPlacementAfter').textContent,/after/i);
  assert.equal(unavailable(f.q('#qpApply')),false);
  chooseAfter(f);
  assert.equal(f.preview().preview.activity.start,1020,'After means after the old 17:00 tail, not an earlier gap');
  f.click('#qpPlacementNow');
  assert.equal(f.preview().preview.activity.start,637);
  f.change('#qpPreset','slow');
  assert.equal(f.preview().preview.activity.start,637);
  f.q('#qpDialog').close();
  assertNoChange(f,before,record,'previewing, switching modes and cancelling');
});

test('Save plan replaces untouched work while retaining the exact one-second interruption and private history',async t=>{
  const f=await fixture(t);seed(f);
  const before=f.state(),day=before.days[TODAY],totals=f.totals(),guide=f.guide();
  openNow(f);savePlan(f);
  assert.equal(f.q('#qpDialog').open,false);
  const after=f.day(),a=newPlan(f);
  assert.ok(a);assert.equal(a.start,637);
  assert.equal(f.state().timer,null,'Save plan never starts work');
  assert.deepEqual(after.blocks.find(b=>b.id==='old-0'),day.blocks[0]);
  assert.deepEqual(after.blocks.find(b=>b.id==='old-1'),day.blocks[1]);
  assert.ok(!after.blocks.some(b=>/^old-(?:[2-9]|1[0-5])$/.test(b.id)),'unfinished old work and breaks leave the active plan');
  assert.equal(after.replannedBlocks.length,1);
  const interrupted=after.replannedBlocks[0];
  for(const key of ['id','type','minutes','trackedMs','remainingMs','done','completedAt','completionFeedback','lockedSlot'])
    assert.deepEqual(interrupted[key],day.blocks[2][key],key+' is preserved without claiming completion');
  assert.equal(interrupted.trackedMs,1000);assert.equal(interrupted.remainingMs,2999000);
  assert.equal(interrupted.done,false);assert.equal(interrupted.completedAt,null);
  assert.equal(interrupted.replannedAt,START);
  assert.deepEqual(interrupted.originalActivity,before.planner.days[TODAY][0]);
  for(const key of ['deliverable','progress','manualSessions','habit'])assert.deepEqual(after[key],day[key]);
  assert.deepEqual(f.totals(),totals,'replanning keeps actual work and invents no time');
  assert.equal(f.guide(),(50+100)*60000+1000,'only the interrupted second, not its discarded 49:59, enters the new guide');
  assert.ok(f.guide()<guide);
  assert.equal(f.pendingFeedback(),null,'setting work aside is not completing it');
  assert.deepEqual(f.saved().data.days[TODAY].replannedBlocks,after.replannedBlocks);
  assert.equal(plans(f).find(x=>x.id==='old-plan').duration,60,'retained completed children do not leave an eight-hour parent reservation');
});

test('the primary Start slow action replaces and starts its new first block in one explicit click',async t=>{
  const f=await fixture(t);seed(f);const before=f.totals();
  openNow(f,true);startPlan(f);
  const a=newPlan(f),first=f.day().blocks.find(b=>b.activityId===a.id);
  assert.equal(a.start,637);assert.equal(a.rhythm.id,'progressive');
  assert.equal(first.minutes,10);
  assert.equal(f.state().timer.blockId,first.id);
  assert.equal(f.state().timer.startedAt,START);
  assert.equal(f.state().timer.deadline,START+10*60000);
  assert.equal(f.day().selectedId,first.id);
  assert.deepEqual(f.saved().data.timer,f.state().timer);
  assert.equal(f.totals().todayMs,before.todayMs);
});

test('replanning settles a running interval at commit time without losing or double-counting its milliseconds',async t=>{
  const f=await fixture(t);seed(f,{partial:false});
  f.click('#minimalToggle');f.clock.now+=1500;
  openNow(f);f.clock.now+=3500;savePlan(f);
  assert.equal(f.state().timer,null);
  const archived=f.day().replannedBlocks.find(b=>b.id==='old-2');
  assert.equal(archived.trackedMs,5000);assert.equal(archived.remainingMs,2995000);
  assert.equal(archived.done,false);
  assert.equal(f.summary().today.focusMs,35*60000+5000);
  f.advance(30*60000);
  assert.equal(f.summary().today.focusMs,35*60000+5000,'time after the saved replan remains paused');
  assert.equal(f.day().replannedBlocks.length,1);
});

test('Start now uses the click-time minute without a second confirmation when the impact is unchanged',async t=>{
  const f=await fixture(t);seed(f);openNow(f);
  assert.equal(f.preview().preview.activity.start,637);
  f.clock.now+=61000;
  startPlan(f);
  assert.equal(f.q('#qpDialog').open,false);
  assert.equal(newPlan(f).start,638);
  assert.equal(f.state().timer.startedAt,START+61000);
  assert.equal(f.day().replannedBlocks.length,1);
});

test('a completed block keeps its history but its old future reservation cannot postpone Start now',async t=>{
  const f=await fixture(t);seed(f);
  f.eval(`Object.assign(getDay().blocks[2],{done:true,remainingMs:0,completedAt:Date.now()-60000});save();renderDaily();`);
  const completed=f.block('old-2');
  openNow(f);assert.equal(f.preview().preview.activity.start,637);
  savePlan(f);
  assert.deepEqual(f.block('old-2'),completed);
  assert.equal(f.day().replannedBlocks.length,0);
  assert.equal(newPlan(f).start,637);
  assert.equal(f.pendingFeedback(),null,'historic completion does not create a new check-in');
});

test('personal and pinned commitments are protected and an immediate conflict never silently shifts the new plan',async t=>{
  for(const commitment of [{category:'life',fixed:false},{category:'work',fixed:true}])await t.test(commitment.category,async t=>{
    const f=await fixture(t);seed(f,{commitment});
    const before=f.state(),record=f.w.localStorage.getItem('metron.local.record');
    openNow(f);
    assert.ok(!f.preview().preview?.activity||unavailable(f.q('#qpApply')),'a conflicting now plan cannot be committed');
    startPlan(f);assertNoChange(f,before,record,'protected commitment');
    assert.ok(f.q('#qpError').textContent.trim()||f.q('#qpNotice').textContent.trim()||f.q('#qpPreview').textContent.trim());
    chooseAfter(f);assert.equal(f.preview().preview.activity.start,1020);
    f.click('#qpApply');
    assert.deepEqual(f.block('appointment-block'),before.days[TODAY].blocks.find(b=>b.id==='appointment-block'));
    assert.deepEqual(plans(f).find(a=>a.id==='appointment'),before.planner.days[TODAY].find(a=>a.id==='appointment'));
    assert.equal(f.state().timer,null);
  });
});

test('the shorter-block offer starts a fresh plan immediately within the gap before a kept appointment',async t=>{
  const f=await fixture(t,{now:START-42125});seed(f,{commitment:{category:'life',start:660}});
  const appointment=f.block('appointment-block'),prefs=f.state().ui.quickPlan;
  openNow(f);assert.equal(unavailable(f.q('#qpShortBlock')),false);
  f.click('#qpShortBlock');
  assert.equal(f.preview().preview.activity.start,637);
  assert.equal(f.preview().preview.activity.duration,23);
  assert.equal(f.preview().preview.activity.rhythm.id,'continuous');
  startPlan(f);
  assert.equal(newPlan(f).start,637);assert.equal(newPlan(f).duration,23);
  assert.equal(f.state().timer.deadline,START-42125+23*60000);
  assert.deepEqual(f.block('appointment-block'),appointment);
  assert.deepEqual(f.state().ui.quickPlan,prefs,'a one-off shorter block does not replace the preferred rhythm');
  assert.equal(f.day().replannedBlocks[0].trackedMs,1000);
});

test('a future personal commitment outside the immediate window survives a fresh plan',async t=>{
  const f=await fixture(t);seed(f,{commitment:{category:'life',start:1080}});
  const before=f.block('appointment-block');
  openNow(f);savePlan(f);
  assert.equal(newPlan(f).start,637);
  assert.deepEqual(f.block('appointment-block'),before);
  assert.ok(plans(f).find(a=>a.id==='appointment'));
});

test('Save plan preserves pending BREAK, readiness and required work feedback instead of bypassing them',async t=>{
  for(const gate of ['break','ready','feedback'])await t.test(gate,async t=>{
    const f=await fixture(t);seed(f);
    if(gate==='break'){
      f.click('#manualBreakButton');await until(()=>f.flow().active,'manual break opens');
    }else if(gate==='ready'){
      f.eval(`getDay().blocks[1].done=false;getDay().blocks[1].completedAt=null;getDay().blocks[1].remainingMs=1000;completeBlock('old-1');`);
      await until(()=>f.flow().ready,'break completion queues readiness');
    }else{
      f.eval("completeBlock('old-2')");await until(()=>f.pendingFeedback(),'completed work needs feedback');
    }
    const active=f.flow().active,ready=f.flow().ready,pending=f.pendingFeedback();
    f.w.MetronQuickPlan.open({preset:'balanced',minutes:120});
    const before=f.state();startPlan(f);
    assert.equal(f.state().timer,null);
    assert.deepEqual(f.state().planner,before.planner,'Start now does not bypass the pending answer');
    savePlan(f);
    if(active){
      assert.equal(newPlan(f),undefined,'an active break must finish before its moving schedule can be replaced');
      assert.deepEqual(f.state().planner,before.planner);assert.deepEqual(f.day().blocks,before.days[TODAY].blocks);
      assert.equal(f.flow().active.token,active.token);assert.equal(f.state().timer,null);
      f.eval('requestBreakReturn()');const result=f.eval(`resumeOpenBreak('unknown',${JSON.stringify(active.token)})`);
      assert.equal(result.ok,true);assert.equal(f.flow().active,null);
      savePlan(f);if(!newPlan(f))savePlan(f); // Review the refreshed preview, then explicitly save.
      assert.ok(newPlan(f),'the same draft can be saved after the break is recorded');
    }else assert.ok(newPlan(f),'saving remains available while initial readiness or focus feedback is pending');
    assert.equal(f.state().timer,null);assert.equal(f.state().entryTimer,null);
    if(ready)assert.equal(f.flow().ready.token,ready.token);
    if(pending)assert.equal(f.pendingFeedback().token,pending.token);
  });
});

test('failed local saving retains the original paused plan and the same dialog can start once after recovery',async t=>{
  const f=await fixture(t);seed(f);openNow(f);
  const before=f.state(),record=f.w.localStorage.getItem('metron.local.record');
  f.storage.fail=true;savePlan(f);
  assert.deepEqual(f.day().blocks,before.days[TODAY].blocks);
  assert.deepEqual(f.day().replannedBlocks,[]);
  assert.deepEqual(f.state().planner,before.planner);
  assert.equal(f.state().timer,null);assert.equal(f.state().entryTimer,null);
  assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
  assert.ok(f.q('#qpError').textContent.trim());
  f.storage.fail=false;
  f.click('#cloudOpen');f.click('#cloudRetry');f.click('#cloudClose');
  await turn();await new Promise(resolve=>setTimeout(resolve,25));
  startPlan(f);
  assert.ok(newPlan(f));assert.equal(f.day().replannedBlocks.length,1);
  assert.ok(f.state().timer);assert.notEqual(f.state().timer.blockId,'old-2');
  assert.equal(f.summary().today.focusMs,35*60000+1000);
});

test('a failed replacement after a successful running-timer pause preserves those settled milliseconds',async t=>{
  const f=await fixture(t);seed(f,{partial:false});f.click('#minimalToggle');f.clock.now+=5000;
  openNow(f);f.storage.failAt=f.storage.writes+2;savePlan(f);
  assert.equal(f.state().timer,null);assert.equal(f.state().entryTimer,null);
  assert.equal(f.block('old-2').trackedMs,5000);assert.equal(f.block('old-2').remainingMs,2995000);
  assert.deepEqual(f.day().replannedBlocks,[]);assert.equal(newPlan(f),undefined);
  assert.equal(f.saved().data.timer,null,'the old timer pause was saved before the plan save failed');
  assert.equal(f.saved().data.days[TODAY].blocks.find(b=>b.id==='old-2').trackedMs,5000);
  assert.equal(f.summary().today.focusMs,35*60000+5000);
});

test('backup normalization preserves worked time when a clock correction makes only archive metadata appear future-dated',async t=>{
  const f=await fixture(t);seed(f);openNow(f);savePlan(f);
  const data=f.state();data.days[TODAY].replannedBlocks[0].replannedAt=START+86400000;
  f.w.__replanBackup=data;
  const normalized=plain(f.eval('normalizeState(window.__replanBackup)'));
  delete f.w.__replanBackup;
  assert.equal(normalized.days[TODAY].replannedBlocks.length,1);
  assert.equal(normalized.days[TODAY].replannedBlocks[0].trackedMs,1000);
  assert.equal(normalized.days[TODAY].replannedBlocks[0].remainingMs,2999000);
  assert.ok(normalized.days[TODAY].replannedBlocks[0].replannedAt<=START);
  assert.equal(f.w.MetronFriendsCore.buildSummary(normalized,START).today.focusMs,35*60000+1000);
});

test('reload retains interrupted records, current plan and exact Friends totals without exposing private archive data',async t=>{
  const f=await fixture(t);seed(f);openNow(f);savePlan(f);
  const archived=f.day().replannedBlocks,totals=f.totals();
  const restored=await fixture(t,{record:f.w.localStorage.getItem('metron.local.record'),now:f.clock.now});
  assert.deepEqual(restored.day().replannedBlocks,archived.map(b=>({actualStartedAt:0,actualStoppedAt:0,...b})));
  assert.equal(restored.state().timer,null);
  assert.deepEqual(restored.totals(),totals);
  assert.equal(restored.summary().today.focusMs,35*60000+1000);
  for(const key of ['replannedBlocks','replannedAt','originalActivity','remainingMs','title','progress','evidence'])
    assert.equal(JSON.stringify(restored.summary()).includes('"'+key+'"'),false,key+' is private');
  restored.click('#minimalToggle');
  assert.equal(restored.state().timer.blockId,restored.day().selectedId);
  assert.ok(restored.day().blocks.some(b=>b.id===restored.state().timer.blockId));
  assert.notEqual(restored.state().timer.blockId,'old-2','interrupted history is never selected as the next live block');
});

test('new calendar edits and another-tab conflicts invalidate a destructive preview before any replacement',async t=>{
  for(const kind of ['calendar','tab'])await t.test(kind,async t=>{
    const f=await fixture(t);seed(f);openNow(f);
    if(kind==='calendar')f.eval(`getDay().blocks.push({...freshBlock({title:'New appointment',type:'admin',minutes:30}),id:'new-appointment',startMinute:660});`);
    else{
      const r=f.saved();r.revision++;r.updatedAt=START;r.data.days[TODAY].deliverable='New other-tab direction';
      storageEvent(f,JSON.stringify(r));assert.equal(f.w.ThesisCloud.pending,true);
    }
    const before=f.state(),record=f.w.localStorage.getItem('metron.local.record');
    startPlan(f);assertNoChange(f,before,record,'stale '+kind+' preview');
    assert.equal(f.state().timer,null);
    assert.ok(f.q('#qpError').textContent.trim());
  });
});

test('future and past dates cannot start immediately and late-night now plans do not spill into tomorrow',async t=>{
  const f=await fixture(t);seed(f,{date:'2026-12-10'});
  f.click('#qpFocusPlan');
  assert.ok(unavailable(f.q('#qpPlacementNow')));
  assert.equal(f.preview().preview.activity.start,1020,'a future plan appends to its selected day');
  f.q('#qpDialog').close();
  f.eval("currentDate='2026-12-08';getDay();renderDaily();");
  f.w.MetronQuickPlan.open({preset:'balanced',minutes:120});
  assert.equal(f.q('#qpDialog').open,false);
  f.clock.now=new Date('2026-12-09T23:15:00').getTime();seed(f);
  const before=f.state(),record=f.w.localStorage.getItem('metron.local.record');
  openNow(f);startPlan(f);
  assertNoChange(f,before,record,'cross-midnight now request');
  assert.ok(unavailable(f.q('#qpApply')));
});

test('the interrupted-record limit stops replacement before discarding any real work',async t=>{
  const f=await fixture(t);seed(f);
  f.eval(`getDay().replannedBlocks=Array.from({length:500},(_,i)=>({...getDay().blocks[2],id:'prior-'+i,replannedAt:Date.now()-1000,originalActivity:structuredClone(state.planner.days[currentDate][0])}));save();`);
  const before=f.state(),record=f.w.localStorage.getItem('metron.local.record');
  openNow(f);savePlan(f);
  assertNoChange(f,before,record,'full interrupted history');
  assert.equal(f.day().replannedBlocks.length,500);
  assert.ok(f.q('#qpError').textContent.trim());
});

async function fixture(t, options = {}) {
  const requests = [], outside = [], errors = [], cssWarnings = [];
  const clock = { now: options.now ?? START };
  const storage = { fail:false,failAt:null,writes:0 }, downloads = [];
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
        if(key === 'metron.local.record'){storage.writes++;if(storage.fail||storage.writes===storage.failAt)throw new window.DOMException('Test storage failure', 'QuotaExceededError');}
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
  assert.ok(w.MetronQuickPlan, 'the actual index must load quick planning');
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
    preview: () => plain(w.MetronQuickPlan.snapshot()),
    day: () => plain(w.eval('getDay()')),
    guide: () => w.eval('timeGuideMs(getDay(),currentDate)'),
    block: (id, day = '2026-12-09') => plain(w.eval('state').days[day]?.blocks.find(b => b.id === id) || null),
    pendingFeedback: () => plain(w.eval('pendingBlockFeedback()') || null),
    saved: () => JSON.parse(w.localStorage.getItem('metron.local.record')),
    summary: () => plain(w.eval('MetronFriendsCore.buildSummary(state)')),
    totals: () => plain(w.eval('MetronFriendsCore.displayTotals(MetronFriendsCore.buildSummary(state))')),
    advance(ms) { clock.now += ms; w.tick(); } };
}

