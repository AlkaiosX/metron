'use strict';
/* Activity accounting through the real local app, clock and save adapter. */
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


const DAY="2026-12-09",MINUTE=60000;

function seed(f,options={}){
 f.w.__activitySeed=options;
 f.eval(`(()=>{
  const s=window.__activitySeed;currentDate=s.date||dateKey();
  const d=getDay();d.blocks=(s.blocks||[
   {id:'focus',title:'Write the argument',type:'writing',minutes:5,startMinute:720},
   {id:'rest',title:'Scheduled break',type:'break',minutes:1,startMinute:725},
   {id:'next',title:'Review evidence',type:'analysis',minutes:3,startMinute:726}
  ]).map(b=>({...freshBlock(b),...b}));d.selectedId=s.selectedId||d.blocks[0]?.id||null;
  d.goalSessions=[];d.workLog=[];d.manualSessions=[];d.replannedBlocks=[];
  state.timer=null;state.entryTimer=null;state.focusReturn=null;state.breakFlow={active:null,ready:null,history:[]};
  state.activity=MetronActivityCore.fresh(uid());
  state.assistant=MetronPlannerEngine.normalize({consent:{enabled:s.learning===true,updatedAt:Date.now()}});
  state.planner.days[currentDate]=[];
  save();renderDaily();MetronUX.refresh();delete window.__activitySeed;
 })()`);
}
const context=f=>plain(f.eval('activityContext()'));
const report=(f,query={date:DAY})=>plain(f.eval(`activityReport(${JSON.stringify(query)})`));
const batch=(f,epoch,records)=>plain(f.eval(`recordActivityBatch(${JSON.stringify(epoch)},${JSON.stringify(records)})`));
const observation=(active,overrides={})=>({id:'sample-1',segmentId:active.id,startedAt:active.startedAt,endedAt:active.startedAt+10000,kind:'app',appId:'com.example.Editor',label:'Editor',...overrides});
function withoutActivity(f){const state=f.state();delete state.activity;return state;}
async function recover(f){f.storage.fail=false;f.click('#cloudOpen');f.click('#cloudRetry');f.click('#cloudClose');await until(()=>!f.w.ThesisCloud.pending,'recovery must save the rolled-back workspace');}
async function answer(f){await until(()=>f.q('#completionFeedbackDialog').open,'completion feedback opens');f.click('[data-completion-rating="1"]');await until(()=>!f.pending(),'completion answer saves');}

test('observations describe saved focus time with optional learning off and cannot change any workspace accounting',async t=>{
 const f=await fixture(t);seed(f);assert.equal(context(f).active,null);
 f.click('#minimalToggle');const ctx=context(f);assert.ok(ctx.active);assert.equal(f.state().assistant.consent.enabled,false);
 f.advance(12000);const before=withoutActivity(f),totals=f.totals(),summary=f.summary();
 const records=[observation(ctx.active,{endedAt:START+5000}),observation(ctx.active,{id:'site',startedAt:START+5000,endedAt:START+10000,kind:'site',appId:'com.google.Chrome',domain:'EXAMPLE.ORG'}),observation(ctx.active,{id:'idle',startedAt:START+10000,endedAt:START+12000,kind:'idle'})];
 assert.deepEqual(batch(f,ctx.epoch,records),{ok:true,accepted:3,rejected:0,message:''});
 assert.deepEqual(withoutActivity(f),before);assert.deepEqual(f.totals(),totals);assert.deepEqual(f.summary(),summary);
 assert.equal(report(f).observedMs,12000);assert.equal(report(f).totalMs,12000);assert.equal(report(f).unavailableMs,0);
 assert.deepEqual(new Set(report(f).rows.map(r=>r.kind)),new Set(['app','site','idle']));
 const revision=f.saved().revision;assert.equal(batch(f,ctx.epoch,records).accepted,3);assert.equal(f.saved().revision,revision,'replayed batches do not write again');
 assert.equal(JSON.stringify(f.summary()).includes('example.org'),false);assert.equal(JSON.stringify(f.summary()).includes('Editor'),false);
 assert.equal(f.saved().data.activity.records.length,3);assert.equal(f.block('focus').trackedMs,0,'only the timer may settle its live milliseconds');
});

test('pause/resume preserves a run, restart makes another run, and completion mapping survives an answer and reload',async t=>{
 const f=await fixture(t);seed(f);f.click('#minimalToggle');const first=context(f).active;
 f.advance(2*MINUTE);f.click('#minimalToggle');assert.equal(context(f).active,null);
 f.advance(30000);f.click('#minimalToggle');const resumed=context(f).active;
 assert.equal(resumed.runId,first.runId);assert.notEqual(resumed.id,first.id);
 f.advance(40000);f.click('#minimalToggle');assert.equal(report(f,{runId:first.runId}).totalMs,160000);
 const restarting=f.eval('restartBlock()');f.click('#confirmAccept');await restarting;
 f.click('#minimalToggle');const restarted=context(f).active;assert.notEqual(restarted.runId,first.runId);
 f.advance(10000);f.click('#minimalFinish');assert.equal(f.block('focus').trackedMs,170000);
 assert.equal(f.eval('activityRunForCompletion(pendingBlockFeedback())'),restarted.runId);
 assert.equal(report(f,{runId:restarted.runId}).totalMs,10000);assert.equal(report(f,{runId:first.runId}).totalMs,160000);
 await answer(f);
 const reloaded=await fixture(t,{record:f.w.localStorage.getItem('metron.local.record'),now:f.clock.now});
 assert.equal(reloaded.block('focus').completionFeedback.activityRunId,restarted.runId);
 assert.equal(reloaded.eval(`activityRunForCompletion({date:${JSON.stringify(DAY)},block:getDay().blocks[0],token:getDay().blocks[0].completionFeedback.token})`),restarted.runId);
 assert.equal(report(reloaded,{runId:restarted.runId}).totalMs,10000);assert.equal(reloaded.state().activity.segments.length,3);
});

test('a late UI tick and startup recovery use the exact natural deadline and never describe time after the bell',async t=>{
 const f=await fixture(t);seed(f,{blocks:[{id:'focus',title:'One minute',type:'reading',minutes:1,startMinute:720}]});
 f.click('#minimalToggle');const ctx=context(f),record=f.w.localStorage.getItem('metron.local.record');
 f.clock.now+=90000;assert.equal(context(f).active,null);assert.equal(report(f).totalMs,MINUTE);
 assert.equal(batch(f,ctx.epoch,[observation(ctx.active,{endedAt:f.clock.now})]).ok,true);
 f.eval('tick()');assert.equal(f.block('focus').completedAt,START+MINUTE);assert.equal(f.block('focus').trackedMs,MINUTE);
 assert.equal(f.state().activity.segments[0].endedAt,START+MINUTE);assert.equal(report(f).observedMs,MINUTE);
 const restored=await fixture(t,{record,now:START+3*MINUTE});
 assert.equal(restored.block('focus').completedAt,START+MINUTE);assert.equal(report(restored).totalMs,MINUTE);
 assert.equal(restored.state().activity.segments[0].endedAt,START+MINUTE);assert.equal(report(restored).unavailableMs,MINUTE);
 assert.equal(restored.eval('activityRunForCompletion(pendingBlockFeedback())'),ctx.active.runId);
 restored.advance(MINUTE);assert.equal(report(restored).totalMs,MINUTE);assert.equal(restored.state().activity.segments.length,1);
});

test('open breaks stop observation, and a failed break resume rolls back its prospective segment before retry',async t=>{
 const f=await fixture(t);seed(f);f.click('#minimalToggle');const first=context(f).active;
 f.advance(5000);assert.equal(f.eval('beginOpenBreak()').ok,true);const token=f.state().breakFlow.active.token;
 assert.equal(context(f).active,null);f.advance(2*MINUTE);assert.equal(report(f).totalMs,5000);
 assert.equal(f.eval('requestBreakReturn()').ok,true);const history=f.state().activity;
 f.storage.fail=true;assert.equal(f.eval(`resumeOpenBreak('food',${JSON.stringify(token)})`).ok,false);
 assert.deepEqual(f.state().activity,history);assert.equal(f.state().timer,null);assert.equal(context(f).active,null);
 await recover(f);assert.equal(f.eval(`resumeOpenBreak('food',${JSON.stringify(token)})`).ok,true);
 const resumed=context(f).active;assert.equal(resumed.runId,first.runId);assert.notEqual(resumed.id,first.id);
 f.advance(7000);assert.equal(report(f).totalMs,12000);assert.equal(f.totals().todayMs,12000);
 f.eval('pauseTimer(true);selectBlock("rest");toggleTimer()');assert.equal(context(f).active,null);
 f.advance(10000);f.eval('pauseTimer(true);openEntry(true)');assert.equal(context(f).active,null);
 assert.equal(f.state().activity.segments.length,2,'break and tiny-action timers never create focus segments');
});

test('failed batch saves roll back, recovery keeps the unacknowledged observations absent, and a retry is idempotent',async t=>{
 const f=await fixture(t);seed(f);f.click('#minimalToggle');const ctx=context(f);f.advance(10000);
 const state=withoutActivity(f),revision=f.saved().revision,records=[observation(ctx.active)];
 f.storage.fail=true;const failed=batch(f,ctx.epoch,records);
 assert.equal(failed.ok,false);assert.equal(failed.accepted,0);assert.deepEqual(f.state().activity.records,[]);
 assert.equal(f.saved().revision,revision);assert.deepEqual(withoutActivity(f),state);assert.equal(context(f).active,null);
 await recover(f);assert.deepEqual(f.saved().data.activity.records,[]);
 assert.equal(batch(f,ctx.epoch,records).ok,true);assert.equal(report(f).observedMs,10000);
 const saved=f.saved().revision;assert.equal(batch(f,ctx.epoch,records).ok,true);assert.equal(f.saved().revision,saved);
});

test('clear saves a new epoch and starts coverage at that boundary, while failure and old messages cannot erase or revive history',async t=>{
 const f=await fixture(t);seed(f);f.click('#minimalToggle');const before=context(f);f.advance(10000);
 assert.equal(batch(f,before.epoch,[observation(before.active)]).ok,true);f.advance(5000);
 const timer=f.state().timer,history=f.state().activity,totals=f.totals();
 f.eval('window.__activityEpochs=[];window.__originalActivityChanged=window.MetronActivity.changed;window.MetronActivity.changed=()=>{window.__activityEpochs.push(activityContext().epoch);window.__originalActivityChanged();}');
 f.storage.fail=true;assert.equal(f.eval('clearActivityHistory()').ok,false);assert.deepEqual(f.state().activity,history);assert.deepEqual(f.state().timer,timer);
 assert.deepEqual([...new Set(plain(f.w.__activityEpochs))],[before.epoch],'a failed clear never announces its unsaved epoch, even during save callbacks');
 f.eval('window.MetronActivity.changed=window.__originalActivityChanged');
 await recover(f);assert.equal(f.eval('clearActivityHistory()').ok,true);
 const after=context(f);assert.notEqual(after.epoch,before.epoch);assert.notEqual(after.active.id,before.active.id);
 assert.equal(after.active.startedAt,f.clock.now);assert.equal(after.active.deadline,timer.deadline);assert.deepEqual(f.state().timer,timer);assert.deepEqual(f.totals(),totals);
 assert.equal(batch(f,before.epoch,[observation(before.active)]).ok,false);
 assert.equal(batch(f,after.epoch,[observation(before.active)]).rejected,1);
 f.advance(5000);assert.equal(batch(f,after.epoch,[observation(after.active,{startedAt:START,endedAt:f.clock.now})]).ok,true);
 assert.equal(report(f).totalMs,5000);assert.equal(report(f).observedMs,5000);assert.equal(f.totals().todayMs,20000);
 const exported=plain(f.eval('exportActivityHistory()'));assert.equal(exported.epoch,after.epoch);assert.equal(exported.segments.length,1);assert.equal(exported.records.length,1);
 assert.equal(exported.records[0].startedAt,START+15000);assert.ok(!JSON.stringify(exported).includes(before.active.id));
 assert.equal(exported.segments[0].endedAt,f.clock.now);assert.equal(f.state().activity.segments[0].endedAt,null,'export closes a copy, keeping the live context');
});

test('another tab stops the saved context before its event arrives and later batches clip to the accepted closed segment',async t=>{
 const first=await fixture(t);seed(first);first.click('#minimalToggle');const ctx=context(first);first.advance(10000);
 assert.equal(batch(first,ctx.epoch,[observation(ctx.active)]).ok,true);
 const other=await fixture(t,{record:first.w.localStorage.getItem('metron.local.record'),now:START+15000});
 assert.equal(context(other).active.id,ctx.active.id);other.eval('pauseTimer(true)');first.clock.now=START+15000;
 const oldValue=first.w.localStorage.getItem('metron.local.record'),newValue=other.w.localStorage.getItem('metron.local.record');
 first.w.localStorage.setItem('metron.local.record',newValue);
 assert.equal(context(first).active,null,'the stale tab may not advertise an unsaved timer');
 assert.equal(batch(first,ctx.epoch,[observation(ctx.active)]).ok,false,'even an apparent duplicate needs a durable matching history');
 first.w.dispatchEvent(new first.w.StorageEvent('storage',{key:'metron.local.record',oldValue,newValue,storageArea:first.w.localStorage,url:BASE}));
 await until(()=>first.state().timer===null,'the saved pause applies');assert.equal(first.w.ThesisCloud.pending,false);
 const before=withoutActivity(first);const result=batch(first,ctx.epoch,[observation(ctx.active,{id:'late',startedAt:START+10000,endedAt:START+20000})]);
 assert.equal(result.ok,true);assert.equal(report(first).totalMs,15000);assert.equal(report(first).observedMs,15000);assert.deepEqual(withoutActivity(first),before);
 assert.equal(first.state().activity.records[1].endedAt,START+15000);
});

test('midnight reports intersect actual dates, and old backups never acquire inferred activity',async t=>{
 const now=new Date(DAY+'T23:59:30').getTime(),f=await fixture(t,{now});
 seed(f,{blocks:[{id:'focus',title:'Across midnight',type:'writing',minutes:2,startMinute:1439}]});
 f.click('#minimalToggle');const ctx=context(f);f.advance(2*MINUTE);
 assert.equal(batch(f,ctx.epoch,[observation(ctx.active,{endedAt:now+2*MINUTE})]).ok,true);
 assert.equal(report(f,{date:DAY}).totalMs,30000);assert.equal(report(f,{date:'2026-12-10'}).observedMs,90000);
 assert.equal(report(f,{runId:ctx.active.runId}).totalMs,2*MINUTE);
 assert.equal(plain(f.eval('activityRunOptions("2026-12-10")'))[0].id,ctx.active.runId);
 const backup=f.state();f.w.__backup=backup;const normalized=plain(f.eval('normalizeState(window.__backup)'));
 f.w.__backup=normalized;assert.deepEqual(plain(f.eval('normalizeState(window.__backup)')).activity,normalized.activity);
 const legacy=plain(backup);delete legacy.activity;for(const day of Object.values(legacy.days))for(const b of day.blocks){delete b.activityRunId;if(b.completionFeedback)delete b.completionFeedback.activityRunId;}
 const old=await fixture(t,{record:JSON.stringify({data:legacy,revision:1,updatedAt:f.clock.now}),now:f.clock.now});
 assert.equal(report(old,{date:DAY}).totalMs,0);assert.equal(old.eval('activityRunForCompletion(pendingBlockFeedback())'),null);
 const target=await fixture(t,{now:f.clock.now});target.w.__backup=JSON.stringify(backup);
 const restoring=target.eval('importWorkspace({target:{files:[{size:window.__backup.length,text:async()=>window.__backup}],value:"activity-backup.json"}})');
 await until(()=>target.q('#confirmDialog').open,'restore is reviewable');target.click('#confirmAccept');await restoring;
 assert.equal(context(target).active,null);assert.equal(report(target,{runId:ctx.active.runId}).observedMs,2*MINUTE);
 assert.equal(target.block('focus',DAY).trackedMs,2*MINUTE);
});

test('replacement plans keep interrupted run reports and start a fresh run without adding any focus time',async t=>{
 const f=await fixture(t);seed(f);f.click('#minimalToggle');const first=context(f).active;f.advance(7000);
 f.click('#qpFocusSlow');assert.equal(f.q('#qpDialog').open,true);f.click('#qpApply');
 assert.equal(f.q('#qpDialog').open,false);const next=context(f).active;assert.ok(next);assert.notEqual(next.runId,first.runId);
 assert.equal(report(f,{runId:first.runId}).totalMs,7000);assert.equal(report(f,{runId:next.runId}).totalMs,0);
 assert.equal(f.state().days[DAY].replannedBlocks.find(b=>b.id==='focus').activityRunId,first.runId);
 assert.equal(f.summary().today.focusMs,7000);f.advance(5000);assert.equal(report(f).totalMs,12000);
 assert.equal(f.totals().todayMs,12000);
});

test('restoring a previously cleared backup keeps its observations under a fresh epoch and rolls back a failed restore',async t=>{
 const f=await fixture(t);seed(f);f.click('#minimalToggle');const original=context(f);f.advance(10000);
 assert.equal(batch(f,original.epoch,[observation(original.active)]).ok,true);f.eval('pauseTimer(true)');
 const backup=f.state();assert.equal(f.eval('clearActivityHistory()').ok,true);const clearedEpoch=context(f).epoch;
 f.advance(5000);f.click('#minimalToggle');f.advance(5000);const before=f.state(),saved=f.w.localStorage.getItem('metron.local.record');
 const restore=async()=>{
  f.w.__activityBackup=JSON.stringify(backup);
  const pending=f.eval('importWorkspace({target:{files:[{size:window.__activityBackup.length,text:async()=>window.__activityBackup}],value:"activity-backup.json"}})');
  await until(()=>f.q('#confirmDialog').open,'restoring a backup remains an explicit replacement');f.click('#confirmAccept');await pending;
 };
 f.storage.fail=true;await restore();
 assert.deepEqual(f.state(),before);assert.equal(context(f).epoch,clearedEpoch);assert.equal(f.w.localStorage.getItem('metron.local.record'),saved);
 assert.match(f.q('#toast').textContent,/not restored/);await recover(f);await restore();
 const restoredEpoch=context(f).epoch;
 assert.notEqual(restoredEpoch,original.epoch);assert.notEqual(restoredEpoch,clearedEpoch);
 assert.deepEqual(f.state().activity.records,backup.activity.records);assert.deepEqual(f.state().activity.segments,backup.activity.segments);
 assert.equal(f.state().timer,null);assert.equal(report(f).observedMs,10000);assert.equal(f.block('focus').trackedMs,10000);
 assert.equal(batch(f,original.epoch,[observation(original.active)]).ok,false,'the restored backup cannot revive pending messages from its old epoch');
 f.click('#minimalToggle');const resumed=context(f);assert.equal(resumed.epoch,restoredEpoch);assert.ok(resumed.active);
 assert.equal(resumed.active.runId,original.active.runId,'restored timer runs keep their report identity');
 const reloaded=await fixture(t,{record:f.w.localStorage.getItem('metron.local.record'),now:f.clock.now});
 assert.equal(context(reloaded).epoch,restoredEpoch,'ordinary reload does not rotate history');assert.equal(context(reloaded).active.id,resumed.active.id);
});

test('returning after a completed block records no automatic activity during the gap and observes only the explicitly resumed focus timer',async t=>{
 const f=await fixture(t);seed(f,{blocks:[
  {id:'focus',title:'First minute',type:'writing',minutes:1,startMinute:720},
  {id:'rest',title:'Rest',type:'break',minutes:1,startMinute:721},
  {id:'next',title:'Next focus',type:'analysis',minutes:3,startMinute:722}
 ]});
 f.click('#minimalToggle');const first=context(f).active;f.advance(3*MINUTE);
 assert.equal(context(f).active,null);assert.equal(report(f).totalMs,MINUTE);
 f.eval('captureFocusReturn()');const token=f.state().focusReturn.token;
 assert.equal(f.eval(`resolveFocusReturn('credit',${JSON.stringify(token)})`).ok,true);
 assert.equal(context(f).active,null);await answer(f);
 await until(()=>context(f).active!==null,'the explicit resumed focus timer has an activity segment');
 const next=context(f).active;assert.equal(next.blockId,'next');assert.notEqual(next.runId,first.runId);
 assert.equal(next.startedAt,START+3*MINUTE);f.advance(10000);
 assert.equal(report(f).totalMs,MINUTE+10000);assert.equal(f.totals().todayMs,MINUTE+10000);
 assert.equal(f.state().activity.segments.length,2);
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

