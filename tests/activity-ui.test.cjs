'use strict';
/* Activity bridge and reports through the real app scripts. No native browser layout or sensors are simulated as verified. */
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




const DAY='2026-12-09',MINUTE=60000;
function seed(f){
  f.eval(`(()=>{
    currentDate=dateKey();const d=getDay();
    d.blocks=[{id:'focus',title:'Write the paper',type:'writing',minutes:5,startMinute:720},{id:'rest',title:'Break',type:'break',minutes:1,startMinute:725}].map(b=>({...freshBlock(b),...b}));
    d.selectedId='focus';d.priorities=[{id:'paper',text:'Write the paper',done:false}];
    d.goalSessions=[];d.workLog=[];d.manualSessions=[];d.replannedBlocks=[];
    state.timer=null;state.entryTimer=null;state.focusReturn=null;state.breakFlow={active:null,ready:null,history:[]};
    state.activity=MetronActivityCore.fresh(uid());
    state.assistant=MetronPlannerEngine.normalize({consent:{enabled:false,updatedAt:Date.now()}});
    state.planner.days[currentDate]=[];
    save();renderDaily();MetronUX.refresh();MetronGoals.selectDate(currentDate);MetronActivity.render();
  })()`);
}
const context=f=>plain(f.eval('activityContext()'));
const report=f=>plain(f.eval(`activityReport({date:'${DAY}'})`));
const observation=(active,overrides={})=>({id:'sample-1',segmentId:active.id,startedAt:active.startedAt,endedAt:active.startedAt+10000,kind:'app',appId:'com.apple.Terminal',label:'Terminal',...overrides});
function bridge(f){
  const sent=[],original=f.w.postMessage.bind(f.w);
  f.w.postMessage=(data,origin)=>{sent.push(plain(data));return original(data,origin);};
  return {sent,send(data,extra={}){f.w.dispatchEvent(new f.w.MessageEvent('message',{source:f.w,origin:ORIGIN,data:{source:'metron-activity-extension',v:1,...data},...extra}));},acks(){return sent.filter(p=>p.type==='ack');}};
}
function withoutActivity(f){const data=f.state();delete data.activity;return data;}
async function recover(f){f.storage.fail=false;f.click('#cloudOpen');f.click('#cloudRetry');f.click('#cloudClose');await until(()=>!f.w.ThesisCloud.pending,'saving recovers');}

test('the page stays opt-in, sends epoch-bearing requests, and refuses spoofed or stale batches',async t=>{
  const f=await fixture(t);seed(f);const b=bridge(f);
  assert.ok(f.w.MetronActivity);assert.match(f.q('#activityStatus').textContent,/not connected|off/i);
  f.click('#activityRefresh');
  const requests=b.sent.filter(p=>p.type==='request');assert.ok(requests.length);
  assert.equal(requests[0].epoch,context(f).epoch);
  assert.equal(b.sent.some(p=>/enable|start|settings/.test(p.type)),false);
  f.click('#minimalToggle');const ctx=context(f);f.advance(10000);
  const packet={type:'batch',requestId:'request-1',epoch:ctx.epoch,records:[observation(ctx.active)]};
  const before=f.w.localStorage.getItem('metron.local.record');
  b.send(packet,{origin:'https://example.com'});b.send(packet,{source:null});
  b.send({...packet,source:'metron-activity-page'});b.send({...packet,v:2});
  b.send({...packet,epoch:'stale-history'});b.send({...packet,records:Array(501).fill(packet.records[0])});
  assert.equal(b.acks().length,0);assert.equal(f.w.localStorage.getItem('metron.local.record'),before);
  assert.equal(f.state().activity.records.length,0);
  b.send({type:'request-context'});
  const published=b.sent.filter(p=>p.type==='context').at(-1);
  assert.equal(published.active.id,ctx.active.id);assert.equal(published.epoch,ctx.epoch);
});

test('saved observations render escaped bars without changing timer accounting, and report filters do not switch the timer day',async t=>{
  const f=await fixture(t);seed(f);const b=bridge(f);f.click('#minimalToggle');const ctx=context(f);f.advance(20000);
  const before=withoutActivity(f),totals=f.totals();
  const label='<img src=x onerror=alert(1)>';
  b.send({type:'status',enabled:true,mode:'mac',state:'recording',message:'Recording only during focus.',owner:true,pending:0,epoch:ctx.epoch});
  b.send({type:'batch',requestId:'request-1',epoch:ctx.epoch,records:[observation(ctx.active,{label})]});
  f.w.MetronActivity.render();
  assert.equal(b.acks().length,1);assert.equal(b.acks()[0].ok,true);
  assert.deepEqual(withoutActivity(f),before);assert.deepEqual(f.totals(),totals);
  assert.equal(report(f).observedMs,10000);assert.equal(report(f).unavailableMs,10000);
  assert.equal(f.q('#activityDayReport').querySelector('img'),null);
  assert.ok(f.q('#activityDayReport').textContent.includes(label));
  assert.match(f.q('#activityDayReport').textContent,/Activity unavailable/);
  assert.match(f.q('#activityStatus').textContent,/recording/i);
  assert.equal(f.q('#activityRun').options.length,2);
  const timer=f.state().timer;f.q('#activityDate').value='2026-12-10';
  f.q('#activityDate').dispatchEvent(new f.w.Event('change',{bubbles:true}));
  assert.equal(f.eval('currentDate'),DAY);assert.deepEqual(f.state().timer,timer);
  assert.equal(f.q('#activityRun').options.length,1);
  f.click('#activityToday');assert.equal(f.q('#activityDate').value,DAY);
  f.q('#activityRun').value=ctx.active.runId;f.q('#activityRun').dispatchEvent(new f.w.Event('change',{bubbles:true}));
  assert.match(f.q('#activityDayReport').textContent,/20s on focus timers/);
});

test('opening Progress refreshes elapsed coverage and block choices even when no collector is installed',async t=>{
  const f=await fixture(t);seed(f);f.click('#minimalToggle');
  f.w.MetronActivity.render();assert.equal(f.q('#activityRun').options.length,1);
  f.advance(2*MINUTE);f.click('#weeklyTab');
  assert.equal(f.q('#activityRun').options.length,2);
  assert.match(f.q('#activityDayReport').textContent,/2m on focus timers/);
  assert.match(f.q('#activityDayReport').textContent,/Activity unavailable/);
  assert.equal(report(f).observedMs,0);assert.ok(f.state().timer);
});

test('late observations refresh completion activity without erasing a drafted note or selected goals',async t=>{
  const f=await fixture(t);seed(f);const b=bridge(f);f.click('#minimalToggle');const ctx=context(f);f.advance(10000);
  b.send({type:'batch',requestId:'early',epoch:ctx.epoch,records:[observation(ctx.active)]});
  f.advance(5*MINUTE-10000);await until(()=>f.q('#completionFeedbackDialog').open,'completion feedback opens');
  f.click('#completionFeedbackOther');f.input('#completionFeedbackNote','Worked on the paper; keep this draft.');
  f.click('[data-completion-goal="paper"]');
  const pending=f.pending(),before=withoutActivity(f);
  b.send({type:'batch',requestId:'late',epoch:ctx.epoch,records:[observation(ctx.active,{id:'sample-2',startedAt:START+10000,endedAt:START+20000})]});
  f.w.MetronActivity.render();
  assert.equal(b.acks().length,2);assert.equal(f.q('#completionActivity').hidden,false);
  assert.match(f.q('#completionActivityReport').textContent,/Terminal/);
  assert.equal(f.q('#completionFeedbackNote').value,'Worked on the paper; keep this draft.');
  assert.equal(f.q('[data-completion-goal="paper"]').checked,true);
  assert.equal(f.w.MetronCompletionFeedback.hasDraft(),true);
  assert.deepEqual(f.pending(),pending);assert.deepEqual(withoutActivity(f),before);
  assert.equal(f.state().timer,null);assert.equal(context(f).active,null);
});

test('a failed activity save withholds acknowledgement and a retried batch saves only once after recovery',async t=>{
  const f=await fixture(t);seed(f);const b=bridge(f);f.click('#minimalToggle');const ctx=context(f);f.advance(10000);
  const before=f.state(),record=f.w.localStorage.getItem('metron.local.record');
  const packet={type:'batch',requestId:'retry',epoch:ctx.epoch,records:[observation(ctx.active)]};
  f.storage.fail=true;b.send(packet);
  assert.equal(b.acks().length,0);assert.deepEqual(f.state(),before);
  assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
  assert.equal(f.q('#activityError').hidden,false);
  await recover(f);b.send(packet);assert.equal(b.acks().length,1);
  assert.equal(f.saved().data.activity.records.length,1);assert.equal(report(f).observedMs,10000);
  const revision=f.saved().revision;b.send(packet);
  assert.equal(b.acks().length,2);assert.equal(f.saved().revision,revision);
  assert.equal(f.saved().data.activity.records.length,1);
});

test('deleting activity rotates the bridge history without changing the running timer or allowing old batches back',async t=>{
  const f=await fixture(t);seed(f);const b=bridge(f);f.click('#minimalToggle');const ctx=context(f);f.advance(10000);
  const packet={type:'batch',requestId:'old',epoch:ctx.epoch,records:[observation(ctx.active)]};
  b.send(packet);const before=withoutActivity(f),totals=f.totals();
  f.click('#activityClear');assert.ok(f.q('#confirmDialog').open);f.click('#confirmAccept');
  await until(()=>context(f).epoch!==ctx.epoch,'delete changes the history epoch');
  before.days[DAY].blocks.find(block=>block.id==='focus').activityRunId=context(f).active.runId;
  assert.equal(f.state().activity.records.length,0);assert.deepEqual(withoutActivity(f),before);assert.deepEqual(f.totals(),totals);
  assert.equal(context(f).active.startedAt,START+10000);
  const clear=b.sent.filter(p=>p.type==='clear').at(-1);assert.equal(clear.epoch,context(f).epoch);
  const count=b.acks().length;b.send(packet);assert.equal(b.acks().length,count);assert.equal(f.state().activity.records.length,0);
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

