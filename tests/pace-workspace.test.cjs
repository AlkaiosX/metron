'use strict';
/* Profiles, local recommendations and privacy through the real local app scripts.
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

function refresh(f){ f.eval('MetronPace.refresh()'); }
test('profile settings persist, expire after the deadline and leave an active countdown alone',async t=>{
 const f=await fixture(t); seed(f);
 f.click('#minimalToggle'); f.advance(MINUTE);
 const timer=f.state().timer;
 f.click('#systemTab');refresh(f);
 assert.equal(f.document.querySelectorAll('#paceProfiles [role=tooltip]').length,3);
 f.click('[data-pace="open-max"]');
 f.input('#paceUntil',TOMORROW);f.input('#paceStart-max','07:00');f.input('#paceEnd-max','21:00'); f.submit('#paceForm');
 assert.equal(f.q('#paceDialog').open,false);
 assert.equal(f.state().pace.mode,'max'); assert.equal(f.state().pace.max.end,'21:00');
 assert.deepEqual(f.state().timer,timer);
 assert.equal(f.eval("MetronPaceCore.profile(state.pace,'2026-12-11').mode"),'balanced');
 const other=await restore(t,f);assert.deepEqual(other.state().pace,f.state().pace);
});
test('automatic Greek work labels, minimum validation, override, target and actual time survive reload',async t=>{
 const f=await fixture(t);seed(f,{goals:[{id:'one',text:'ηλεκτρονική αλληλογραφία emails',done:false}]});
 f.click('#libraryShortcut');refresh(f);
 const edit='[data-pace-goal="one"]';
 assert.match(f.q(edit).textContent,/Shallow/);
 f.click(edit);change(f,'#paceType','deep');f.input('#paceMin','35');f.click('[data-pace="preset-30"]');
 f.submit('#paceForm');assert.equal(f.q('#paceDialog').open,true);assert.match(f.q('#paceError').textContent,/minimum/);
 f.input('#paceMin','5');f.submit('#paceForm');assert.equal(f.q('#paceDialog').open,false);
 f.click('#dailyTab');f.click(quickDirection('one'));await finish(f);
 const text='Compare plots <i>fixture only</i> & finish';
 f.input('#completionStep',text);assert.equal(f.w.MetronCompletionFeedback.hasDraft(),true);
 await answer(f);assert.equal(ledger(f).length,1);assert.deepEqual(ledger(f)[0].step,{id:'one',text});
 assert.equal(f.state().days[DAY].priorities[0].done,false);
 assert.ok(!JSON.stringify(f.summary()).includes('fixture only'));
 const other=await restore(t,f);
 assert.deepEqual(other.state().days[DAY].priorities[0].pace,{label:'deep',min:5,target:30});
 other.eval("selectBlock('next');MetronGoals.renderDirection()");other.click(quickDirection('one'));
 await until(()=>other.q('#paceResume').textContent.includes(text),'step returns on the same goal');
 assert.equal(other.q('#paceResume i'),null);assert.match(other.q('#paceResume').textContent,/5m left/);
 other.click('#weeklyTab');refresh(other);
 assert.match(other.q('#paceProgress').textContent,/100% deep/);
 assert.equal(other.document.querySelectorAll('.pace-matrix .is-minimum').length,1);
 other.eval("removeGoal(currentDate,'one')");refresh(other);
 assert.match(other.q('#paceProgress').textContent,/100% deep/);
});
test('the next step follows the selected actual goal, not the intended goal',async t=>{
 const f=await fixture(t);seed(f);
 f.click(quickDirection('figure'));await finish(f);f.click(goalSelector('methods'));
 change(f,'#completionStepGoal','methods'); f.input('#completionStep','Rewrite proof');
 await answer(f);
 assert.deepEqual(ledger(f)[0].step,{id:'methods',text:'Rewrite proof'});
 assert.equal(ledger(f)[0].goals[0].ms,12.5*MINUTE);
 assert.equal(f.eval('MetronPaceCore.nextStep(state.days,currentDate,getDay().priorities[0])'),'');
 assert.equal(f.eval('MetronPaceCore.nextStep(state.days,currentDate,getDay().priorities[1])'),'Rewrite proof');
});
test('storage failure leaves profile and goal settings uncommitted',async t=>{
 const f=await fixture(t);seed(f);
 f.click('#libraryShortcut');refresh(f);f.click('[data-pace-goal="figure"]');
 f.input('#paceTarget','55');f.storage.fail=true;f.submit('#paceForm');
 assert.equal(f.q('#paceDialog').open,true);assert.equal(f.state().days[DAY].priorities[0].pace,undefined);
 assert.ok(f.q('#paceError').textContent);
 const b=await fixture(t); seed(b); const before=b.state().pace;
 b.click('#paceFocus [data-pace="profile"]'); b.click('[data-pace="select-habit"]');b.storage.fail=true;b.submit('#paceForm');
 assert.deepEqual(b.state().pace,before);assert.ok(b.q('#paceDialog').open);
});
test('progress opens day goals and preserves a trial and its decision across reload',async t=>{
 const f=await fixture(t);seed(f);
 f.click('#weeklyTab');refresh(f);f.click('[data-pace="trial"]');
 const key='2026-12-07';
 assert.equal(f.state().pace.trials[key].status,'active');
 f.click('[data-pace="adjust-2026-12-07"]');f.input('#paceTrialText','Read <i>one page</i>');f.submit('#paceForm');
 assert.equal(f.q('#paceProgress i:not(.pace-bar i)'),null);
 assert.equal(f.state().pace.trials[key].status,'adjust');
 const other=await restore(t,f);assert.deepEqual(other.state().pace.trials,f.state().pace.trials);
 other.click('#weeklyTab');refresh(other);other.click('[data-pace-date="2026-12-11"]');
 assert.equal(other.w.MetronGoals.selectedDate,'2026-12-11');assert.equal(other.eval('currentView'),'plan');
});
test('plan ahead protects the timer, preserves targets, skips existing plans and can be undone',async t=>{
 const f=await fixture(t);seed(f,{goals:[{text:'Mail',id:'mail',done:true,pace:{min:5,target:15,label:'shallow'}}]});
 f.click('#minimalToggle');const timer=f.state().timer;
 f.click('#libraryShortcut');refresh(f);f.click('#pacePlan [data-pace="ahead"]');
 change(f,'#wpMode','goals');f.click('[data-wp-weeks="4"]');f.click('#wpApply');
 const next=f.state().days[TOMORROW];assert.equal(next.priorities.length,1);
 assert.equal(next.priorities[0].done,false);assert.equal(next.priorities[0].pace.target,15);
 assert.ok(Object.keys(f.state().days).length>=20);
 f.click('#wpUndo');assert.equal(f.state().days[TOMORROW],undefined);
 assert.deepEqual(f.state().timer,timer);
});
test('suggested Habit start opens a short preview without making changes',async t=>{
 const f=await fixture(t);seed(f);f.click('#systemTab');refresh(f);
 f.click('[data-pace="open-habit"]');f.input('#paceHabit','12');f.submit('#paceForm');
 const before=f.state().days[DAY].blocks;
 f.click('#libraryShortcut');refresh(f); f.click('#pacePlan [data-pace="quick"]');
 assert.equal(f.q('#qpBlockMinutes').value,'12');
 assert.deepEqual(f.state().days[DAY].blocks,before);assert.equal(f.state().timer,null);
});
test('a revised actual selection never silently transfers a typed step to a different goal',async t=>{
 const f=await fixture(t);seed(f);
 f.click(quickDirection('figure'));await finish(f);
 f.input('#completionStep','Only for the figure');f.click(goalSelector('figure'));f.click(goalSelector('methods'));
 assert.equal(f.q('#completionStep').value,'');
 f.click(goalSelector('methods'));f.click(goalSelector('figure'));
 assert.equal(f.q('#completionStep').value,'Only for the figure');await answer(f);
 assert.equal(ledger(f)[0].step.id,'figure');
});
test('erasing planner learning clears trial and next step text but retains goal times',async t=>{
 const f=await fixture(t);seed(f,{learning:true});f.click(quickDirection('figure'));await finish(f);
 f.input('#completionStep','Local follow-up');await answer(f);f.click('#weeklyTab');refresh(f);f.click('[data-pace="trial"]');
 assert.ok(ledger(f)[0].step.text);assert.equal(Object.keys(f.state().pace.trials).length,1);
 f.w.MetronAI.open('privacy');f.click('#aiEraseLearning');f.click('#confirmAccept');
 await until(()=>!ledger(f)[0].step,'next steps cleared');
 assert.deepEqual(f.state().pace.trials,{});assert.equal(ledger(f)[0].totalMs,25*MINUTE);
});
test('closing time protects free time, flags repeat conflicts and never changes the timer or the original calendar',async t=>{
 const f=await fixture(t); seed(f);
 const saved=f.state().days[DAY].blocks;
 f.click('#paceFocus [data-pace="profile"]');
 f.input('#paceStart-balanced','07:00');f.input('#paceEnd-balanced','11:00');f.submit('#paceForm');
 assert.ok(f.q('.focus-totals').classList.contains('pace-finished'));
 assert.match(f.q('#paceFocus').textContent,/time off/);
 f.click('#libraryShortcut');refresh(f);
 assert.match(f.q('#paceHoursNotice').textContent,/outside Balanced/);
 f.click('#pacePlan [data-pace="quick"]');
 assert.ok(!f.q('#qpDialog').open);f.click('#pacePlan [data-pace="ahead"]');
 assert.match(f.q('#wpDates').textContent,/Outside Balanced hours/);f.click('#wpClose');
 assert.deepEqual(f.state().days[DAY].blocks,saved);assert.equal(f.state().timer,null);
});
test('a day-level obstacle gives a scoped suggestion only after confirmed work, without turning on planner learning',async t=>{
 const f=await fixture(t);seed(f);
 f.eval("getDay().habit.friction='large'");
 f.click(quickDirection('figure'));await finish(f);await answer(f);
 f.eval("selectBlock('next');MetronGoals.renderDirection()");f.click(quickDirection('figure'));
 await until(()=>f.q('#paceResume').textContent.includes('two minutes'),'show a small action');
 assert.equal(f.state().assistant.consent.enabled,false);
 assert.equal(f.feedback().length,0);
 assert.match(f.q('#paceResume .pace-nudge').title,/Daily check-ins/);
 f.click('#minimalGoal');f.click(dialogDirection('methods'));
 await until(()=>!f.q('#paceResume .pace-nudge'),'avoid attributing the obstacle to other goals');
});

const cardTimes = card => [...card.querySelectorAll('dt,dd')].map(n=>n.textContent);
test('Progress shows daily and all-time confirmed shares for renamed goals, even across weeks and reload',async t=>{
 const f=await fixture(t);
 seed(f,{goals:[{...GOALS[0],origin:'2026-12-05:original'},GOALS[1]]});
 f.eval(`for (const [date,id,ms] of [['2026-12-05','original',3600000],['2026-12-08','later',35000]]) {
   const day=getDay(date), text='First draft';
   day.priorities=[{id,text,done:false,...(id==='later'?{origin:'2026-12-05:original'}:{})}];
   day.goalSessions=[{token:id,blockId:'old',completedAt:dateObj(date).getTime(),totalMs:ms,goals:[{id,text,ms}]}];
 } save()`);
 f.click(quickDirection('figure'));await finish(f);f.click(goalSelector('methods'));await answer(f);
 const g=await restore(t,f);
 g.click('#weeklyTab');refresh(g);
 const first=()=>g.q('#paceProgress .pace-goal-card');
 assert.equal(first().querySelector('h4').textContent,GOALS[0].text);
 assert.deepEqual(cardTimes(first()),['Today','12m 30s','All time','1h 13m 5s']);
 assert.deepEqual(cardTimes(g.document.querySelectorAll('.pace-goal-card')[1]),['Today','12m 30s','All time','12m 30s']);
 const picker=g.q('#paceGoalDate');
 picker.focus();
 change(g,'#paceGoalDate','2026-12-08');
 assert.equal(g.document.activeElement,picker);
 assert.deepEqual(cardTimes(first()),['8 Dec','35s','All time','1h 13m 5s']);
 g.click('[data-pace="trial"]');refresh(g);
 assert.equal(g.q('#paceGoalDate').value,'2026-12-08','repainting the same week keeps the chosen date');
 assert.deepEqual(cardTimes(first()),['8 Dec','35s','All time','1h 13m 5s']);
 change(g,'#paceGoalDate',TOMORROW);
 assert.deepEqual(cardTimes(first()),['10 Dec','0m','All time','1h 13m 5s']);
 g.click('#prevWeek');refresh(g);
 change(g,'#paceGoalDate','2026-12-05');
 assert.deepEqual(cardTimes(first()),['5 Dec','1h','All time','1h 13m 5s']);
 g.click('#nextWeek');refresh(g);
 assert.equal(g.q('#paceGoalDate').value,DAY);
 g.click('#paceProgress [data-pace-date="2026-12-08"]');
 assert.equal(g.w.MetronGoals.selectedDate,'2026-12-08');
});

test('Progress keeps removed goals with time, displays literal titles and handles subsecond shares',async t=>{
 const f=await fixture(t);seed(f,{goals:[]});
 f.eval(`const title='Private <em>draft</em> "notes"';
   getDay().goalSessions=[{token:'kept',blockId:'old',completedAt:Date.now(),totalMs:500,goals:[{id:'gone',text:title,ms:500}]}];
   save()`);
 f.click('#weeklyTab');refresh(f);
 const card=f.q('#paceProgress .pace-goal-card');
 assert.equal(card.querySelector('h4').textContent,'Private <em>draft</em> "notes"');
 assert.equal(card.querySelector('em'),null);
 assert.deepEqual(cardTimes(card),['Today','<1s','All time','<1s']);
 assert.match(card.querySelector('[data-pace-date="2026-12-09"]').getAttribute('aria-label'),/<1s/);
 assert.doesNotMatch(JSON.stringify(f.summary()),/Private|draft|notes/);
});

test('Progress date and page controls leave the active countdown, plan selection and saved record untouched',async t=>{
 const f=await fixture(t);seed(f);
 f.eval(`getDay('2026-12-08').priorities=Array.from({length:50},(_,i)=>({id:'goal'+i,text:'Day goal '+i,done:false}));save()`);
 f.click('#minimalToggle');f.advance(MINUTE);
 f.click('#weeklyTab');refresh(f);
 const selection=f.w.MetronGoals.selectedDate, timer=f.state().timer, record=f.w.localStorage.getItem('metron.local.record');
 change(f,'#paceGoalDate','2026-12-08');
 assert.equal(f.document.querySelectorAll('.pace-goal-card').length,50);
 f.click('[data-pace="goals-next"]');
 assert.equal(f.document.querySelectorAll('.pace-goal-card').length,3);
 assert.equal(f.q('#paceGoalDate').value,'2026-12-08');
 assert.deepEqual(cardTimes(f.q('.pace-goal-card')),['8 Dec','0m','All time','0m']);
 f.click('[data-pace="goals-prev"]');
 assert.equal(f.document.querySelectorAll('.pace-goal-card').length,50);
 assert.equal(f.w.MetronGoals.selectedDate,selection);
 assert.deepEqual(f.state().timer,timer);
 assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
});
