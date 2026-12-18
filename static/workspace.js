
'use strict';
/* Metron local planner. Optional friend summaries are separate from workspace saving.
   Method/source links open external pages only when clicked.
   Timer state is based on a deadline, rather than trusting background intervals.
   Only committed focus time + the live active segment are counted in totals. */
const STORAGE_KEY='thesisday.account.'+ThesisCloud.user.id+'.workspace';
const REFINED_STORAGE_KEY='thesisday.workspace.v4';
const PREVIOUS_STORAGE_KEY='thesisday.workspace.v3';
const OLDER_STORAGE_KEY='thesisday.workspace.v2';
const LEGACY_STORAGE_KEY='thesisday.workspace.v1';
const TYPE_LABELS={writing:'Writing',analysis:'Analysis / coding',reading:'Targeted reading',planning:'Planning / review',admin:'Admin',break:'Break',relax:'Relaxation',cooking:'Cooking / meals',exercise:'Exercise',life:'Life / errands',other:'Activity'};
const FOCUS_TYPES=new Set(['writing','analysis','reading','planning']);
const BREAK_REASONS=Object.freeze({food:'Food / drink',phone:'Phone call',urgent:'Something urgent',tired:'Feeling tired',other:'Other',unknown:'Not sure / no answer'});
const BREAK_RETENTION_MS=180*86400000;
const FEEDBACK_NOTE_LIMIT=1000;
const MAX_REPLANNED_BLOCKS=500;
const MAX_GOAL_SESSIONS=2000;
const MAX_HISTORY_DAYS=ThesisCloud.maxHistoryDays??2000;
const HISTORY_FULL='The 2,000-day history is full. Open a saved date or export your history before starting a new workspace.';
const ICONS={menu:'<path d="M4 6h16M4 12h16M4 18h16"/>','phone-off':'<path d="M8 3h8a2 2 0 0 1 2 2v10M6 9v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2M10 17h4M3 3l18 18"/>',layers:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',logo:'<path d="M5 5h5v14H5zM14 5h5v6h-5zM14 15h5v4h-5z" fill="currentColor" stroke="none"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-13 4h2m4 0h2"/>',database:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 4 16 4 16 0V5M4 12v7c0 4 16 4 16 0v-7"/>',plus:'<path d="M12 5v14M5 12h14"/>',check:'<path d="m5 12 4 4L19 6"/>',circle:'<circle cx="12" cy="12" r="8"/>',edit:'<path d="m15 5 4 4M4 20l5-1L20 8a2.8 2.8 0 0 0-4-4L5 15l-1 5Z"/>','chevron-left':'<path d="m14 6-6 6 6 6"/>','chevron-right':'<path d="m9 6 6 6-6 6"/>',play:'<path d="m8 5 11 7-11 7V5Z" fill="currentColor" stroke="none"/>',pause:'<path d="M7 5h3v14H7zm7 0h3v14h-3z" fill="currentColor" stroke="none"/>',reset:'<path d="M4 10a8 8 0 1 1 1 9M4 4v6h6"/>',expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',collapse:'<path d="M3 8h5V3m8 0v5h5M8 21v-5H3m18 0h-5v5"/>',coffee:'<path d="M4 8h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Zm13 1h2a3 3 0 0 1 0 6h-2M7 2v3m4-3v3m4-3v3"/>',compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2 6-6 2 2-6 6-2Z"/>',copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M15 8V4H4v11h4"/>',archive:'<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v13h14V8m-10 4h6"/>',x:'<path d="m6 6 12 12M6 18 18 6"/>',trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',up:'<path d="M12 20V4m-6 6 6-6 6 6"/>',down:'<path d="M12 4v16m-6-6 6 6 6-6"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5"/>'};
Object.assign(ICONS,{"leaf": "<path d=\"M20 3C12 3 4 6 4 13c0 5 7 7 11 3 3-3 4-8 5-13Z\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M3 22c2-8 6-11 12-15\" stroke=\"currentColor\"/><path d=\"M7 16c2-4 4-6 8-9\" stroke=\"#f8faf8\" stroke-width=\"1\"/>", "grid": "<rect x=\"3\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.3\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.3\"/><rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.3\"/><rect x=\"14\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.3\"/>", "habit": "<path d=\"m4 13 5 5L20 5\"/><path d=\"M20 12a8 8 0 1 1-8-8\"/>", "chart": "<rect x=\"4\" y=\"13\" width=\"3\" height=\"8\" rx=\"1\"/><rect x=\"10.5\" y=\"8\" width=\"3\" height=\"13\" rx=\"1\"/><rect x=\"17\" y=\"3\" width=\"3\" height=\"18\" rx=\"1\"/>", "note": "<path d=\"M14 3H5v18h14V8l-5-5Zm0 0v5h5M8 12h8m-8 4h6\"/>", "book": "<path d=\"M12 5v15M3 4h5a5 5 0 0 1 4 2 5 5 0 0 1 4-2h5v15h-5a5 5 0 0 0-4 2 5 5 0 0 0-4-2H3V4Z\"/>", "clock": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5h4\"/>", "flame": "<path d=\"M13 2s1 5-3 8c0-3-2-4-2-4s-5 6-4 11c1 7 15 7 16-1 1-4-2-8-4-10 0 4-2 6-2 6s2-6-1-10Z\" fill=\"currentColor\" stroke=\"none\"/>", "check-badge": "<circle cx=\"12\" cy=\"12\" r=\"9\" fill=\"currentColor\" stroke=\"none\"/><path d=\"m8 12 3 3 5-6\" stroke=\"white\" stroke-width=\"2\"/>", "search": "<circle cx=\"10.5\" cy=\"10.5\" r=\"6.5\"/><path d=\"m16 16 5 5\"/>", "settings": "<path d=\"m9 3 1-1h4l1 3 3 1 3 2-1 3v3l1 3-3 2-3 1-1 2h-4l-1-3-3-1-3-2 1-3v-3L3 7l3-2 3-1Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>", "more": "<circle cx=\"5\" cy=\"12\" r=\"1\" fill=\"currentColor\"/><circle cx=\"12\" cy=\"12\" r=\"1\" fill=\"currentColor\"/><circle cx=\"19\" cy=\"12\" r=\"1\" fill=\"currentColor\"/>", "grip": "<path d=\"M8 5h.01M8 10h.01M8 15h.01M8 20h.01M14 5h.01M14 10h.01M14 15h.01M14 20h.01\" stroke-width=\"2.5\"/>", "info": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 11v6m0-10v.1\"/>", "chevron-down": "<path d=\"m6 9 6 6 6-6\"/>", "code": "<path d=\"m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16\"/>"});
Object.assign(ICONS,{
 bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
 'bell-off':'<path d="M9 3.8A6 6 0 0 1 18 8c0 2.4.3 4 .8 5.2M6 8c0 7-3 7-3 9h14M10 21h4M3 3l18 18"/>'
});
const $=id=>document.getElementById(id);
const icon=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]||ICONS.circle}</svg>`;
const escapeHtml=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const uid=()=>globalThis.crypto?.randomUUID?.()||'id-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
function dateKey(d=new Date()){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
function dateObj(key){return new Date(`${key}T12:00:00`);}
function validDate(key){return typeof key==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(key)&&key>='1900-01-01'&&key<='2200-12-31'&&!isNaN(dateObj(key))&&dateKey(dateObj(key))===key;}
function shiftDate(key,offset){const d=dateObj(key);d.setDate(d.getDate()+offset);return dateKey(d);}
function monday(key){const d=dateObj(key);d.setDate(d.getDate()-((d.getDay()+6)%7));return dateKey(d);}
function prettyDate(key,options){return dateObj(key).toLocaleDateString('en-GB',options);}
function duration(ms){const mins=Math.floor(Math.max(0,ms)/60000);if(ms>0&&mins===0)return '<1m';return mins>=60?`${Math.floor(mins/60)}h${mins%60?' '+mins%60+'m':''}`:`${mins}m`;}
function clock(ms){const s=Math.ceil(Math.max(0,ms)/1000);return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;}
function cleanText(value,max=5000){return typeof value==='string'?value.slice(0,max):'';}
function feedbackNote(value){return (typeof value==='string'?value.trim().slice(0,FEEDBACK_NOTE_LIMIT):'').replace(/[\uD800-\uDBFF]$/,'');}
function finiteNumber(value,min,max,fallback){return typeof value==='number'&&Number.isFinite(value)?Math.min(max,Math.max(min,value)):fallback;}
const defaultPlan=()=>[
 {title:'Focused work',type:'writing',minutes:90,output:'Make progress on one clearly defined piece of work.'},
 {title:'Step away from the screen',type:'break',minutes:15,output:'Take a proper break. No email or extra tasks.'},
 {title:'Continue what matters',type:'analysis',minutes:90,output:'One task, with a clear place to start.'}
];
function freshBlock(spec){return {id:uid(),startMinute:null,lockedSlot:null,title:spec.title,type:spec.type,minutes:spec.minutes,output:spec.output||'',entryAction:spec.entryAction||'',remainingMs:spec.minutes*60000,trackedMs:0,goalRunStartMs:0,workExtraMs:0,breakExtraMs:0,breakBeforeMs:0,done:false,completedAt:null,completionFeedback:null,feedbackRun:null,activityRunId:null};}
/* Schema 3 (backward-compatible with v1/v2): scheduled-day history is separate from outputs and timer totals.
   Legacy v1 data is read but never overwritten by this edition. */
const WEEKDAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const FRICTION_LABELS = {clear:'Nothing in particular',unclear:'Unclear next action',large:'Task too large',distraction:'Distractions',energy:'Low energy / too much planned',cue:'Cue did not fit',other:'Something else'};
function freshRoutine() {
 return {configured:false,startedOn:dateKey(),identity:'I am someone who makes time for what matters.',cue:'put my morning coffee on the desk',time:'09:00',location:'at my desk',action:'Open my work and take one small step.',entryMinutes:2,prep:['Work file open','Phone away; email closed'],enjoyment:'my favourite instrumental playlist',reward:'Step outside with a fresh drink.',timeGoalMinutes:null,dashboardHabits:defaultQuickHabits(),schedule:[{from:dateKey(),days:[1,2,3,4,5]}]};
}
function normalizeRoutine(raw) {
 const r=freshRoutine(); if(!raw||typeof raw!=='object')return r;
 for(const key of ['identity','cue','location','action','enjoyment','reward']) if(typeof raw[key]==='string')r[key]=cleanText(raw[key],key==='cue'?180:key==='location'?120:240).trim();
 if(!r.identity)r.identity=freshRoutine().identity;if(!r.cue)r.cue=freshRoutine().cue;if(!r.action)r.action=freshRoutine().action;
 r.timeGoalMinutes=normalizeTimeGoal(raw.timeGoalMinutes);
 r.dashboardHabits=normalizeQuickHabits(raw.dashboardHabits);
 r.configured=raw.configured===true;r.startedOn=validDate(raw.startedOn)&&raw.startedOn<=dateKey()?raw.startedOn:dateKey();
 r.time=typeof raw.time==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time)?raw.time:'';
 r.entryMinutes=raw.entryMinutes===1?1:2;
 if(Array.isArray(raw.prep))r.prep=[cleanText(raw.prep[0],120),cleanText(raw.prep[1],120)];
 if(Array.isArray(raw.schedule)) {
  const byDate=new Map();
  for(const x of raw.schedule.slice(0,2000))if(x&&validDate(x.from)&&Array.isArray(x.days))byDate.set(x.from,{from:x.from,days:[...new Set(x.days.filter(n=>Number.isInteger(n)&&n>=0&&n<=6))].sort()});
  if(byDate.size)r.schedule=[...byDate.values()].sort((a,b)=>a.from.localeCompare(b.from));
 }
 if(!r.schedule.some(x=>x.from<=r.startedOn))r.schedule.unshift({from:r.startedOn,days:[1,2,3,4,5]});
 return r;
}
function freshHabit(minutes=2) {
 return {confirmedAt:null,action:'',evidence:'',mode:'auto',prep:[false,false],entryMinutes:minutes===1?1:2,remainingMs:(minutes===1?1:2)*60000,entryTrackedMs:0,resetReady:false,friction:''};
}
function normalizeHabit(raw,minutes=2,key=dateKey()) {
 const h=freshHabit(minutes);if(!raw||typeof raw!=='object')return h;
 h.entryMinutes=raw.entryMinutes===1?1:raw.entryMinutes===2?2:h.entryMinutes;
 h.remainingMs=finiteNumber(raw.remainingMs,0,h.entryMinutes*60000,h.entryMinutes*60000);h.entryTrackedMs=finiteNumber(raw.entryTrackedMs,0,1e12,0);
 h.confirmedAt=key<=dateKey()&&typeof raw.confirmedAt==='number'&&Number.isFinite(raw.confirmedAt)&&raw.confirmedAt>0&&raw.confirmedAt<=Date.now()+60000?raw.confirmedAt:null;
 h.action=cleanText(raw.action,240);h.evidence=cleanText(raw.evidence,300);h.mode=['work','rest'].includes(raw.mode)?raw.mode:'auto';
 h.prep=[raw.prep?.[0]===true,raw.prep?.[1]===true];h.resetReady=raw.resetReady===true;h.friction=Object.hasOwn(FRICTION_LABELS,raw.friction)?raw.friction:'';
 return h;
}
function normalizeEntryTimer(raw,target) {
 if(!raw||!validDate(raw.date)||raw.date>dateKey()||target.timer)return null;
 const h=target.days[raw.date]?.habit;
 if(!h||typeof raw.startedAt!=='number'||typeof raw.deadline!=='number'||!Number.isFinite(raw.startedAt)||!Number.isFinite(raw.deadline)||raw.startedAt<=0||raw.startedAt>Date.now()+60000||raw.deadline<=raw.startedAt)return null;
 if(raw.deadline-raw.startedAt>h.entryMinutes*60000+1||Math.abs((raw.deadline-raw.startedAt)-h.remainingMs)>2)return null;
 return {date:raw.date,startedAt:raw.startedAt,deadline:raw.deadline};
}

function freshState(){return {planner:MetronCore.normalizePlanner(),app:'thesisday',version:4,ui:normalizeWorkspaceUI(),template:defaultPlan(),days:{},weeks:{},parking:[],timer:null,entryTimer:null,routine:freshRoutine(),breakFlow:{active:null,ready:null,history:[]},focusReturn:null,activity:MetronActivityCore.fresh(uid())};}
function normalizeBreakPlan(raw,fallbackDate){return raw&&validDate(raw.date)&&['before','inside'].includes(raw.placement)?{date:raw.date,blockId:typeof raw.blockId==='string'&&/^[-\w]{1,100}$/.test(raw.blockId)?raw.blockId:'',placement:raw.placement}:{date:fallbackDate,blockId:'',placement:'before'};}
function normalizeBreakFlow(raw,now=Date.now()){
 const out={active:null,ready:null,history:[]},id=value=>typeof value==='string'&&/^[-\w]{1,100}$/.test(value),time=value=>Number.isSafeInteger(value)&&value>0&&value<=now+60000;
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return out;
 const seen=new Set();
 for(const item of Array.isArray(raw.history)?raw.history.slice(-500):[]){
  if(!item||!id(item.token)||seen.has(item.token)||!validDate(item.date)||!time(item.startedAt)||!time(item.endedAt)||item.endedAt<item.startedAt||item.endedAt<now-BREAK_RETENTION_MS)continue;
  seen.add(item.token);const sourceKind=['block','entry'].includes(item.sourceKind)?item.sourceKind:'none';
  out.history.push({token:item.token,date:item.date,startedAt:item.startedAt,endedAt:item.endedAt,durationMs:Math.min(BREAK_RETENTION_MS,item.endedAt-item.startedAt),reason:Object.hasOwn(BREAK_REASONS,item.reason)?item.reason:'unknown',note:item.reason==='other'?feedbackNote(item.note):'',sourceKind,blockId:sourceKind==='block'&&id(item.blockId)?item.blockId:''});
 }
 const active=raw.active;
 if(active&&id(active.token)&&!seen.has(active.token)&&validDate(active.date)&&time(active.startedAt)){
  const r=active.resume,resume=r&&['block','entry'].includes(r.kind)&&validDate(r.date)&&(r.kind!=='block'||id(r.blockId))?{kind:r.kind,date:r.date,...(r.kind==='block'?{blockId:r.blockId}:{})}:null;
  out.active={token:active.token,date:active.date,startedAt:active.startedAt,phase:active.phase==='reason'?'reason':'resting',resume,plan:normalizeBreakPlan(active.plan,active.date)};
  const carry=active.carry;if(carry&&id(carry.token)&&validDate(carry.date)&&id(carry.blockId)&&time(carry.startedAt)&&time(carry.endedAt)&&carry.endedAt>=carry.startedAt&&carry.endedAt<=active.startedAt)out.active.carry={token:carry.token,date:carry.date,blockId:carry.blockId,startedAt:carry.startedAt,endedAt:carry.endedAt};
 }
 const ready=raw.ready;
 if(ready&&id(ready.token)&&['break','entry','wellness'].includes(ready.kind)&&validDate(ready.date)&&id(ready.sourceId)&&time(ready.completedAt)){out.ready={token:ready.token,kind:ready.kind,date:ready.date,sourceId:ready.sourceId,completedAt:ready.completedAt,waiting:ready.waiting===true};if(ready.kind==='break'&&ready.waiting===true)out.ready.extensionStartedAt=ready.completedAt;}
 return out;
}
function normalizeFeedbackRun(raw,b){
 if(!raw||!FOCUS_TYPES.has(b.type)||b.done||!Number.isFinite(raw.startedAt)||raw.startedAt<=0||raw.startedAt>Date.now()+60000||!Number.isFinite(raw.trackedAtStart)||raw.trackedAtStart<0||raw.trackedAtStart>b.trackedMs)return null;
 return {startedAt:raw.startedAt,trackedAtStart:raw.trackedAtStart};
}
function normalizeCompletionFeedback(raw,b){
 if(!raw||!b.done||!FOCUS_TYPES.has(b.type)||typeof raw.token!=='string'||!/^[-\w]{1,100}$/.test(raw.token)||!Number.isFinite(raw.completedAt)||raw.completedAt<=0||raw.completedAt>Date.now()+60000||raw.completedAt!==b.completedAt)return null;
 const answered=[-1,0,1].includes(raw.rating)&&Number.isFinite(raw.answeredAt)&&raw.answeredAt>=raw.completedAt&&raw.answeredAt<=Date.now()+60000;
 const out={token:raw.token,completedAt:raw.completedAt,rating:answered?raw.rating:null,answeredAt:answered?raw.answeredAt:0,note:answered?feedbackNote(raw.note):''},t=raw.timing;
 if(MetronActivityCore.idOK(raw.activityRunId))out.activityRunId=raw.activityRunId;
 // Goal accounting is part of the local checklist, independent of optional
 // learning. Older completions without a snapshot never acquire guessed time.
 out.goalDurationMs=typeof raw.goalDurationMs==='number'&&Number.isFinite(raw.goalDurationMs)&&raw.goalDurationMs>=0&&raw.goalDurationMs<=b.trackedMs?raw.goalDurationMs:0;
 if(t&&Number.isFinite(t.startedAt)&&t.startedAt>0&&Number.isFinite(t.stoppedAt)&&t.stoppedAt>=t.startedAt&&t.stoppedAt<=raw.completedAt&&Number.isFinite(t.trackedMs)&&t.trackedMs>0&&t.trackedMs<=b.trackedMs&&t.trackedMs<=t.stoppedAt-t.startedAt+1)out.timing={startedAt:t.startedAt,stoppedAt:t.stoppedAt,trackedMs:t.trackedMs};
 return out;
}
function goalId(value){return typeof value==='string'&&/^[-\w]{1,100}$/.test(value);}
// A direction is a snapshot for this countdown. Only a confirmed allocation earns time.
function goalSnapshot(goal){
 const text=cleanText(goal?.text,300).trim();
 return goalId(goal?.id)&&text?{id:goal.id,text}:null;
}
function archivedLabel(goal){
 return ['deep','shallow','unknown'].includes(goal?.label)?{label:goal.label}:{};
}
function goalShares(goals,totalMs){
 const share=goals.length?totalMs/goals.length:0;let allocated=0;
 return goals.map((goal,index)=>{const ms=index===goals.length-1?Math.max(0,totalMs-allocated):share;allocated+=ms;return {id:goal.id,text:goal.text,ms,...archivedLabel(goal),...(goal.origin?{origin:goal.origin}:{})};});
}
function normalizeGoalSessions(raw,now=Date.now(),date){
 if(!Array.isArray(raw))return [];
 if(raw.length>MAX_GOAL_SESSIONS)throw Error('Too many saved goal sessions in this day.');
 const seen=new Set(),out=[];
 for(const row of raw){
  if(!row||!goalId(row.token)||seen.has(row.token)||!goalId(row.blockId)||!Number.isFinite(row.completedAt)||row.completedAt<=0||row.completedAt>now+60000||!Number.isFinite(row.totalMs)||row.totalMs<0||row.totalMs>1e12||!Array.isArray(row.goals)||row.goals.length>50)continue;
  const ids=new Set(),goals=[];let valid=true;
  for(const goal of row.goals){
   const text=cleanText(goal?.text,300).trim();
   if(!goalId(goal?.id)||!text){valid=false;break;}
   if(ids.has(goal.id))continue;ids.add(goal.id);goals.push({id:goal.id,text,...archivedLabel(goal),...MetronPaceCore.goalOrigin(goal.origin,date)});
  }
  if(!valid)continue;
  const session={token:row.token,blockId:row.blockId,completedAt:row.completedAt,totalMs:row.totalMs,goals:goalShares(goals,row.totalMs)};
  const intended=goalSnapshot(row.intendedGoal);
  if(intended)session.intendedGoal=intended;
  if(row.step && goals.some(g=>g.id===row.step.id) && typeof row.step.text==='string')
   session.step={id:row.step.id,text:cleanText(row.step.text,240).trim()};
  seen.add(row.token);out.push(session);
 }
 return out;
}
function normalizeGoalRunStart(raw,block){
 if(typeof raw==='number'&&Number.isFinite(raw)&&raw>=0&&raw<=block.trackedMs)return raw;
 // A legacy paused countdown identifies only its current run. Completed old
 // blocks have no reliable run boundary and receive no retrospective credit.
 const elapsed=block.done?0:Math.max(0,block.minutes*60000-block.remainingMs);
 return Math.max(0,block.trackedMs-Math.min(block.trackedMs,elapsed));
}
function beginGoalRun(block){
 if(!FOCUS_TYPES.has(block.type))return;
 if(block.remainingMs===block.minutes*60000)block.goalRunStartMs=block.trackedMs;
 else block.goalRunStartMs=normalizeGoalRunStart(block.goalRunStartMs,block);
}
function goalChoices(date){
 if(!validDate(date))return [];
 const day=state.days[date],totals=new Map();
 for(const session of day?.goalSessions||[])for(const goal of session.goals)totals.set(goal.id,(totals.get(goal.id)||0)+goal.ms);
 return (day?.priorities||[]).map(goal=>({...goal,trackedMs:totals.get(goal.id)||0}));
}
// The checklist can be reordered explicitly. Otherwise put today's additions
// first, including on upgrade when older entries already precede new ones.
function planOrder(day,items){
 return day?.customGoalOrder ? items : [...items.filter(g=>!g.origin),...items.filter(g=>g.origin)];
}
function planGoalChoices(date){
 return planOrder(state.days[date],goalChoices(date));
}
const goalTitleKey=text=>text.trim().normalize('NFC').replace(/\s+/gu,' ').toLowerCase();
// Explicitly retyping a same-day name can reuse its settings without
// creating a duplicate. Prefer an open copy when both exist.
function typedGoalMatch(date,text){
 const key=goalTitleKey(text);
 const matches=key&&state.days[date]?.priorities.filter(g=>goalTitleKey(g.text)===key);
 return matches ? matches.find(g=>!g.done)||matches[0] : undefined;
}
function earlierGoalDays(date){
 return [shiftDate(date,-1),shiftDate(date,-2)];
}
// Dismissals are scoped to the previous two dates. Store only date/ID pairs,
// never titles or a permanent blacklist which might hide a new task.
function dismissedRefs(raw,date){
 if(!Array.isArray(raw))return {};
 const days=earlierGoalDays(date);
 const refs=raw.slice(0,100).filter(x=>typeof x==='string'&&x[10]===':'&&days.includes(x.slice(0,10))&&goalId(x.slice(11)));
 return refs.length?{dismissedGoals:[...new Set(refs)]}:{};
}
function dismissEarlierCopies(date,goal){
 const refs=new Set(state.days[date]?.dismissedGoals);
 const names=new Set([goalTitleKey(goal.text)]),origins=new Set([goal.origin]);
 for(const source of earlierGoalDays(date)){
  for(const item of state.days[source]?.priorities||[]){
   const ref=source+':'+item.id,origin=item.origin||ref,key=goalTitleKey(item.text);
   if(names.has(key)||origins.has(origin)){
    refs.add(ref);origins.add(origin);names.add(key);
   }
  }
 }
 return dismissedRefs([...refs],date);
}
// Never create a date while browsing. A checked, renamed or dismissed goal
// still shadows its older copies so they cannot return as suggestions.
function recentGoalChoices(date){
 const day=state.days[date];
 if(!day||day.priorities.length>=50)return [];
 const names=new Set(day.priorities.map(g=>goalTitleKey(g.text)));
 const origins=new Set(day.priorities.map(g=>g.origin).filter(Boolean));
 const [yesterday,prior]=earlierGoalDays(date),open=[];
 const hidden=new Set([...(day.dismissedGoals||[]),...(state.days[yesterday]?.dismissedGoals||[])]);
 for(const source of [yesterday,prior]){
  const goals=state.days[source]?.priorities||[];
  for(const done of [false,true])for(const goal of goals){
   if(!!goal.done!==done)continue;
   const key=goalTitleKey(goal.text),ref=source+':'+goal.id,origin=goal.origin||ref;
   if(!done&&key&&!names.has(key)&&!origins.has(origin)&&!hidden.has(ref))open.push({source,goal});
   names.add(key);origins.add(origin);
  }
 }
 return open;
}
function hideRecentGoal(date,recent){
 if(!validDate(date)||!recent||!recentGoalChoices(date).some(r=>r.source===recent.source&&r.goal===recent.goal))
  return {ok:false,message:'The earlier goals changed. Review the list and try again.'};
 if(ThesisCloud.locked||ThesisCloud.pending||saveBlocked)return {ok:false,message:'Review local saving before changing goals.'};
 return commitGoalList(date,state.days[date].priorities,'Suggestion hidden.',null,null,dismissEarlierCopies(date,recent.goal));
}
function goalFeedbackInfo(item){
 const marker=item?.block?.completionFeedback,day=state.days[item?.date];
 if(!marker||marker.token!==item.token||!day?.blocks.includes(item.block)||!FOCUS_TYPES.has(item.block.type))return {totalMs:0,selectedIds:[]};
 const saved=(day.goalSessions||[]).find(row=>row.token===item.token);
 const totalMs=typeof marker.goalDurationMs==='number'&&Number.isFinite(marker.goalDurationMs)&&marker.goalDurationMs>=0&&marker.goalDurationMs<=item.block.trackedMs?marker.goalDurationMs:0;
 if(saved)return {totalMs:saved.totalMs,selectedIds:saved.goals.map(goal=>goal.id)};
 const duration=totalMs+confirmedWorkMs(item),planned=item.block.intendedGoal?.id;
 const suggest=duration>0&&planned&&day.priorities.some(g=>g.id===planned);
 return {totalMs:duration,selectedIds:suggest?[planned]:[]};
}
function buildGoalSession(item,goalIds){
 const day=state.days[item?.date],block=day?.blocks.find(b=>b.id===item?.block?.id),marker=block?.completionFeedback;
 if(!validDate(item?.date)||block!==item.block||!block?.done||!FOCUS_TYPES.has(block.type)||!marker||marker.token!==item.token||marker.completedAt!==block.completedAt)throw Error('This work block changed. Reopen its feedback before saving goals.');
 if(!Array.isArray(goalIds)||goalIds.length>50||goalIds.some(id=>!goalId(id)))throw Error('Choose goals from this work block’s day.');
 const ids=[...new Set(goalIds)],saved=(day.goalSessions||[]).find(row=>row.token===item.token);
 if(saved){
  if(saved.blockId!==block.id||saved.goals.length!==ids.length||saved.goals.some(goal=>!ids.includes(goal.id)))throw Error('This block’s goal time was already saved. Reload the latest workspace.');
  return structuredClone(saved);
 }
 if((day.goalSessions||[]).length>=MAX_GOAL_SESSIONS)throw Error('This day has reached its saved goal-session limit. Export your workspace before adding more.');
 const goals=ids.map(id=>day.priorities?.find(goal=>goal.id===id));
 if(goals.some(goal=>!goal))throw Error('A selected goal is no longer on this day’s list. Review your selection.');
 const {totalMs}=goalFeedbackInfo(item);
 if(totalMs>1e12)throw Error('This work block has too much recorded time to allocate.');
 const session={token:item.token,blockId:block.id,completedAt:marker.completedAt,totalMs,goals:goalShares(goals,totalMs)};
 const intended=goalSnapshot(block.intendedGoal);
 if(intended)session.intendedGoal=intended;
 return session;
}
function commitGoalList(date,priorities,message,id,directionBlock=null,changes={}){
 const owner=state,oldDay=state.days[date],nextDay={...(oldDay||freshDay(state,[])),...changes,priorities};
 // A custom goal and the block that references it must survive or roll back together.
 if(directionBlock){
  const goal=priorities.find(g=>g.id===id);
  if(!oldDay?.blocks.includes(directionBlock)||!FOCUS_TYPES.has(directionBlock.type)||directionBlock.done||
     (runningFor(directionBlock,date)&&remaining(directionBlock,date)<=0)||(id!==null&&!goal)){
   return {ok:false,message:'This block or goal has changed. Choose a goal again.'};
  }
  const nextBlock={...directionBlock};
  if(goal)nextBlock.intendedGoal=goalSnapshot(goal);
  else delete nextBlock.intendedGoal;
  nextDay.blocks=oldDay.blocks.map(block=>block===directionBlock?nextBlock:block);
 }else if(oldDay&&id){
  // Follow Plan edits until work begins. Retain the original title once work has started.
  const goal=priorities.find(g=>g.id===id);
  if(!goal){
   const removed=oldDay.priorities.find(g=>g.id===id);
   if(archivedLabel(removed?.pace).label){
    const fixed=removed.pace.label;
    nextDay.goalSessions=(oldDay.goalSessions||[]).map(s=>({...s,goals:s.goals.map(g=>g.id===id?{...g,label:fixed}:g)}));
   }
  }
  nextDay.blocks=oldDay.blocks.map(block=>{
   if(block.intendedGoal?.id!==id||block.done||runningFor(block,date)||
      block.remainingMs!==block.minutes*60000||(!goal?.done&&goal?.text===block.intendedGoal.text))return block;
   const updated={...block};
   if(goal&&!goal.done)updated.intendedGoal=goalSnapshot(goal);
   else delete updated.intendedGoal;
   return updated;
  });
 }
 state.days[date]=nextDay;
 try{
  save();
  if(owner===state&&storageOK&&!ThesisCloud.pending&&!ThesisCloud.locked&&!saveBlocked)return {ok:true,message,id};
 }catch(_){storageOK=false;}
 if(owner===state){
  if(oldDay)state.days[date]=oldDay;else delete state.days[date];
  try{ThesisCloud.queue(state);}catch(_){}
  window.MetronGoals?.changed();
 }
 return {ok:false,message:'Your goal change was not saved. Review local saving, then try again.'};
}
function saveGoal(date,change,directionBlock=null){
 const fail=message=>({ok:false,message});
 if(!validDate(date)||!change||typeof change!=='object'||Array.isArray(change))return fail('Choose a valid day and enter a goal.');
 if(ThesisCloud.locked||ThesisCloud.pending||saveBlocked)return fail('Review local saving before changing goals.');
 if(historyFullFor(date))return fail(HISTORY_FULL);
 const goals=state.days[date]?.priorities||[],editing=Object.hasOwn(change,'id'),old=editing?goals.find(goal=>goal.id===change.id):null;
 if(editing&&!old)return fail('This goal is no longer on this day’s list.');
 const text=Object.hasOwn(change,'text')?cleanText(change.text,300).trim():old?.text||'';
 if(!text)return fail('Enter a goal before saving it.');
 if(Object.hasOwn(change,'done')&&typeof change.done!=='boolean')return fail('Choose whether this goal is complete.');
 if(!editing&&goals.length>=50)return fail('This day already has 50 goals. Remove one before adding another.');
 if(!editing&&change.label!==undefined&&!['auto','deep','shallow','unknown'].includes(change.label))return fail('Choose a valid work type.');
 const prefs=MetronPaceCore.goalPrefs(editing?old.pace:change);
 const goal={...prefs,id:old?.id||uid(),text,done:Object.hasOwn(change,'done')?change.done:old?.done||false,...MetronPaceCore.goalOrigin(editing?old.origin:change.origin,date)};
 if(old&&old.text===goal.text&&old.done===goal.done)return {ok:true,message:'Goal is already saved.',id:goal.id};
 return commitGoalList(date,editing?goals.map(item=>item.id===goal.id?goal:item):[...goals,goal],editing?'Goal updated.':'Goal added.',goal.id,directionBlock);
}
function chooseBlockGoal(date,block,{id,text,label,recent}){
 if(!block||!validDate(date)||!state.days[date]?.blocks.includes(block))return {ok:false,message:'Choose an available focus block.'};
 if(ThesisCloud.locked||ThesisCloud.pending||saveBlocked)return {ok:false,message:'Review local saving before changing goals.'};
 const goals=state.days[date]?.priorities||[];
 if(recent){
  const match=recentGoalChoices(date).find(row=>row.source===recent.source&&row.goal===recent.goal);
  if(!match)return {ok:false,message:'The recent goals changed. Reopen the list to choose again.'};
  const prefs=match.goal.pace;
  return saveGoal(date,{text:match.goal.text,origin:match.goal.origin||match.source+':'+match.goal.id,label:prefs?.label,min:prefs?.min,target:prefs?.target},block);
 }
 if(text!==undefined){
  const name=cleanText(text,300).trim();
  if(!name)return {ok:false,message:'Enter a goal first.'};
  const match=typedGoalMatch(date,name);
  if(!match)return saveGoal(date,{text:name,label},block);
  id=match.id;
 }
 if(text===undefined&&id!==null&&!goals.some(g=>g.id===id&&!g.done))return {ok:false,message:'Choose an open goal from this plan.'};
 return commitGoalList(date,goals,'Direction saved.',id,block);
}
function removeGoal(date,id){
 if(!validDate(date)||!goalId(id))return {ok:false,message:'Choose a valid goal.'};
 if(ThesisCloud.locked||ThesisCloud.pending||saveBlocked)return {ok:false,message:'Review local saving before changing goals.'};
 const goals=state.days[date]?.priorities||[];
 const removed=goals.find(goal=>goal.id===id);
 if(!removed)return {ok:false,message:'This goal is no longer on this day’s list.'};
 return commitGoalList(date,goals.filter(goal=>goal.id!==id),'Goal removed. Its recorded time is kept.',id,null,dismissEarlierCopies(date,removed));
}
function reorderGoals(date,orderedIds,expectedIds){
 const fail=message=>({ok:false,message});
 if(!validDate(date)||!Array.isArray(orderedIds)||!Array.isArray(expectedIds)||orderedIds.length>50||expectedIds.length>50)return fail('Choose a valid goal order.');
 orderedIds=Array.from(orderedIds);expectedIds=Array.from(expectedIds);
 if(orderedIds.some(id=>!goalId(id))||expectedIds.some(id=>!goalId(id)))return fail('Choose a valid goal order.');
 if(ThesisCloud.locked||ThesisCloud.pending||saveBlocked)return fail('Review local saving before changing goals.');
 const day=state.days[date],goals=planOrder(day,day?.priorities||[]),currentIds=goals.map(goal=>goal.id);
 // A drop belongs to the exact list that was picked up. Never overwrite an
 // intervening reorder or lose a goal added while that gesture was in progress.
 if(expectedIds.length!==goals.length||currentIds.some((id,index)=>id!==expectedIds[index]))return fail('The goal list changed. Review its current order and try again.');
 const byId=new Map(goals.map(goal=>[goal.id,goal]));
 if(orderedIds.length!==goals.length||new Set(orderedIds).size!==orderedIds.length||orderedIds.some(id=>!byId.has(id)))return fail('Reorder the existing goals without adding or removing any.');
 if(currentIds.every((id,index)=>id===orderedIds[index]))return {ok:true,message:'Goal order is already saved.'};
 return commitGoalList(date,orderedIds.map(id=>byId.get(id)),'Goal order saved.',null,null,{customGoalOrder:true});
}
/* A return record is created by a real countdown completion, never inferred
   from old completed blocks. Its timing snapshot survives reloads unchanged. */
function normalizeFocusReturn(raw,target,now=Date.now()){
 const id=value=>typeof value==='string'&&/^[-\w]{1,100}$/.test(value),stamp=value=>Number.isSafeInteger(value)&&value>0&&value<=now+60000;
 if(!raw||!id(raw.token)||!validDate(raw.date)||!id(raw.blockId)||!id(raw.completionToken)||!stamp(raw.completedAt)||!['awaiting','captured','resume'].includes(raw.phase))return null;
 const source=target.days[raw.date]?.blocks.find(b=>b.id===raw.blockId);
 if(!source?.done||!FOCUS_TYPES.has(source.type)||source.completedAt!==raw.completedAt||source.completionFeedback?.token!==raw.completionToken)return null;
 const returnedAt=raw.returnedAt===0?0:stamp(raw.returnedAt)&&raw.returnedAt>=raw.completedAt?raw.returnedAt:null;
 if(returnedAt===null||raw.phase!=='awaiting'&&!returnedAt||typeof raw.planKey!=='string'||!raw.planKey||raw.planKey.length>128000)return null;
 if(raw.breakId!==''&&!id(raw.breakId)||raw.nextId!==''&&!id(raw.nextId)||!Number.isSafeInteger(raw.plannedMs)||raw.plannedMs<0||raw.plannedMs>720*60000||!!raw.breakId!==(raw.plannedMs>0))return null;
 const out={token:raw.token,phase:raw.phase,date:raw.date,blockId:raw.blockId,completionToken:raw.completionToken,completedAt:raw.completedAt,returnedAt,breakId:raw.breakId,nextId:raw.nextId,plannedMs:raw.plannedMs,planKey:raw.planKey};
 if(raw.phase==='resume'){
  if(!raw.resume||!id(raw.resume.blockId)||!['credit','full'].includes(raw.choice))return null;
  out.choice=raw.choice;out.resume={blockId:raw.resume.blockId};
 }
 if(out.planKey===focusReturnPlanKey(out.date,target)&&!validFocusReturnTargets(out,target))return null;
 return out;
}
/* Imported data is whitelisted, bounded, and rendered as text (never raw HTML). */
function normalizeState(raw){
 if(!raw||raw.app!=='thesisday'||![1,2,3,4].includes(raw.version)||!raw.days||typeof raw.days!=='object'||Array.isArray(raw.days))throw new Error('This is not a supported Metron backup.');
 const out=freshState();out.pace=MetronPaceCore.normalize(raw.pace);out.assistant=MetronPlannerEngine.normalize(raw.assistant);out.planner=MetronCore.normalizePlanner(raw.planner);out.routine=normalizeRoutine(raw.routine);out.ui=normalizeWorkspaceUI(raw.ui);
 function spec(b){if(!b||typeof b!=='object')throw new Error('Invalid block in backup.');return {title:cleanText(b.title,120).trim()||'Untitled block',type:Object.hasOwn(TYPE_LABELS,b.type)?b.type:'writing',minutes:Math.round(finiteNumber(b.minutes,1,720,45)),output:cleanText(b.output,500),entryAction:cleanText(b.entryAction,240)};}
 if(Array.isArray(raw.template)&&raw.template.length<=MetronCore.MAX_BLOCKS)out.template=raw.template.map(spec);
 const dayKeys=Object.keys(raw.days);if(dayKeys.length>MAX_HISTORY_DAYS)throw new Error('This backup contains too many days.');
 for(const key of dayKeys){
  if(!validDate(key))continue;const d=raw.days[key];if(!d||typeof d!=='object'||!Array.isArray(d.blocks)||d.blocks.length>MetronCore.MAX_BLOCKS)throw new Error('Invalid daily plan in backup.');
  const ids=new Set();
  function normalizeBlock(b){const s=spec(b);let id=cleanText(b.id,100);if(!/^[\w-]+$/.test(id)||ids.has(id))id=uid();ids.add(id);const done=b.done===true,block={...s,id,activityId:typeof b.activityId==='string'&&/^[\w-]{1,100}$/.test(b.activityId)?b.activityId:null,startMinute:normalizedMinute(b.startMinute),lockedSlot:normalizeLockedSlot(b.lockedSlot),remainingMs:done?0:finiteNumber(b.remainingMs,0,s.minutes*60000,s.minutes*60000),workExtraMs:Math.round(finiteNumber(b.workExtraMs,0,2000*86400000,0)),breakExtraMs:Math.round(finiteNumber(b.breakExtraMs,0,2000*86400000,0)),breakBeforeMs:Math.round(finiteNumber(b.breakBeforeMs,0,2000*86400000,0)),trackedMs:finiteNumber(b.trackedMs,0,1e12,0),actualStartedAt:finiteNumber(b.actualStartedAt,0,1e15,0),actualStoppedAt:finiteNumber(b.actualStoppedAt,0,1e15,0),done,completedAt:typeof b.completedAt==='number'&&Number.isFinite(b.completedAt)?b.completedAt:null};block.activityRunId=MetronActivityCore.idOK(b.activityRunId)?b.activityRunId:null;block.goalRunStartMs=normalizeGoalRunStart(b.goalRunStartMs,block);
   const intended=goalSnapshot(b.intendedGoal);
   if(intended&&FOCUS_TYPES.has(block.type))block.intendedGoal=intended;
   block.completionFeedback=normalizeCompletionFeedback(b.completionFeedback,block);block.feedbackRun=normalizeFeedbackRun(b.feedbackRun,block);return block;}
  const blocks=d.blocks.map(normalizeBlock);
  const replannedBlocks=[];
  if(Array.isArray(d.replannedBlocks)){
   if(d.replannedBlocks.length>MAX_REPLANNED_BLOCKS)throw new Error('Too many interrupted blocks in this day.');
   for(const rawBlock of d.replannedBlocks){
    if(!rawBlock||rawBlock.done||ids.has(rawBlock.id))continue;
    const archived=normalizeBlock(rawBlock);archived.replannedAt=Number.isSafeInteger(rawBlock.replannedAt)&&rawBlock.replannedAt>0?Math.min(rawBlock.replannedAt,Date.now()):Date.now();archived.originalActivity=MetronCore.activity(rawBlock.originalActivity);replannedBlocks.push(archived);
   }
  }
  out.days[key]={care:{anchorMs:finiteNumber(d.care?.anchorMs,-1e9,1e12,0),breakId:cleanText(d.care?.breakId,100)||null},priorities:normalizePriorities(d.priorities,key),goalSessions:normalizeGoalSessions(d.goalSessions,Date.now(),key),
  ...(d.goalCarry===true?{goalCarry:true}:{}),
  ...(d.customGoalOrder===true?{customGoalOrder:true}:{}),...dismissedRefs(d.dismissedGoals,key),
  ...(Number.isInteger(d.goalOverflow)&&d.goalOverflow>0&&d.goalOverflow<=100000?{goalOverflow:d.goalOverflow}:{}),
  workLog:MetronBreakTimeCore.normalizeWorkLog(d.workLog,key),quickChecks:normalizeQuickChecks(d.quickChecks),timelineStart:validTime(d.timelineStart)?d.timelineStart:(out.routine.time||'09:00'),deliverable:cleanText(d.deliverable,600),section:cleanText(d.section,180),doneMeans:cleanText(d.doneMeans,300),deliverableDone:d.deliverableDone===true&&!!cleanText(d.deliverable,600).trim(),progress:cleanText(d.progress,4000),blocker:cleanText(d.blocker,4000),nextAction:cleanText(d.nextAction,2000),habit:normalizeHabit(d.habit,out.routine.entryMinutes,key),timeGoalMinutes:normalizeTimeGoal(d.timeGoalMinutes),manualSessions:normalizeManualSessions(d.manualSessions,key),breakLog:MetronBreakTimeCore.normalizeLog(d.breakLog,key),replannedBlocks,blocks,selectedId:blocks.some(b=>b.id===d.selectedId)?d.selectedId:(blocks.find(b=>!b.done)||blocks[0])?.id||null};
 freezeWorkedSchedule(out.days[key],key,out);
 }
 if(raw.weeks&&typeof raw.weeks==='object'&&!Array.isArray(raw.weeks))for(const [key,w]of Object.entries(raw.weeks)){if(validDate(key)&&w&&typeof w==='object')out.weeks[key]={goal:cleanText(w.goal,500),reflection:cleanText(w.reflection,5000),change:cleanText(w.change,5000),next:cleanText(w.next,2000)};}
 if(Array.isArray(raw.parking))out.parking=raw.parking.slice(0,1000).filter(p=>p&&typeof p.text==='string'&&p.text.trim()).map(p=>({id:typeof p.id==='string'&&/^[\w-]{1,100}$/.test(p.id)?p.id:uid(),text:cleanText(p.text,500),tag:['idea','reference','todo'].includes(p.tag)?p.tag:'idea',createdAt:finiteNumber(p.createdAt,0,1e15,Date.now())}));
 const t=raw.timer;
 if(t&&validDate(t.date)){
  const b=out.days[t.date]?.blocks.find(b=>b.id===t.blockId);
  if(b&&!b.done&&typeof t.startedAt==='number'&&typeof t.deadline==='number'&&Number.isFinite(t.startedAt)&&Number.isFinite(t.deadline)&&t.startedAt>0&&t.startedAt<=Date.now()+60000&&t.deadline>t.startedAt&&t.deadline-t.startedAt<=b.minutes*60000+1&&Math.abs((t.deadline-t.startedAt)-b.remainingMs)<=2)out.timer={date:t.date,blockId:b.id,startedAt:t.startedAt,deadline:t.deadline};
 }
 out.entryTimer=normalizeEntryTimer(raw.entryTimer,out);
 out.breakFlow=normalizeBreakFlow(raw.breakFlow);
 out.focusReturn=normalizeFocusReturn(raw.focusReturn,out);
 // An active break or unanswered readiness record never restores a running timer.
 if(out.breakFlow.active||out.breakFlow.ready){out.timer=null;out.entryTimer=null;}
 // A newer running timer/break supersedes an inconsistent old return record.
 // Valid return records already have no timer; they never restart on import.
 if(out.timer||out.entryTimer||out.breakFlow.active||out.breakFlow.ready)out.focusReturn=null;
 out.activity=MetronActivityCore.normalize(raw.activity,Date.now(),out.activity.epoch);
 normalizeActivityLinks(out);
 return out;
}

let storageOK=true,loadWarning='',saveBlocked=false,recoveryRaw='';let state;
try { state=ThesisCloud.initialData?normalizeState(ThesisCloud.initialData):freshState(); }
catch(error) { state=freshState(); saveBlocked=true; recoveryRaw=JSON.stringify(ThesisCloud.initialData); loadWarning='Saved workspace could not be read. Export the recovery copy before replacing it.'; }
// An automatically created day must always fit in a backup that can be reopened.
// When history is full, select an existing day without modifying any past goals.
function historyFullFor(key,owner=state){
 return !owner.days[key]&&Object.keys(owner.days).length>=MAX_HISTORY_DAYS;
}
function availableDate(requested){
 if(!historyFullFor(requested))return requested;
 const today=dateKey(),keys=Object.keys(state.days).sort();
 return [state.timer?.date,state.entryTimer?.date,today].find(k=>state.days[k])||
  keys.findLast(k=>k<today)||keys[0];
}
let currentDate=availableDate(dateKey()),weekStart=monday(currentDate),currentView='daily',editId=null,pendingMove=0,carryAction='',toastTimeout,audioContext;
let editDate=null,sequenceDate=null,sequenceSubmitting=false,lastWallDate=dateKey(),observedWallDate=dateKey();
let expandedBlockId=null,segmentAnchor=monday(currentDate),segmentAnchorDate=currentDate,captureTag='idea',draggedBlockId=null;
// Initialise reminder bookkeeping with the day. A first timer tick must not
// look like a workspace edit while an import or a reorder is awaiting confirmation.
function freshDay(target=state,blocks=target.template.map(freshBlock)){return {care:{anchorMs:0,breakId:null},priorities:[],goalSessions:[],workLog:[],quickChecks:[],timelineStart:target.routine.time||'09:00',deliverable:'',section:'',doneMeans:'',deliverableDone:false,progress:'',blocker:'',nextAction:'',habit:freshHabit(target.routine.entryMinutes),timeGoalMinutes:target.routine.timeGoalMinutes,manualSessions:[],breakLog:[],replannedBlocks:[],blocks,selectedId:blocks[0]?.id||null};}
function getDay(key=currentDate){
 if(historyFullFor(key))throw new RangeError(HISTORY_FULL);
 if(!state.days[key])state.days[key]=freshDay();
 return state.days[key];
}
// Only the wall clock can advance a checklist. Previewing a date, drawing the
// calendar, or normalising a backup must never start a new day.
function prepareGoalDay(date){
 const current=state.days[date];
 if(current?.goalCarry||historyFullFor(date))return false;
 const update=MetronPaceCore.carryGoals(state.days,date,uid);
 if(!update)return false;
 state.days[date]={...(current||freshDay()),...update};
 return true;
}
function saveGoalDay(date,initial=false){
 const owner=state, before=owner.days[date];
 const staged=!saveBlocked&&!ThesisCloud.locked&&!ThesisCloud.pending&&prepareGoalDay(date);
 if(!staged){if(initial)save();return;}
 try{save();}catch(_){storageOK=false;}
 if(state!==owner)return;
 if(!storageOK||ThesisCloud.pending||ThesisCloud.locked||saveBlocked){
  if(before)owner.days[date]=before;else delete owner.days[date];
  try{ThesisCloud.queue(owner);}catch(_){}
  toast('Could not save the new checklist. Review local saving and reopen Metron.');
 }
}
function getWeek(key=weekStart){return state.weeks[key]||(state.weeks[key]={goal:'',reflection:'',change:'',next:''});}
function getSelected(){const day=getDay();return day.blocks.find(b=>b.id===day.selectedId)||null;}
function updateSaveStatus(){ThesisCloud.status();}
function save(){
 window.MetronPace?.changed();
 if(ThesisCloud.locked){window.MetronActivity?.changed();return;}
 syncSessionAlarm();renderSoundControls();
 if(saveBlocked){updateSaveStatus();window.MetronGoals?.changed();window.MetronCompletionFeedback?.changed();window.MetronBreakControls?.changed();window.MetronFocusReturn?.changed();window.MetronActivity?.changed();return;}
 state.activity=MetronActivityCore.normalize(state.activity,Date.now(),state.activity?.epoch||uid());
 ThesisCloud.queue(state);storageOK=ThesisCloud.cacheOK;updateSaveStatus();window.MetronGoals?.changed();window.Metron?.changed();window.MetronAI?.changed();window.MetronCompletionFeedback?.changed();window.MetronBreakControls?.changed();window.MetronFocusReturn?.changed();window.MetronActivity?.changed();
 if(storageOK&&!ThesisCloud.pending)window.MetronFriends?.changed();
}
function toast(message){$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>$('toast').classList.remove('show'),4200);}
function runningFor(b,key=currentDate){return !!b&&state.timer?.date===key&&state.timer.blockId===b.id;}
function liveElapsed(t=state.timer,now=Date.now()){return t?Math.min(Math.max(0,now-t.startedAt),Math.max(0,t.deadline-t.startedAt)):0;}
function remaining(b,key=currentDate){return runningFor(b,key)?Math.max(0,state.timer.deadline-Date.now()):b.remainingMs;}
function blockTime(b,key){return b.trackedMs+(runningFor(b,key)?liveElapsed():0);}
function focusTime(d,key){return d.blocks.reduce((total,b)=>total+(FOCUS_TYPES.has(b.type)?blockTime(b,key):0),0)+manualFocusTime(d)+replannedFocusTime(d)+addedWorkMs(d);}
/* Activity has its own prospective clock ledger. Neither observations nor
   unavailable coverage participate in focus, goals, Friends or program time. */
function normalizeActivityLinks(target){
 const core=MetronActivityCore,timerBlock=target.days[target.timer?.date]?.blocks.find(b=>b.id===target.timer?.blockId),active=FOCUS_TYPES.has(timerBlock?.type)?core.forTimer(target.activity,target.timer):null;
 // An orphaned open interval in an inconsistent backup has no verified end.
 // Do not infer elapsed work from it, or create segments for legacy timers.
 target.activity.segments=target.activity.segments.map(item=>item.endedAt===null&&item.id!==active?.id?{...item,endedAt:item.startedAt}:item);
 target.activity=core.normalize(target.activity,Date.now(),target.activity.epoch);
 const matches=(runId,date,blockId)=>core.idOK(runId)&&target.activity.segments.some(s=>s.runId===runId&&s.date===date&&s.blockId===blockId);
 for(const [date,day]of Object.entries(target.days))for(const block of [...day.blocks,...(day.replannedBlocks||[])]){
  if(!FOCUS_TYPES.has(block.type)||!matches(block.activityRunId,date,block.id))block.activityRunId=null;
  if(block.completionFeedback?.activityRunId&&!matches(block.completionFeedback.activityRunId,date,block.id))delete block.completionFeedback.activityRunId;
 }
}
function startActivitySegment(target=state,startedAt=Date.now(),newRun=false){
 const timer=target.timer,block=target.days[timer?.date]?.blocks.find(b=>b.id===timer?.blockId);
 if(!timer||!block||block.done||!FOCUS_TYPES.has(block.type)||timer.deadline<=startedAt)return;
 const core=MetronActivityCore;
 if(core.forTimer(target.activity,timer))return;
 const prior=!newRun&&core.idOK(block.activityRunId)&&target.activity?.segments.some(item=>item.runId===block.activityRunId&&item.date===timer.date&&item.blockId===block.id);
 const runId=prior?block.activityRunId:uid();
 target.activity=core.startSegment(target.activity,{id:uid(),runId,date:timer.date,blockId:block.id,timerStartedAt:timer.startedAt,startedAt:Math.max(timer.startedAt,startedAt),deadline:timer.deadline},Date.now());
 if(core.forTimer(target.activity,timer))block.activityRunId=runId;
}
function activitySavedWorkspace(){
 try{return JSON.parse(localStorage.getItem('metron.local.record')||'null')?.data||null;}catch(_){return null;}
}
function activityContext(now=Date.now()){
 const history=state.activity,saved=activitySavedWorkspace(),out={v:1,epoch:MetronActivityCore.idOK(saved?.activity?.epoch)?saved.activity.epoch:history.epoch,active:null};
 if(!Number.isSafeInteger(now)||breakSaveBlocked())return out;
 const timer=state.timer,block=state.days[timer?.date]?.blocks.find(b=>b.id===timer?.blockId),segment=MetronActivityCore.forTimer(history,timer);
 if(!timer||!FOCUS_TYPES.has(block?.type)||block.done||!segment||now<segment.startedAt||now>=timer.deadline)return out;
 // Checking the saved owner also closes the brief window before a storage
 // event arrives from another tab. The extension separately elects one tab.
 const stored=MetronActivityCore.forTimer(saved?.activity,saved?.timer);
 if(saved?.activity?.epoch!==history.epoch||!stored||JSON.stringify(stored)!==JSON.stringify(segment))return out;
 out.active={id:segment.id,runId:segment.runId,date:segment.date,blockId:segment.blockId,startedAt:segment.startedAt,deadline:segment.deadline};
 return out;
}
function recordActivityBatch(epoch,records){
 const rejected=Array.isArray(records)?records.length:1,fail=message=>({ok:false,accepted:0,rejected,message});
 if(epoch!==state.activity.epoch)return fail('This activity history was cleared or replaced.');
 if(breakSaveBlocked())return fail('Review local saving before recording activity.');
 const saved=activitySavedWorkspace();
 if(saved?.activity?.epoch!==epoch)return fail('The saved workspace changed. Wait for its current timer.');
 const previous=state.activity,owner=state,result=MetronActivityCore.append(previous,records,Date.now());
 if(JSON.stringify(MetronActivityCore.normalize(saved.activity,Date.now()))!==JSON.stringify(MetronActivityCore.normalize(previous,Date.now())))return fail('Another tab changed activity history. Wait for the saved workspace.');
 if(!result.valid)return fail('The activity batch is invalid or too large.');
 if(JSON.stringify(previous)===JSON.stringify(result.history))return {ok:true,accepted:result.accepted,rejected:result.rejected,message:''};
 state.activity=result.history;
 try{save();}catch(_){storageOK=false;}
 if(owner!==state||!storageOK||breakSaveBlocked()){
  if(owner===state){state.activity=previous;try{ThesisCloud.queue(state);}catch(_){}window.MetronActivity?.changed();}
  return fail('Activity was not saved. Retry after reviewing local saving.');
 }
 return {ok:true,accepted:result.accepted,rejected:result.rejected,message:''};
}
function activityReport(options={}){
 const query={...options};if(query.date===undefined&&query.runId===undefined)query.date=currentDate;
 return MetronActivityCore.report(state.activity,query,Date.now());
}
function activityRunOptions(date=currentDate){
 return MetronActivityCore.runs(state.activity,date,Date.now()).map(run=>{
  const day=state.days[run.date],block=[...(day?.blocks||[]),...(day?.replannedBlocks||[])].find(item=>item.id===run.blockId);
  return {id:run.id,title:block?.title||'Focus block',startedAt:run.startedAt,totalMs:run.totalMs};
 });
}
function activityRunForCompletion(item){
 const block=state.days[item?.date]?.blocks.find(b=>b.id===item?.block?.id),marker=block?.completionFeedback,runId=marker?.activityRunId;
 return marker&&marker.token===(item?.token||item?.block?.completionFeedback?.token)&&MetronActivityCore.idOK(runId)&&state.activity.segments.some(s=>s.runId===runId&&s.date===item.date&&s.blockId===block.id)?runId:null;
}
function clearActivityHistory(){
 if(breakSaveBlocked())return {ok:false,message:'Review local saving before clearing activity.'};
 const owner=state,previous=state.activity,timer=state.timer,block=state.days[timer?.date]?.blocks.find(b=>b.id===timer?.blockId),oldRun=block?.activityRunId;
 state.activity=MetronActivityCore.fresh(uid());startActivitySegment(state,Date.now(),true);
 try{save();}catch(_){storageOK=false;}
 if(owner!==state||!storageOK||breakSaveBlocked()){
  if(owner===state){state.activity=previous;if(block)block.activityRunId=oldRun;try{ThesisCloud.queue(state);}catch(_){}window.MetronActivity?.changed();}
  return {ok:false,message:'Activity was not cleared. Review local saving and try again.'};
 }
 return {ok:true,message:'Activity history cleared.'};
}
function exportActivityHistory(){
 const now=Date.now(),history=MetronActivityCore.normalize(state.activity,now,state.activity.epoch);
 history.segments=history.segments.map(item=>item.endedAt===null?{...item,endedAt:Math.max(item.startedAt,Math.min(item.deadline,now))}:item);
 return {...MetronActivityCore.normalize(history,now,history.epoch),exportedAt:new Date(now).toISOString()};
}
function pendingBlockFeedback(target=state){
 let pending=null;
 for(const [date,day]of Object.entries(target?.days||{}))for(const block of day.blocks||[]){
  const feedback=normalizeCompletionFeedback(block.completionFeedback,block);
  if(feedback&&feedback.rating===null&&(!pending||feedback.completedAt<pending.block.completionFeedback.completedAt))pending={date,block,token:feedback.token};
 }
 return pending;
}
function guardBlockFeedback(){
 if(!guardFocusReturn())return false;
 if(!pendingBlockFeedback())return true;
 window.MetronCompletionFeedback?.openPending();return false;
}
function breakFlow(target=state){
 if(!target.breakFlow||typeof target.breakFlow!=='object'||!Array.isArray(target.breakFlow.history))target.breakFlow=normalizeBreakFlow(target.breakFlow);
 return target.breakFlow;
}
function breakResult(ok,message='',started=false){return {ok,message,started};}
function breakSaveBlocked(){return ThesisCloud.locked||ThesisCloud.pending||saveBlocked||ThesisCloud.cacheOK===false;}
/* Keep the original plan identity, not just an array position. A changed plan
   cannot receive delayed credit or start an unrelated timer. Feedback answers
   and labels are deliberately outside this schedule fingerprint. */
function focusReturnPlanKey(date,target=state){
 const day=target.days[date];if(!day)return '';
 return JSON.stringify({start:day.timelineStart,blocks:day.blocks.map(b=>[b.id,b.type,b.minutes,b.remainingMs,b.trackedMs,b.done,b.completedAt,b.completionFeedback?.token||'',b.startMinute,b.lockedSlot,b.activityId||'',b.breakExtraMs||0,b.breakBeforeMs||0,...(b.workExtraMs?[b.workExtraMs]:[])]),parents:(target.planner?.days[date]||[]).map(a=>[a.id,a.start,a.duration,a.fixed===true])});
}
function validFocusReturnTargets(record,target){
 const blocks=target.days[record.date]?.blocks||[],index=blocks.findIndex(b=>b.id===record.blockId),following=blocks.slice(index+1),first=following.find(b=>!b.done),next=following.find(b=>!b.done&&FOCUS_TYPES.has(b.type)&&b.remainingMs>0);
 if(index<0||(next?.id||'')!==record.nextId)return false;
 const rest=following.find(b=>b.id===record.breakId),elapsed=record.returnedAt?record.returnedAt-record.completedAt:0;
 if(record.breakId){
  if(!rest||!['break','relax'].includes(rest.type)||following.slice(0,following.indexOf(rest)).some(b=>!b.done)||record.plannedMs>rest.minutes*60000)return false;
  const credited=record.phase==='resume'&&record.choice==='credit'?Math.min(elapsed,record.plannedMs):0,remainingMs=record.plannedMs-credited;
  if(rest.remainingMs!==remainingMs||rest.done!==(remainingMs===0)||rest.trackedMs<credited)return false;
  if(remainingMs===0&&rest.completedAt!==record.completedAt+credited)return false;
 }else if(first&&['break','relax'].includes(first.type))return false;
 if(record.phase==='resume'){
  if(record.choice==='full'&&!rest)return false;
  const expected=record.choice==='full'||rest?.remainingMs>0?record.breakId:record.nextId;
  if(record.resume.blockId!==expected)return false;
 }
 return true;
}
function armFocusReturn(target,date,block){
 if(!FOCUS_TYPES.has(block.type)||!block.done||!block.completionFeedback)return;
 const day=target.days[date],index=day?.blocks.findIndex(b=>b.id===block.id);if(index===undefined||index<0)return;
 const following=day.blocks.slice(index+1),first=following.find(b=>!b.done),rest=first&&['break','relax'].includes(first.type)&&first.remainingMs>0?first:null;
 const next=following.find(b=>!b.done&&FOCUS_TYPES.has(b.type)&&b.remainingMs>0);
 target.focusReturn={token:uid(),phase:'awaiting',date,blockId:block.id,completionToken:block.completionFeedback.token,completedAt:block.completedAt,returnedAt:0,breakId:rest?.id||'',nextId:next?.id||'',plannedMs:rest?.remainingMs||0,planKey:focusReturnPlanKey(date,target)};
}
function focusReturnInfo(now=Date.now(),target=state){
 const record=normalizeFocusReturn(target.focusReturn,target,now);if(!record)return null;
 const elapsedMs=Math.max(0,(record.returnedAt||now)-record.completedAt),remainingMs=Math.max(0,record.plannedMs-elapsedMs),stale=record.planKey!==focusReturnPlanKey(record.date,target),day=target.days[record.date];
 const targetId=record.phase==='resume'?record.resume.blockId:remainingMs>0?record.breakId:record.nextId;
 const next=day?.blocks.find(b=>b.id===targetId);
 return {...record,elapsedMs,remainingMs,exhausted:elapsedMs>=record.plannedMs,stale,needsPrompt:record.phase==='captured'&&elapsedMs>60000,canResume:!stale&&record.date===dateKey(new Date(now))&&!!next&&!next.done&&next.remainingMs>0};
}
function refreshFocusReturn(){refreshBreakFlow();window.MetronFocusReturn?.changed();}
function focusReturnResult(ok,message='',extra={}){return {...breakResult(ok,message),needsPrompt:false,...extra};}
/* Accounting and its deferred action are a single local save. Keep the state
   owner stable so an already-written completion-feedback draft is preserved. */
function commitFocusReturn(next,message=''){
 if(breakSaveBlocked())return focusReturnResult(false,'Review local saving before recording this time.');
 const owner=state,previous={days:state.days,focusReturn:state.focusReturn,timer:state.timer,entryTimer:state.entryTimer,activity:state.activity};
 Object.assign(state,next);
 if(next.timer)startActivitySegment(state,next.timer.startedAt);
 try{save();}catch(_){storageOK=false;}
 if(owner!==state||!storageOK||breakSaveBlocked()){
  if(owner===state){Object.assign(state,previous);try{ThesisCloud.queue(state);}catch(_){}syncSessionAlarm();refreshFocusReturn();}
  return focusReturnResult(false,'This change was not saved. Your elapsed time is still waiting; review local saving and try again.');
 }
 refreshFocusReturn();return focusReturnResult(true,message);
}
function captureFocusReturn(now=Date.now()){
 const info=focusReturnInfo(now);if(!info)return focusReturnResult(true);
 if(info.phase==='resume')return focusReturnResult(true,'',{...info,needsPrompt:false});
 if(info.returnedAt){
  if(info.elapsedMs<=60000)return commitFocusReturn({focusReturn:null});
  return focusReturnResult(!breakSaveBlocked(),breakSaveBlocked()?'Review local saving, then choose how to count this time.':'',info);
 }
 if(!Number.isSafeInteger(now)||now<info.completedAt||now>Date.now()+60000)return focusReturnResult(false,'The return time could not be checked.');
 const owner=state,captured={...state.focusReturn,phase:now-info.completedAt>60000?'captured':'awaiting',returnedAt:now};
 // Remember the very first interaction even when browser storage fails. No
 // break time or countdown is changed; recovery saves this same timestamp.
 state.focusReturn=now-info.completedAt>60000?captured:null;
 try{save();}catch(_){storageOK=false;}
 if(owner!==state)return focusReturnResult(false,'The workspace changed. Review the current timer.',focusReturnInfo()||{});
 if(!storageOK||breakSaveBlocked()){
  state.focusReturn=captured;try{ThesisCloud.queue(state);}catch(_){}
  window.MetronFocusReturn?.changed();
  return focusReturnResult(false,'The return time is kept in this tab. Review local saving before continuing.',focusReturnInfo(now)||{});
 }
 return focusReturnResult(true,'',focusReturnInfo(now)||{});
}
function workRecordsForCompletion(item,target=state){
 if(!item||!validDate(item.date)||!goalId(item.block?.id)||!goalId(item.token))return [];
 const records=[];
 for(const [date,day]of Object.entries(target.days||{}))for(const record of day.workLog||[]){
  if(record.sourceDate===item.date&&record.sourceBlockId===item.block.id&&record.completionToken===item.token)records.push({...record,date});
 }
 return records;
}
function confirmedWorkMs(item,target=state){return workRecordsForCompletion(item,target).reduce((sum,record)=>sum+record.durationMs,0);}
function addedWorkMs(day){return (day?.workLog||[]).reduce((sum,record)=>sum+record.durationMs,0);}
function manualWorkEntries(day,date=currentDate){
 return (day?.workLog||[]).map(record=>({id:record.token,kind:'work',start:wallMinute(date,new Date(record.startedAt)),end:Math.max(wallMinute(date,new Date(record.startedAt))+1,wallMinute(date,new Date(record.endedAt))+(record.endedAt%60000?1:0)),durationMs:record.durationMs,blockId:record.blockId,sourceDate:record.sourceDate,sourceBlockId:record.sourceBlockId,title:record.title,pending:false}));
}
function reflowWorkRecords(day,date,records,target=state){
 const fixedParents=new Set((target.planner?.days[date]||[]).filter(a=>a.fixed).map(a=>a.id));
 return MetronBreakTimeCore.reflowWork({day,records,slots:baseScheduleSlots(day,date,target),fixedIds:day.blocks.filter(b=>fixedParents.has(b.activityId)).map(b=>b.id),workedIds:day.blocks.filter(b=>hasWorked(b,date,target)).map(b=>b.id)});
}
function resolveFocusReturnWork(info){
 if(Object.values(state.days).some(day=>(day.workLog||[]).some(record=>record.eventToken===info.token)))return focusReturnResult(false,'This work interval was already recorded. Reload the latest workspace before continuing.');
 const draft={...state,days:{...state.days}},source=state.days[info.date]?.blocks.find(block=>block.id===info.blockId);
 if(!source?.done||!FOCUS_TYPES.has(source.type)||source.completionFeedback?.token!==info.completionToken)return focusReturnResult(false,'The completed work block changed. No time was added.');
 let conflict=false;
 try{
  const records=MetronBreakTimeCore.splitInterval(info.completedAt,info.returnedAt).map(part=>({...part,token:info.token+'-'+part.date,eventToken:info.token,sourceDate:info.date,sourceBlockId:info.blockId,completionToken:info.completionToken,title:source.title,blockId:part.date===info.date?info.blockId:''}));
  // Clone the source even if the whole interval occurred on a later day: a
  // previously answered goal allocation may need to grow in the same commit.
  draft.days[info.date]=structuredClone(state.days[info.date]);
  for(const date of [...new Set(records.map(record=>record.date))]){
   if(historyFullFor(date,draft))throw Error(HISTORY_FULL);
   const result=reflowWorkRecords(draft.days[date]||freshDay(draft,[]),date,records.filter(record=>record.date===date),draft);
   draft.days[date]=result.day;conflict=conflict||result.conflicts.length>0||result.overflow;
  }
  const day=draft.days[info.date],block=day.blocks.find(item=>item.id===info.blockId),marker=block.completionFeedback,item={date:info.date,block,token:marker.token};
  const totalMs=(marker.goalDurationMs||0)+confirmedWorkMs(item,draft);
  if(totalMs>1e12)throw Error('This work block has too much recorded time to allocate.');
  const old=(day.goalSessions||[]).find(session=>session.token===marker.token);
  if(old){
   if(old.blockId!==block.id)throw Error('This block’s saved goal allocation no longer matches. Review the current workspace.');
   day.goalSessions=day.goalSessions.map(session=>session.token===marker.token?{...session,totalMs,goals:goalShares(session.goals,totalMs)}:session);
  }
 }catch(error){return focusReturnResult(false,error.message||'This work interval could not be recorded. Your program is unchanged.');}
 const message='Elapsed time recorded as work.'+(info.breakId?' Your full scheduled break is still available.':' Choose a block when you are ready.')+(conflict?' Review overlapping or out-of-range times in Plan; fixed sessions kept their start time.':'');
 return commitFocusReturn({days:draft.days,focusReturn:null},message);
}
function focusReturnRecords(record,choice,creditedMs){
 const startedAt=record.completedAt+creditedMs,endedAt=record.returnedAt;
 if(endedAt<=startedAt)return [];
 const blockId=record.breakId||record.blockId,placement=choice==='full'&&record.breakId?'before':'inside',kind=choice==='credit'&&record.breakId?'extension':'manual';
 return MetronBreakTimeCore.splitInterval(startedAt,endedAt).map(part=>({...part,token:record.token+'-'+part.date,eventToken:record.token,kind,blockId:part.date===record.date?blockId:'',placement}));
}
function resolveFocusReturn(choice,token){
 const info=focusReturnInfo();
 if(!info||info.token!==token||info.phase!=='captured'||!info.returnedAt)return focusReturnResult(false,'This return check has changed or was already answered.');
 if(!['credit','full','work','ignore'].includes(choice))return focusReturnResult(false,'Choose how to count this time.');
 if(choice==='ignore')return commitFocusReturn({focusReturn:null},'No time was added. Choose your next block when you are ready.');
 if(breakSaveBlocked())return focusReturnResult(false,'Review local saving before recording this time.');
 if(info.stale)return focusReturnResult(false,'The plan changed while this check was waiting. No time was added. Choose “Do not count” and review the current plan.');
 const flow=breakFlow();
 if(state.timer||state.entryTimer||flow.active||flow.ready)return focusReturnResult(false,'Another timer or break is active. Finish it before recording this interval.');
 if(choice==='full'&&!info.breakId)return focusReturnResult(false,'There is no scheduled break to start. You can count the elapsed time or leave it unrecorded.');
 if(choice==='work')return resolveFocusReturnWork(info);
 const draft={...state,days:{...state.days}},day=structuredClone(state.days[info.date]);draft.days[info.date]=day;
 const rest=day.blocks.find(b=>b.id===info.breakId),creditedMs=choice==='credit'&&rest?Math.min(info.elapsedMs,info.plannedMs):0;
 let conflict=false;
 try{
  if(creditedMs){
   if(!rest||rest.done||rest.remainingMs!==info.plannedMs||!['break','relax'].includes(rest.type))return focusReturnResult(false,'The scheduled break changed. No time was added.');
   const slot=baseScheduleSlots(day,info.date,draft).find(s=>s.id===rest.id);
   if(!rest.lockedSlot&&slot)rest.lockedSlot={start:slot.start,end:slot.end};
   rest.trackedMs+=creditedMs;rest.remainingMs-=creditedMs;
   if(draft.assistant?.consent?.enabled){if(!rest.actualStartedAt)rest.actualStartedAt=info.completedAt;rest.actualStoppedAt=info.completedAt+creditedMs;}
   if(rest.remainingMs===0){rest.done=true;rest.completedAt=info.completedAt+creditedMs;rest.feedbackRun=null;}
  }
  const records=focusReturnRecords(info,choice,creditedMs);
  for(const date of [...new Set(records.map(r=>r.date))]){
   if(historyFullFor(date,draft))throw Error(HISTORY_FULL);
   const result=reflowBreakRecords(draft.days[date]||freshDay(draft,[]),date,records.filter(r=>r.date===date),draft);
   draft.days[date]=result.day;conflict=conflict||result.conflicts.length>0||result.overflow;
  }
 }catch(error){return focusReturnResult(false,error.message||'This interval could not be recorded. Your program is unchanged.');}
 const updatedDay=draft.days[info.date],resumeId=choice==='full'||rest?.remainingMs>0?info.breakId:info.nextId,resumeBlock=updatedDay.blocks.find(b=>b.id===resumeId),canResume=info.date===dateKey()&&resumeBlock&&!resumeBlock.done&&resumeBlock.remainingMs>0;
 const pending=canResume?{...state.focusReturn,phase:'resume',choice,resume:{blockId:resumeId},planKey:focusReturnPlanKey(info.date,draft)}:null;
 const message=(choice==='full'?'Elapsed time added. Your full scheduled break is ready.':info.breakId?'Elapsed time counted toward your break.':'Elapsed time recorded as a break.')+(canResume&&pendingBlockFeedback()?' Answer the work check-in to continue.':'')+(conflict?' Review overlapping or out-of-range times in Plan; fixed sessions kept their start time.':'');
 const result=commitFocusReturn({days:draft.days,focusReturn:pending},message);
 return {...result,queued:result.ok&&!!pending};
}
function resumeFocusReturn(){
 const info=focusReturnInfo();
 if(!info||info.phase!=='resume')return focusReturnResult(false);
 if(breakSaveBlocked())return focusReturnResult(false,'Review local saving before starting the timer.');
 const flow=breakFlow();
 if(state.timer||state.entryTimer||flow.active||flow.ready)return commitFocusReturn({focusReturn:null},'Your break time is saved. The current timer or break was kept.');
 if(pendingBlockFeedback())return focusReturnResult(false);
 if(info.stale||!info.canResume)return commitFocusReturn({focusReturn:null},'Your break time is saved. The plan or date changed; choose a block when you are ready.');
 const day=structuredClone(state.days[info.date]),block=day.blocks.find(b=>b.id===info.resume.blockId),now=Date.now(),draft={...state,days:{...state.days,[info.date]:day}};
 day.selectedId=block.id;
 if(!block.lockedSlot){const slot=baseScheduleSlots(day,info.date,draft).find(s=>s.id===block.id);if(slot)block.lockedSlot={start:slot.start,end:slot.end};}
 beginGoalRun(block);
 if(state.assistant?.consent?.enabled){
  if(!block.actualStartedAt)block.actualStartedAt=now;
  if(FOCUS_TYPES.has(block.type)&&block.remainingMs===block.minutes*60000)block.feedbackRun={startedAt:now,trackedAtStart:block.trackedMs};
 }else block.feedbackRun=null;
 const result=commitFocusReturn({days:draft.days,focusReturn:null,timer:{date:info.date,blockId:block.id,startedAt:now,deadline:now+block.remainingMs}},'Your timer has started.');
 if(result.ok){currentDate=info.date;weekStart=monday(currentDate);calendarMonth=currentDate.slice(0,7)+'-01';armSessionAudio();setView('daily');refreshFocusReturn();result.started=true;}
 return result;
}
function guardFocusReturn(){
 let info=focusReturnInfo();if(!info)return true;
 if(info.phase==='resume'){
  if(pendingBlockFeedback())window.MetronCompletionFeedback?.openPending();else resumeFocusReturn();
  return false;
 }
 if(!info.returnedAt){const result=captureFocusReturn();if(!result.ok&&!result.needsPrompt)return false;info=focusReturnInfo();}
 if(!info||!info.needsPrompt)return true;
 window.MetronFocusReturn?.openPending();return false;
}
/* Break time belongs to the program, independently of optional feedback. Exact
   elapsed milliseconds are saved; calendar boundaries use whole minutes. */
function breakPlanFor(resume,ready=null,target=state){
 if(ready?.kind==='break')return {date:ready.date,blockId:ready.sourceId,placement:'inside'};
 const date=resume?.date||dateKey(),day=target.days[date],block=resume?.kind==='block'?day?.blocks.find(b=>b.id===resume.blockId):null;
 if(block)return {date,blockId:block.id,placement:hasWorked(block,date,target)?'inside':'before'};
 const first=day?.blocks.find(b=>!b.done);return {date,blockId:first?.id||'',placement:'before'};
}
function pendingBreakRecords(target=state,now=Date.now()){
 const flow=breakFlow(target),intervals=[];
 if(flow.active){
  const a=flow.active,plan=a.plan?.blockId?a.plan:breakPlanFor(a.resume,null,target);
  if(a.carry)intervals.push({...a.carry,kind:'extension',plan:{date:a.carry.date,blockId:a.carry.blockId,placement:'inside'}});
  intervals.push({token:a.token,kind:'manual',startedAt:a.startedAt,endedAt:Math.max(a.startedAt,now),plan});
 }else if(flow.ready?.kind==='break'&&flow.ready.waiting){
  const r=flow.ready;intervals.push({token:r.token,kind:'extension',startedAt:r.extensionStartedAt||r.completedAt,endedAt:Math.max(r.completedAt,now),plan:{date:r.date,blockId:r.sourceId,placement:'inside'}});
 }
 const records=[];
 for(const interval of intervals){
  if(interval.endedAt<=interval.startedAt)continue;
  for(const part of MetronBreakTimeCore.splitInterval(interval.startedAt,interval.endedAt)){
   const record={...part,token:interval.token+'-'+part.date,eventToken:interval.token,kind:interval.kind,blockId:part.date===interval.plan.date?interval.plan.blockId:'',placement:interval.plan.placement};
   if(!(target.days[part.date]?.breakLog||[]).some(r=>r.token===record.token))records.push(record);
  }
 }
 return records;
}
function breakRecords(day,date,target=state,now=Date.now()){return [...(day?.breakLog||[]),...pendingBreakRecords(target,now).filter(r=>r.date===date)];}
function addedBreakMs(day,date,target=state,now=Date.now()){return breakRecords(day,date,target,now).reduce((sum,r)=>sum+r.durationMs,0);}
function blockExtraBreakMs(day,block,date=currentDate,target=state,now=Date.now()){
 return (block?.breakExtraMs||0)+pendingBreakRecords(target,now).filter(r=>r.date===date&&r.blockId===block?.id&&r.placement==='inside').reduce((sum,r)=>sum+r.durationMs,0);
}
function blockProgramMs(day,block,date=currentDate,target=state,now=Date.now()){return (block?.minutes||0)*60000+blockExtraBreakMs(day,block,date,target,now)+(block?.workExtraMs||0);}
function blockProgramLabel(day,block,date=currentDate){
 const extra=blockExtraBreakMs(day,block,date),work=block?.workExtraMs||0,rest=['break','relax'].includes(block.type);
 if(!extra&&!work)return `${block.minutes} min`;
 return `${block.minutes} min ${rest?'planned':'work'}`+(work?` + ${duration(work)} extra work`:'')+(extra?` + ${duration(extra)} break`:'')+(rest?' = '+duration(blockProgramMs(day,block,date)):'');
}
function programDurationMs(day,date=currentDate,target=state,now=Date.now()){
 return (day?.blocks||[]).reduce((sum,b)=>sum+b.minutes*60000,0)+(day?.replannedBlocks||[]).reduce((sum,b)=>sum+b.trackedMs,0)+addedBreakMs(day,date,target,now)+addedWorkMs(day);
}
function programBreakMs(day,date=currentDate,target=state,now=Date.now()){
 return (day?.blocks||[]).reduce((sum,b)=>sum+(['break','relax'].includes(b.type)?b.minutes*60000:0),0)+(day?.replannedBlocks||[]).reduce((sum,b)=>sum+(['break','relax'].includes(b.type)?b.trackedMs:0),0)+addedBreakMs(day,date,target,now);
}
function actualBreakTimeMs(day,date=currentDate,target=state,now=Date.now()){
 const elapsed=b=>target.timer?.date===date&&target.timer.blockId===b.id?Math.min(Math.max(0,now-target.timer.startedAt),Math.max(0,target.timer.deadline-target.timer.startedAt)):0;
 return (day?.blocks||[]).reduce((sum,b)=>sum+(['break','relax'].includes(b.type)?b.trackedMs+elapsed(b):0),0)+(day?.replannedBlocks||[]).reduce((sum,b)=>sum+(['break','relax'].includes(b.type)?b.trackedMs:0),0)+addedBreakMs(day,date,target,now);
}
function manualBreakEntries(day,date=currentDate,target=state,now=Date.now()){
 const saved=new Set((day?.breakLog||[]).map(r=>r.token));
 return breakRecords(day,date,target,now).map(r=>({id:r.token,kind:r.kind,start:wallMinute(date,new Date(r.startedAt)),end:Math.max(wallMinute(date,new Date(r.startedAt))+1,wallMinute(date,new Date(r.endedAt))+(r.endedAt%60000?1:0)),durationMs:r.durationMs,blockId:r.blockId,placement:r.placement,pending:!saved.has(r.token)}));
}
function breakProgress(flow=breakFlow(),now=Date.now()){
 if(flow.active){
  const a=flow.active,elapsedMs=Math.max(0,now-a.startedAt),p=a.plan||breakPlanFor(a.resume),b=state.days[p.date]?.blocks.find(b=>b.id===p.blockId),extending=p.placement==='inside'&&b&&['break','relax'].includes(b.type),baseMs=extending?b.minutes*60000:0,extraMs=(extending?b.breakExtraMs||0:0)+(a.carry?Math.max(0,a.carry.endedAt-a.carry.startedAt):0)+elapsedMs;
  return {kind:'manual',baseMs,extraMs,totalMs:baseMs+extraMs,elapsedMs,extending:!!extending};
 }
 const r=flow.ready;if(r?.kind!=='break')return null;const b=state.days[r.date]?.blocks.find(b=>b.id===r.sourceId),baseMs=(b?.minutes||0)*60000,elapsedMs=r.waiting?Math.max(0,now-(r.extensionStartedAt||r.completedAt)):0,extraMs=(b?.breakExtraMs||0)+elapsedMs;
 return {kind:'extension',baseMs,extraMs,totalMs:baseMs+extraMs,elapsedMs,extending:r.waiting};
}
function reflowBreakRecords(day,date,records,target=state){
 const fixedParents=new Set((target.planner?.days[date]||[]).filter(a=>a.fixed).map(a=>a.id));
 return MetronBreakTimeCore.reflow({day,records,slots:baseScheduleSlots(day,date,target),fixedIds:day.blocks.filter(b=>fixedParents.has(b.activityId)).map(b=>b.id),workedIds:day.blocks.filter(b=>hasWorked(b,date,target)).map(b=>b.id)});
}
function refreshBreakFlow(){renderBlocks();renderTimer();renderStats();renderHabits();tickEntryUI();window.MetronBreakControls?.changed();}
function queueReadiness(kind,date,sourceId,completedAt,target=state){
 if(!['break','entry','wellness'].includes(kind)||!validDate(date)||typeof sourceId!=='string'||!/^[-\w]{1,100}$/.test(sourceId)||!Number.isSafeInteger(completedAt)||completedAt<=0||completedAt>Date.now()+60000)return breakResult(false,'This completed break could not be identified.');
 const flow=breakFlow(target),old=flow.ready;
 if(old){
  if(old.kind===kind&&old.date===date&&old.sourceId===sourceId&&old.completedAt===completedAt)return {...breakResult(true),token:old.token};
  return breakResult(false,'Another readiness check is already waiting.');
 }
 flow.ready={token:uid(),kind,date,sourceId,completedAt,waiting:false};
 return {...breakResult(true),token:flow.ready.token};
}
function guardBreakFlow(){
 if(!guardBlockFeedback())return false;
 const flow=breakFlow();if(!flow.active&&!flow.ready)return true;
 window.MetronBreakControls?.openPending(true);return false;
}
function guardProgramBreak(date=currentDate){if(!guardFocusReturn())return false;const flow=breakFlow(),active=flow.active,ready=flow.ready?.kind==='break'&&flow.ready.waiting?flow.ready:null;if(!active&&!ready)return true;const affected=active&&(active.date===date||active.plan?.date===date)||ready?.date===date||pendingBreakRecords().some(r=>r.date===date);if(!affected)return true;window.MetronBreakControls?.openPending(true);toast('Continue your break before changing this program. Your draft is kept.');return false;}
function validBreakResume(resume){
 if(!resume||resume.date!==dateKey())return null;
 const day=state.days[resume.date];if(!day)return null;
 if(resume.kind==='block'){
  const block=day.blocks.find(b=>b.id===resume.blockId);
  return block&&!block.done&&Number.isFinite(block.remainingMs)&&block.remainingMs>0&&block.remainingMs<=block.minutes*60000?{...resume,day,block}:null;
 }
 if(resume.kind==='entry'){
  const habit=day.habit;
  return habit&&Number.isFinite(habit.remainingMs)&&habit.remainingMs>0&&habit.remainingMs<=habit.entryMinutes*60000?{kind:'entry',date:resume.date,day,habit}:null;
 }
 return null;
}
function readinessResume(ready){
 if(!ready||ready.date!==dateKey())return null;
 const day=state.days[ready.date];if(!day)return null;
 let block=null;
 if(ready.kind==='wellness')block=day.blocks.find(b=>b.id===ready.sourceId&&FOCUS_TYPES.has(b.type));
 else if(ready.kind==='break'){
  const index=day.blocks.findIndex(b=>b.id===ready.sourceId&&['break','relax'].includes(b.type)&&b.done);
  if(index>=0)block=day.blocks.slice(index+1).find(b=>!b.done&&FOCUS_TYPES.has(b.type));
 }else if(ready.kind==='entry'&&ready.sourceId==='entry'&&day.habit?.remainingMs===0){
  block=day.blocks.find(b=>b.id===day.selectedId&&!b.done&&FOCUS_TYPES.has(b.type))||day.blocks.find(b=>!b.done&&FOCUS_TYPES.has(b.type));
 }
 return block?{kind:'block',date:ready.date,blockId:block.id}:null;
}
/* Persist the complete transition before allowing a timer to continue. If local
   saving fails, restore the pending break and the adapter's recovery snapshot. */
function commitBreakTransition(nextFlow,resume=null,message='',habitUpdate=null,timeRecords=[]){
 if(!guardFocusReturn())return breakResult(false,'Answer the return check before continuing.');
 if(breakSaveBlocked())return breakResult(false,'Review local saving before continuing your break.');
 if(state.timer||state.entryTimer)return breakResult(false,'Pause the current timer before continuing.');
 const owner=state,oldFlow=state.breakFlow,oldTimer=state.timer,oldEntry=state.entryTimer,oldActivity=state.activity,oldDays=new Map(),now=Date.now();let scheduleConflict=false;
 try{
  for(const date of [...new Set(timeRecords.map(r=>r.date))]){
   if(historyFullFor(date))throw Error(HISTORY_FULL);
   const oldDay=state.days[date];oldDays.set(date,oldDay);
   const result=reflowBreakRecords(oldDay||freshDay(state,[]),date,timeRecords.filter(r=>r.date===date));
   state.days[date]=result.day;scheduleConflict=scheduleConflict||result.conflicts.length>0||result.overflow;
  }
 }catch(error){for(const [date,day]of oldDays)if(day)state.days[date]=day;else delete state.days[date];return breakResult(false,error.message||'The break time could not be saved. Review your program and try again.');}
 const target=validBreakResume(resume);
 const previous=target?{selectedId:target.day.selectedId,goalRunStartMs:target.block?.goalRunStartMs,feedbackRun:target.block?.feedbackRun,actualStartedAt:target.block?.actualStartedAt,lockedSlot:target.block?.lockedSlot,activityRunId:target.block?.activityRunId}:null;
 const habit=habitUpdate?state.days[habitUpdate.date]?.habit:null,oldHabit=habit?{confirmedAt:habit.confirmedAt,action:habit.action,evidence:habit.evidence}:null;
 if(habit)for(const key of ['confirmedAt','action','evidence'])if(Object.hasOwn(habitUpdate,key))habit[key]=habitUpdate[key];
 state.breakFlow=nextFlow;
 if(target?.kind==='block'){
  target.day.selectedId=target.block.id;
  if(!target.block.lockedSlot){const slot=scheduleSlots(target.day,target.date).find(s=>s.id===target.block.id);if(slot)target.block.lockedSlot={start:slot.start,end:slot.end};}
  beginGoalRun(target.block);
  if(state.assistant?.consent?.enabled){
   if(!target.block.actualStartedAt)target.block.actualStartedAt=now;
   if(FOCUS_TYPES.has(target.block.type)&&target.block.remainingMs===target.block.minutes*60000)target.block.feedbackRun={startedAt:now,trackedAtStart:target.block.trackedMs};
  }else target.block.feedbackRun=null;
  state.timer={date:target.date,blockId:target.block.id,startedAt:now,deadline:now+target.block.remainingMs};
  startActivitySegment(state,now);
 }else if(target?.kind==='entry')state.entryTimer={date:target.date,startedAt:now,deadline:now+target.habit.remainingMs};
 try{save();}catch(_){storageOK=false;}
 if(owner!==state||!storageOK||breakSaveBlocked()){
  if(owner===state){
   state.breakFlow=oldFlow;state.timer=oldTimer;state.entryTimer=oldEntry;state.activity=oldActivity;
   for(const [date,day]of oldDays)if(day)state.days[date]=day;else delete state.days[date];
   if(habit)Object.assign(habit,oldHabit);
   if(target){target.day.selectedId=previous.selectedId;if(target.block){target.block.goalRunStartMs=previous.goalRunStartMs;target.block.feedbackRun=previous.feedbackRun;target.block.actualStartedAt=previous.actualStartedAt;target.block.lockedSlot=previous.lockedSlot;target.block.activityRunId=previous.activityRunId;}}
   try{ThesisCloud.queue(state);}catch(_){}
   syncSessionAlarm();refreshBreakFlow();
  }
  return breakResult(false,'This change was not saved. Your break is still waiting; review local saving and try again.');
 }
 if(target){
  currentDate=target.date;weekStart=monday(currentDate);calendarMonth=currentDate.slice(0,7)+'-01';
  if(target.kind==='entry')entryContext={date:target.date,action:currentEntryAction()};
  armSessionAudio();setView('daily');
 }
 refreshBreakFlow();return breakResult(true,message+(scheduleConflict?' Review overlapping or out-of-range times in Plan; fixed sessions kept their start time.':''),!!target);
}
function beginOpenBreak(){
 if(ThesisCloud.locked)return breakResult(false,'The workspace is temporarily unavailable.');
 const owner=state;
 const flow=breakFlow();if(flow.active){window.MetronBreakControls?.changed();return breakResult(true,'Your break is already active.');}
 if(!guardBlockFeedback())return breakResult(false,'Answer the completed work check-in first.');
 const activeTimer=state.timer,entryTimer=state.entryTimer,wellness=window.Metron?.cancelWellnessBreak?.();
 let resume=activeTimer?{kind:'block',date:activeTimer.date,blockId:activeTimer.blockId}:entryTimer?{kind:'entry',date:entryTimer.date}:flow.ready?readinessResume(flow.ready):wellness?{kind:'block',date:wellness.date,blockId:wellness.blockId}:null;
 if(!resume&&!flow.ready&&currentDate===dateKey()){
  const block=getSelected();if(block&&!block.done&&block.remainingMs>0)resume={kind:'block',date:currentDate,blockId:block.id};
 }
 if(state.timer)settleTimer({forcePause:true});if(state.entryTimer)settleEntry({forcePause:true});
 if(pendingBlockFeedback()){save();refreshBreakFlow();guardBlockFeedback();return breakResult(false,'Your work block finished. Answer its check-in before taking a break.');}
 // A countdown may have ended at the very moment BREAK was pressed.
 if(breakFlow().ready)resume=readinessResume(breakFlow().ready);
 const now=Date.now(),token=uid(),ready=breakFlow().ready,plan=breakPlanFor(resume,ready),carry=ready?.kind==='break'?{token:ready.token,date:ready.date,blockId:ready.sourceId,startedAt:ready.extensionStartedAt||ready.completedAt,endedAt:now}:null;
 state.breakFlow={...breakFlow(),active:{token,date:dateKey(),startedAt:now,phase:'resting',resume,plan,...(carry?{carry}: {})},ready:null};
 try{save();}catch(_){storageOK=false;}
 if(owner!==state||breakFlow().active?.token!==token)return breakResult(false,'The workspace changed. Review the current break.');
 refreshBreakFlow();
 return !storageOK||breakSaveBlocked()?breakResult(false,'Your timer is paused and your break is active, but local saving needs attention. Keep this tab open and review local saving.'):breakResult(true,'Break started. Continue when you are ready.');
}
function requestBreakReturn(){
 if(!guardBlockFeedback())return breakResult(false,'Answer the completed work check-in first.');
 const flow=breakFlow();if(!flow.active)return breakResult(false,'There is no active break to continue.');
 return commitBreakTransition({...flow,active:{...flow.active,phase:'reason'}},null);
}
function cancelBreakReturn(){
 const flow=breakFlow();if(!flow.active)return breakResult(false,'This break has already ended.');
 return commitBreakTransition({...flow,active:{...flow.active,phase:'resting'}},null);
}
function resumeOpenBreak(reason,token,note=''){
 const flow=breakFlow(),active=flow.active;
 if(!active||active.token!==token||active.phase!=='reason')return breakResult(false,'This break changed. Review the current break before continuing.');
 if(!Object.hasOwn(BREAK_REASONS,reason))return breakResult(false,'Choose one reason to continue.');
 if(!guardBlockFeedback())return breakResult(false,'Answer the completed work check-in first.');
 const endedAt=Math.max(active.startedAt,Date.now()),record={token:active.token,date:active.date,startedAt:active.startedAt,endedAt,durationMs:Math.min(BREAK_RETENTION_MS,endedAt-active.startedAt),reason,note:reason==='other'?feedbackNote(note):'',sourceKind:active.resume?.kind||'none',blockId:active.resume?.kind==='block'?active.resume.blockId:''};
 const history=normalizeBreakFlow({history:[...flow.history.filter(h=>h.token!==active.token),record]}).history;
 const target=validBreakResume(active.resume);
 // Continue plus a reason also answers any readiness queued during this pause.
 // Keep the original resume target; never restart it behind another Ready prompt.
 return commitBreakTransition({...flow,active:null,ready:null,history},target?active.resume:null,target?'Break time added to your program. Your timer has resumed.':'Break time added to your program. Choose a block on today’s plan when you are ready.',null,pendingBreakRecords(state,endedAt));
}
function resolveReadiness(isReady,token){
 const owner=state,flow=breakFlow(),ready=flow.ready;
 if(!ready||ready.token!==token||typeof isReady!=='boolean')return breakResult(false,'This readiness check changed. Review the current break.');
 if(!guardBlockFeedback())return breakResult(false,'Answer the completed work check-in first.');
 if(flow.active)return breakResult(false,'Continue your open break first.');
 if(state.timer)pauseTimer(true);if(state.entryTimer)pauseEntry();
 if(owner!==state||breakFlow().ready?.token!==token)return breakResult(false,'The workspace changed. Review the current readiness check.');
 if(!guardBlockFeedback())return breakResult(false,'Your work block finished. Answer its check-in first.');
 if(!isReady)return commitBreakTransition({...flow,ready:{...ready,waiting:true,...(ready.kind==='break'?{extensionStartedAt:ready.extensionStartedAt||ready.completedAt}:{})}},null,ready.kind==='break'?'Extra break time is being added to your program. Use “I’m ready” to continue.':'Take your time. Use “I’m ready” when you want to continue.');
 const resume=readinessResume(ready),target=validBreakResume(resume);
 const draft=ready.kind==='entry'&&entryContext?.date===ready.date&&$('entryEvidence')?{date:ready.date,evidence:$('entryEvidence').value.trim().slice(0,300)}:null;
 return commitBreakTransition({...flow,ready:null},target?resume:null,target?'Ready. Your focus timer has started.':'You’re ready. Choose an unfinished focus block on today’s plan.',draft,pendingBreakRecords());
}
/* A new plan replaces future work, while interrupted work stays in a separate
   local history. It never becomes a completed block or a manual time entry. */
function replannedFocusTime(day){
 return (day?.replannedBlocks||[]).reduce((sum,b)=>sum+(FOCUS_TYPES.has(b.type)?b.trackedMs:0),0);
}
function quickReplanImpact(date,start,minutes,target=state){
 const day=target.days[date],blocks=day?.blocks||[],parents=target.planner?.days[date]||[];
 const slots=day?scheduleSlots(day,date,target):[];
 const feedbackTargetIds=(target.assistant?.feedback||[]).filter(r=>r.date===date&&r.scope!=='day').map(r=>r.targetId);
 const impact=MetronQuickPlanCore.replanImpact({blocks,activities:parents,slots,start,duration:minutes,runningBlockId:target.timer?.date===date?target.timer.blockId:null,feedbackTargetIds});
 const keep=new Set(impact.keepIds),slotById=new Map(slots.map(s=>[s.id,s]));
 const activities=[];
 for(const parent of parents){
  const children=blocks.filter(b=>b.activityId===parent.id),retained=children.filter(b=>keep.has(b.id));
  if(!children.length){
   if(parent.fixed||!['work','relax'].includes(parent.category)){
    activities.push({...parent});
    impact.occupiedSlots.push({id:parent.id,start:parent.start,end:parent.start+parent.duration,title:parent.title});
   }
   continue;
  }
  if(!retained.length)continue;
  if(retained.length===children.length){activities.push({...parent});continue;}
  const keptSlots=retained.map(b=>slotById.get(b.id));
  const from=Math.min(...keptSlots.map(s=>s.start)),to=Math.max(...keptSlots.map(s=>s.end));
  activities.push(MetronCore.activity({...parent,start:from,duration:to-from})||{...parent});
 }
 impact.activities=activities.sort((a,b)=>a.start-b.start);
 impact.activeBlockCount=impact.keepIds.length;
 impact.activeActivityCount=activities.length;
 impact.archiveCount=(day?.replannedBlocks||[]).length+impact.archiveIds.length;
 impact.occupiedSlots.sort((a,b)=>a.start-b.start||a.end-b.end);
 impact.conflict=MetronCore.overlap(start,start+minutes,impact.occupiedSlots);
 if(impact.conflict)impact.conflict={...impact.conflict,title:impact.conflict.title||blocks.find(b=>b.id===impact.conflict.id)?.title||parents.find(a=>a.id===impact.conflict.id)?.title||'a kept commitment'};
 const nextBusy=impact.occupiedSlots.find(s=>s.end>start);
 impact.availableNowMinutes=Math.max(0,(nextBusy?Math.max(start,nextBusy.start):1440)-start);
 impact.currentLoggedFocusMs=blocks.reduce((n,b)=>n+(FOCUS_TYPES.has(b.type)?b.trackedMs+(target.timer?.date===date&&target.timer.blockId===b.id?liveElapsed(target.timer):0):0),0)+replannedFocusTime(day)+manualFocusTime(day)+addedWorkMs(day);
 return impact;
}
function commitQuickReplan({date,activity,settings,remember=true,startNow=false}={}){
 const fail=(message,review=false)=>({ok:false,message,started:false,review});
 if(date!==currentDate||date!==dateKey())return fail('Start now is for today. Choose today and open a new plan.',true);
 if(breakSaveBlocked())return fail('Resolve the local save notice before replacing your plan.');
 if(!guardProgramBreak())return fail('Continue your break before changing the program. Your draft is kept.');
 if(startNow&&(!guardBlockFeedback()||!guardBreakFlow()))return fail('Finish your check-in before starting. You can still save the new plan.');
 const nowMinute=()=>new Date().getHours()*60+new Date().getMinutes();
 let a=MetronCore.activity({...activity,id:uid(),start:nowMinute()}),impact,segments;
 const validate=()=>{
  if(!a)throw Error('This plan would cross midnight. Choose a shorter plan.');
  segments=MetronCore.segments(a);impact=quickReplanImpact(date,a.start,a.duration);
  if(impact.conflict)throw Error(`This overlaps “${impact.conflict.title}”. Choose a shorter plan or edit that commitment.`);
  if(impact.activeBlockCount+segments.length>MetronCore.MAX_BLOCKS)throw Error('This day would exceed 160 active intervals. Choose a shorter plan.');
  if(impact.activeActivityCount+1>MetronCore.MAX_ACTIVITIES)throw Error('This day already has 40 retained activities. Edit the plan before adding more.');
  if(impact.archiveCount>MAX_REPLANNED_BLOCKS)throw Error('This day has reached its interrupted-block history limit. Your existing work has been kept.');
 };
 try{validate();}catch(error){return fail(error.message,true);}
 // Settle first. A failed plan save must leave the old plan safely paused,
 // rather than resuming it or losing the last active milliseconds.
 const owner=state;
 if(state.timer)pauseTimer(true);
 if(state.entryTimer)pauseEntry();
 if(owner!==state||date!==currentDate||date!==dateKey())return fail('The workspace or date changed. Review the plan again.',true);
 if(breakSaveBlocked())return fail('Your timer is paused. Resolve local saving before replacing the plan.');
 if(startNow&&(!guardBlockFeedback()||!guardBreakFlow()))return fail('The timer just ended. Answer its check-in before starting your new plan.',true);
 a=MetronCore.activity({...a,start:nowMinute()});
 try{validate();}catch(error){return fail(error.message,true);}
 const previous=state,next=structuredClone(state),day=next.days[date],stamp=Date.now();
 if(!day)return fail('This day changed. Open your plan again.',true);
 const remove=new Set([...impact.removeIds,...impact.archiveIds]),archive=new Set(impact.archiveIds);
 const originalParents=new Map((previous.planner.days[date]||[]).map(p=>[p.id,p]));
 const slots=new Map(scheduleSlots(day,date,next).map(s=>[s.id,s]));
 day.replannedBlocks=[...(day.replannedBlocks||[]),...day.blocks.filter(b=>archive.has(b.id)).map(b=>({...b,replannedAt:stamp,originalActivity:originalParents.get(b.activityId)?structuredClone(originalParents.get(b.activityId)):null}))];
 const kept=day.blocks.filter(b=>!remove.has(b.id)).map(b=>b.lockedSlot||Number.isInteger(b.startMinute)?b:{...b,startMinute:slots.get(b.id).start});
 const added=segments.map(s=>({...freshBlock(s),activityId:a.id,startMinute:a.start+s.offset}));
 day.blocks=[...kept,...added].sort((x,y)=>(x.lockedSlot?.start??x.startMinute)-(y.lockedSlot?.start??y.startMinute));
 day.selectedId=added[0].id;
 next.planner.days[date]=[...impact.activities,a].sort((x,y)=>x.start-y.start);
 if(remember)next.ui.quickPlan={...MetronQuickPlanCore.normalizeSettings(settings),used:true};
 if(startNow){
  const first=added[0];first.lockedSlot={start:first.startMinute,end:first.startMinute+first.minutes};
  beginGoalRun(first);
  if(next.assistant?.consent?.enabled){first.actualStartedAt=stamp;if(FOCUS_TYPES.has(first.type))first.feedbackRun={startedAt:stamp,trackedAtStart:0};}
  next.timer={date,blockId:first.id,startedAt:stamp,deadline:stamp+first.remainingMs};
  startActivitySegment(next,stamp);
 }
 state=next;
 try{save();}catch(_){storageOK=false;}
 if(state!==next||!storageOK||breakSaveBlocked()){
  if(state===next){state=previous;try{ThesisCloud.queue(state);}catch(_){}syncSessionAlarm();renderDaily();renderTimer();window.Metron?.refresh();window.MetronUX?.refresh();}
  return fail('The new plan was not saved. Your previous plan and recorded time are kept; the timer stays paused.',true);
 }
 window.Metron?.cancelWellnessBreak?.();
 if(startNow){armSessionAudio();setView('daily');}
 renderDaily();renderTimer();window.Metron?.refresh();window.MetronUX?.refresh();
 return {ok:true,message:startNow?'Your new plan has started. Earlier work is kept.':'Your new plan is saved. Start when you are ready.',started:startNow};
}

/* Only a new completion creates a prompt. Old completed history has no marker. */
function finishBlock(target,b,completedAt=Date.now(),date=null){
 if(b.done)return false;
 const run=normalizeFeedbackRun(b.feedbackRun,b),goalDurationMs=Math.max(0,b.trackedMs-normalizeGoalRunStart(b.goalRunStartMs,b));
 b.done=true;b.remainingMs=0;b.completedAt=completedAt;
 if(FOCUS_TYPES.has(b.type)){
  const feedback={token:uid(),completedAt,rating:null,answeredAt:0,goalDurationMs};
  if(MetronActivityCore.idOK(b.activityRunId)&&target.activity.segments.some(s=>s.runId===b.activityRunId&&s.blockId===b.id&&(!date||s.date===date)))feedback.activityRunId=b.activityRunId;
  if(target.assistant?.consent?.enabled&&run){
   const trackedMs=b.trackedMs-run.trackedAtStart;
   if(trackedMs>0&&completedAt>=run.startedAt&&trackedMs<=completedAt-run.startedAt+1)feedback.timing={startedAt:run.startedAt,stoppedAt:completedAt,trackedMs};
  }
  b.completionFeedback=feedback;
 }
 if(['break','relax'].includes(b.type)){const key=date||Object.keys(target.days).find(k=>target.days[k].blocks.includes(b));if(key)queueReadiness('break',key,b.id,completedAt,target);}
 b.feedbackRun=null;return true;
}
/* Commit an active segment exactly once. Returns the completed block, if any. */
function settleTimer({forcePause=false,target=state}={}){
 const t=target.timer;if(!t)return null;const b=target.days[t.date]?.blocks.find(x=>x.id===t.blockId);if(!b){target.activity=MetronActivityCore.closeSegment(target.activity,t,Date.now());target.timer=null;return null;}
 if(!b.lockedSlot){const slot=scheduleSlots(target.days[t.date],t.date,target).find(s=>s.id===b.id);if(slot)b.lockedSlot={start:slot.start,end:slot.end};}
 const now=Date.now();if(!forcePause&&now<t.deadline)return null;
 const consumed=liveElapsed(t,now);if(target.assistant?.consent?.enabled)b.actualStoppedAt=Math.min(now,t.deadline);b.trackedMs+=consumed;b.remainingMs=Math.max(0,t.deadline-t.startedAt-consumed);target.activity=MetronActivityCore.closeSegment(target.activity,t,Math.min(now,t.deadline),now);target.timer=null;
 if(b.remainingMs<=0){if(finishBlock(target,b,Math.min(now,t.deadline),t.date))armFocusReturn(target,t.date,b);return b;}return null;
}
/* End-of-session sound is scheduled against the audio clock, not the UI tick.
   There are no external sound files, continuous silent loops or notification permissions.
   Pausing, editing, changing sessions or muting cancels the pending cue. */
let scheduledEndSound=null,previewSound=null,remoteAlarmTimer=false,lastSessionNotice=null;
const activeEndSounds=new Set();
const MAX_SOUND_LATENESS_MS=60000;
function sessionAlarmInfo(timer=state.timer,kind='block'){
 if(!timer)return null;
 return {...timer,kind,key:[kind,timer.date,timer.blockId||'entry',timer.startedAt,timer.deadline].join('|')};
}
function activeAlarmInfo(){return state.entryTimer?sessionAlarmInfo(state.entryTimer,'entry'):sessionAlarmInfo();}
function audioSupported(){return !!(window.AudioContext||window.webkitAudioContext);}
function stopEndSound(sound){
 if(!sound)return;
 for(const {oscillator,gain} of sound.nodes){try{gain.disconnect();oscillator.stop();oscillator.disconnect();}catch(_){}}
 activeEndSounds.delete(sound);
}
function cancelScheduledEndSound(){stopEndSound(scheduledEndSound);scheduledEndSound=null;}
function clearSessionNotice(){
 lastSessionNotice=null;document.body.classList.remove('session-ended','entry-ended');
 if($('sessionEndLive'))$('sessionEndLive').textContent='';
}
function createChimeNodes(context,start,volume,kind=state.ui.alarmSound,repeats=state.ui.alarmRepeats){
 const nodes=[],level=.42*Math.max(0,Math.min(100,volume))/100;
 const patterns={bell:[880,1174.66,1567.98],chime:[523.25,659.25,783.99],digital:[1046.5,1046.5,1318.5],bowl:[261.63,392]};
 try{
  for(let repeat=0;repeat<repeats;repeat++)for(const [i,hz] of (patterns[kind]||patterns.bell).entries()){
   const oscillator=context.createOscillator(),gain=context.createGain(),at=start+repeat*2.2+i*.26;
   nodes.push({oscillator,gain});oscillator.type=kind==='digital'?'triangle':'sine';oscillator.frequency.setValueAtTime(hz,at);
   gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(level,at+.018);
   gain.gain.exponentialRampToValueAtTime(.0001,at+(kind==='digital'?.22:1.15));gain.gain.linearRampToValueAtTime(0,at+1.2);
   oscillator.connect(gain);gain.connect(context.destination);oscillator.start(at);oscillator.stop(at+1.24);
  }
  return nodes;
 }catch(error){stopEndSound({nodes});throw error;}
}
function scheduleEndSound(info=null,delaySeconds=0,volume=state.ui.endSoundVolume,kind=state.ui.alarmSound,repeats=state.ui.alarmRepeats){
 if(!audioContext||audioContext.state!=='running'||volume<=0)return null;
 try{
  const start=audioContext.currentTime+Math.max(.015,delaySeconds);
  const sound={key:info?.key||null,start,volume,kind,repeats,context:audioContext,nodes:createChimeNodes(audioContext,start,volume,kind,repeats)};
  activeEndSounds.add(sound);
  let ended=0;
  for(const node of sound.nodes)node.oscillator.onended=()=>{
   try{node.oscillator.disconnect();node.gain.disconnect();}catch(_){}
   if(++ended===sound.nodes.length)activeEndSounds.delete(sound);
  };
  return sound;
 }catch(_){return null;}
}
function syncSessionAlarm(){
 const info=activeAlarmInfo();
 if(info)clearSessionNotice();
 if(!state.ui.endSoundEnabled){
  cancelScheduledEndSound();
  for(const sound of [...activeEndSounds])if(sound!==previewSound)stopEndSound(sound);
  return;
 }
 if(!info||remoteAlarmTimer||!audioContext||audioContext.state!=='running'){
  cancelScheduledEndSound();return;
 }
 const delay=(info.deadline-Date.now())/1000;
 if(scheduledEndSound?.key===info.key&&scheduledEndSound.volume===state.ui.endSoundVolume&&scheduledEndSound.kind===state.ui.alarmSound&&scheduledEndSound.repeats===state.ui.alarmRepeats){
  // Correct for a suspended audio clock or a changed wall clock, without replaying a cue.
  const drift=scheduledEndSound.start-audioContext.currentTime-delay;
  if(delay<=0||Math.abs(drift)<1)return;
 }
 cancelScheduledEndSound();
 if(delay>0)scheduledEndSound=scheduleEndSound(info,delay);
}
function initAudio(){
 try{
  const C=window.AudioContext||window.webkitAudioContext;
  if(!C){renderSoundControls();return Promise.resolve(false);}
  if(!audioContext||audioContext.state==='closed'){
   audioContext=new C();
   audioContext.addEventListener('statechange',()=>{syncSessionAlarm();renderSoundControls();});
  }
  const ready=()=>{syncSessionAlarm();renderSoundControls();return audioContext.state==='running';};
  if(audioContext.state==='running')return Promise.resolve(ready());
  return audioContext.resume().then(ready).catch(()=>{renderSoundControls();return false;});
 }catch(_){renderSoundControls();return Promise.resolve(false);}
}
function armSessionAudio(){
 remoteAlarmTimer=false;clearSessionNotice();
 if(state.ui.endSoundEnabled)initAudio();
}
function finishSessionSound(info){
 // Detach a due cue BEFORE save() reconciles the now-empty timer. Otherwise the
 // render tick can cancel a cue just as the first note is about to sound.
 if(!info)return;
 const sound=scheduledEndSound?.key===info.key?scheduledEndSound:null;
 if(sound)scheduledEndSound=null;
 const stale=Date.now()-info.deadline>MAX_SOUND_LATENESS_MS;
 if(stale||remoteAlarmTimer||!state.ui.endSoundEnabled){stopEndSound(sound);return;}
 if(sound&&sound.context.state==='running'&&sound.start-sound.context.currentTime<.3)return;
 stopEndSound(sound);
 if(audioContext?.state==='running')scheduleEndSound(info,0);
}
function signalSessionEnd(info,block=null){
 const title=info.kind==='entry'?'Entry timer complete':block?.type==='break'?'Break complete':'Session complete';
 const text=info.kind==='entry'?'Entry timer complete. Confirm the action only if you did it.':`${title}: ${block?.title||'Your block'}. Take a moment before starting the next block.`;
 lastSessionNotice={...info,title};
 $('sessionEndLive').textContent=text;renderSessionNotice();
}
function renderSessionNotice(){
 if(!lastSessionNotice)return;
 const info=lastSessionNotice;
 if(state.timer||state.entryTimer){clearSessionNotice();return;}
 const block=info.kind==='block'?state.days[info.date]?.blocks.find(b=>b.id===info.blockId):null;
 if(info.kind==='block'&&!block?.done){clearSessionNotice();return;}
 document.title=info.title+' — Metron';
 const selected=info.kind==='block'&&currentDate===info.date&&getSelected()?.id===info.blockId;
 document.body.classList.toggle('session-ended',selected);
 document.body.classList.toggle('entry-ended',info.kind==='entry');
 if(selected){$('minimalState').textContent=info.title;$('timerState').textContent=info.title.toUpperCase();}
}
function renderSoundControls(){
 const supported=audioSupported(),enabled=state.ui.endSoundEnabled,waiting=enabled&&!!activeAlarmInfo()&&!remoteAlarmTimer&&audioContext?.state!=='running';
 for(const button of document.querySelectorAll('[data-sound-toggle]')){
  const glyph=enabled?'bell':'bell-off';
  if(button.dataset.glyph!==glyph){button.innerHTML=icon(glyph);button.dataset.glyph=glyph;}
  button.setAttribute('aria-pressed',String(enabled));button.disabled=!supported;
  button.classList.toggle('sound-needs-gesture',waiting);
  button.title=!supported?'Audio unavailable in this browser. Visual end cues remain on.':enabled?`End chime on · ${state.ui.endSoundVolume}%. Click to mute.${waiting?' Click once in the page to enable audio.':''}${remoteAlarmTimer?' This timer’s sound is handled in its starting tab.':''}`:'End chime muted. Click to turn on.';
 }
}
function fillSoundSettings(){
 $('endSoundEnabledInput').checked=state.ui.endSoundEnabled;
 $('dmAlarmSound').value=state.ui.alarmSound;$('dmAlarmRepeats').value=state.ui.alarmRepeats;window.Metron?.fillSettings();
 $('endSoundVolumeInput').value=state.ui.endSoundVolume;
 $('endSoundVolumeValue').textContent=state.ui.endSoundVolume+'%';
 $('testSessionChime').disabled=!audioSupported();
 $('endSoundFeedback').textContent=audioSupported()?'An audible, finite alarm. Choose a voice, volume, and up to three plays.':'Audio is not available in this browser. The visual end cue still works.';
}
function bindSessionSound(){
 document.querySelectorAll('[data-sound-toggle]').forEach(button=>button.addEventListener('click',()=>{
  state.ui.endSoundEnabled=!state.ui.endSoundEnabled;
  if(state.ui.endSoundEnabled)initAudio();else{stopEndSound(previewSound);previewSound=null;}
  save();toast(state.ui.endSoundEnabled?'End-of-session chime on.':'Sound muted. Visual end cues stay on.');
 }));
 $('endSoundVolumeInput').addEventListener('input',event=>{$('endSoundVolumeValue').textContent=event.target.value+'%';});
 $('testSessionChime').addEventListener('click',async()=>{
  const level=Number($('endSoundVolumeInput').value);
  $('endSoundFeedback').textContent='Enabling audio…';
  const ready=await initAudio();
  if(!$('workspaceSettings').open)return;
  stopEndSound(previewSound);previewSound=null;
  if(ready)previewSound=scheduleEndSound(null,0,level,$('dmAlarmSound').value,Number($('dmAlarmRepeats').value));
  $('endSoundFeedback').textContent=level===0?'Volume is 0%. The preview is muted.':previewSound?`Playing a preview at ${level}%. Adjust your device volume if needed.`:'Sound is blocked or unavailable. Check browser sound permissions; the visual cue remains on.';
 });
 $('workspaceSettings').addEventListener('close',()=>{stopEndSound(previewSound);previewSound=null;});
 // Browsers require a gesture after reload before a restored timer can sound.
 const unlock=()=>{if(state.ui.endSoundEnabled&&activeAlarmInfo()&&!remoteAlarmTimer&&audioContext?.state!=='running')initAudio();};
 document.addEventListener('pointerdown',unlock,{capture:true,passive:true});
 document.addEventListener('keydown',unlock,{capture:true});
 renderSoundControls();
}
function pauseTimer(quiet=false){if(!state.timer)return;const finished=settleTimer({forcePause:true});save();if(finished&&!quiet)toast(`Finished: ${finished.title}`);}
function setDate(key){
 if(historyFullFor(key)){
  $('datePicker').value=currentDate;
  if($('uxDate'))$('uxDate').value=currentDate;
  toast(HISTORY_FULL);return;
 }
 if(validDate(key)&&key!==currentDate){pauseEntry();if($('entryDialog').open)closeEntry();}if(!validDate(key)){toast('Choose a valid date.');return;}if(state.timer&&key!==currentDate){pauseTimer(true);toast('Timer paused. Each day keeps its own plan and progress.');}currentDate=key;calendarMonth=key.slice(0,7)+'-01';weekStart=monday(key);getDay();save();renderDaily();renderTimer();renderWorkspaceNotice();}
function setView(view){
 const item=MINIMAL_VIEWS.find(x=>x[0]===view);if(!item)return;
 if(view!=='daily'&&document.body.classList.contains('focus-mode'))toggleFocus();
 currentView=view;$('handoverShortcut').hidden=view!=='notes' && !!window.MetronPace;updateDesignNavigation(view);window.MetronPace?.changed();window.Metron?.refreshMode();
 for(const [key,tab,panel] of MINIMAL_VIEWS){const active=key===view;$(panel).hidden=!active;$(tab).setAttribute('aria-selected',String(active));$(tab).tabIndex=active?0:-1;}
 if(view==='weekly'){renderWeekly();window.MetronActivity?.render();}else if(view==='system')renderSystem();else renderDaily();
}

function renderDaily(){
 const d=getDay();$('dateHeading').textContent=prettyDate(currentDate,{weekday:'long',day:'numeric',month:'long',year:'numeric'});$('datePicker').value=currentDate;$('todayButton').disabled=currentDate===dateKey();
 for(const [id,key]of [['deliverable','deliverable'],['thesisSection','section'],['doneMeans','doneMeans'],['progressNote','progress'],['blockerNote','blocker'],['nextAction','nextAction']])$(id).value=d[key];
 updateDeliverableStatus();const previous=Object.keys(state.days).filter(k=>k<currentDate&&state.days[k].nextAction.trim()).sort().pop();carryAction=previous?state.days[previous].nextAction:'';$('carryNote').hidden=!carryAction||!!d.deliverable.trim();if(carryAction)$('carryText').textContent=`From ${prettyDate(previous,{day:'numeric',month:'short'})}: ${carryAction}`;
 renderBlocks();renderTimer();renderStats();renderParking();renderHabits();renderSageDashboard();renderMinimalHome();window.MetronActivity?.changed();
}
function updateDeliverableStatus(){const d=getDay();$('deliverableDone').checked=d.deliverableDone;$('deliverableCard').classList.toggle('completed-output',d.deliverableDone);$('deliverableBadge').textContent=d.deliverableDone?'FINISHED':'THE DAY’S PRIORITY';}
function renderBlocks(){
 const d=getDay();
 if(!d.blocks.some(b=>b.id===d.selectedId))d.selectedId=(d.blocks.find(b=>!b.done)||d.blocks[0])?.id||null;
 const timer=$('designTimer'),restoreFocus=timer?.contains(document.activeElement)?document.activeElement.id:null;
 if(timer)$('timerGarage').append(timer);
 const slots=scheduleSlots(d);let minutes=slots.length?slots.at(-1).end:timeToMinutes(d.timelineStart)+getHabit().entryMinutes;
 $('blockList').innerHTML=d.blocks.length?d.blocks.map((b,i)=>{
   const {start,end}=slots[i];
   const active=b.id===d.selectedId;
   const expanded=active&&(expandedBlockId===b.id||runningFor(b));
   const status=b.done?'Complete':runningFor(b)?'In progress':b.remainingMs<b.minutes*60000?'Paused':'Planned';
   const glyph=b.type==='break'?'coffee':b.type==='analysis'?'chart':b.type==='reading'?'book':b.type==='planning'?'compass':b.type==='admin'?'note':'note';
   const label=b.done?'Done':runningFor(b)?'Pause':b.remainingMs<b.minutes*60000?'Resume':'Start';
   return `${b.startMinute!==null&&b.startMinute!==undefined?`<div class="session-divider">${icon('clock')}<span>${i?'New session':'Session starts'} · ${timelineTime(start)}</span></div>`:''}<div class="timeline-step plan-step ${expanded?'selected expanded':''} ${b.done?'done':''} ${b.type==='break'?'block-break':''}" data-id="${b.id}" data-type="${b.type}">
     <div class="step-card"><div class="block-row">
       <button class="drag-handle" draggable="${hasWorked(b)?'false':'true'}" data-drag-id="${b.id}" aria-label="Reorder ${escapeHtml(b.title)}. Use the up and down arrow keys, or open its editor." title="${hasWorked(b)?'Started or completed block: schedule kept':'Drag to reorder · arrow keys also work'}">${icon('grip')}</button>
       <span class="block-kind kind-${b.type}" aria-hidden="true">${icon(glyph)}</span>
       <button class="plan-time" data-action="edit" title="Edit ${b.minutes}-minute block" aria-label="Edit planned time for ${escapeHtml(b.title)}"><span>${timelineTime(start)}<span class="time-dash"> – </span>${timelineTime(end)}</span><small>${escapeHtml(blockProgramLabel(d,b))} · ${status}</small></button>
       <button class="block-select" data-action="select" aria-expanded="${expanded}" aria-label="Show timer for ${escapeHtml(b.title)}"><span class="block-title">${escapeHtml(b.title)}</span><span class="block-output">${escapeHtml(b.output||TYPE_LABELS[b.type])}</span></button>
       <button class="plan-start ${b.done?'is-done':''}" data-action="${b.done?'select':'start'}" aria-label="${label} ${escapeHtml(b.title)}" ${currentDate!==dateKey()&&!b.done&&!runningFor(b)?'disabled':''}>${icon(b.done?'check':runningFor(b)?'pause':'play')}<span>${label}</span></button>
       <button class="icon-btn plan-edit" data-action="edit" title="Edit, reorder or remove block" aria-label="Edit ${escapeHtml(b.title)}">${icon('more')}</button>
     </div>
     ${expanded?'<div id="selectedTimerMount"></div>':''}
     </div></div>`;
 }).join(''):'<div class="empty-blocks">Begin with one block.<br><span>Add your own, or choose a rhythm below.</span></div>';
 const focus=d.blocks.filter(b=>FOCUS_TYPES.has(b.type)).reduce((sum,b)=>sum+b.minutes,0),breaks=d.blocks.filter(b=>b.type==='break').reduce((sum,b)=>sum+b.minutes,0),admin=d.blocks.filter(b=>b.type==='admin').reduce((sum,b)=>sum+b.minutes,0);
 $('planTotal').textContent=`${duration(programDurationMs(d))} program · ${duration(focus*60000+addedWorkMs(d))} focus · ${duration(programBreakMs(d))} breaks${admin?' · '+duration(admin*60000)+' admin':''}`;
 $('saveTemplate').disabled=d.blocks.length===0;
 if(document.activeElement!==$('timelineStart'))$('timelineStart').value=d.timelineStart||state.routine.time||'09:00';
 $('wrapPlanTime').textContent=plainTimelineTime(minutes);
 $('timelinePlanLabel').textContent=`${d.blocks.length} block${d.blocks.length===1?'':'s'} · finish ${plainTimelineTime(minutes)}`;
 updatePreparationStep();mountDesignTimer();renderHabits();if(restoreFocus)$(restoreFocus)?.focus({preventScroll:true});renderMinimalPlan();
}

function nextUnfinished(){const d=getDay(),index=d.blocks.findIndex(b=>b.id===d.selectedId);return d.blocks.slice(index+1).find(b=>!b.done)||d.blocks.slice(0,index).find(b=>!b.done);}
function renderTimer(){
 const b=getSelected(),isRunning=runningFor(b),ms=b?remaining(b):0;
 $('timerTitle').textContent=b?b.title:'Add a block to get started';$('timerCategory').textContent=b?`${TYPE_LABELS[b.type]} · BLOCK ${String(getDay().blocks.indexOf(b)+1).padStart(2,'0')}`:'YOUR FOCUS SPACE';$('timerDigits').textContent=b?clock(ms):'00:00';
 const progress=b?b.done?100:Math.min(100,Math.max(0,(1-ms/(b.minutes*60000))*100)):0;$('timerRing').style.setProperty('--progress',`${progress}%`);$('timerRing').setAttribute('aria-valuenow',String(Math.round(progress)));
 $('timerState').textContent=!b?'NO BLOCK SELECTED':b.done?'BLOCK COMPLETE':isRunning?b.type==='break'?'TAKE A PROPER BREAK':'STAY WITH THIS ONE TASK':ms<b.minutes*60000?'PAUSED · PICK UP HERE':'READY WHEN YOU ARE';
 const primaryText=!b?'Add a block':b.done?nextUnfinished()?(currentDate!==dateKey()?'Select next block':nextUnfinished().type==='break'?'Start next break':'Start next focus'):'All blocks complete':isRunning?'Pause':ms<b.minutes*60000?'Resume block':b.type==='break'?'Start break':b.type==='admin'?'Start block':'Start focus';
 $('timerToggle').innerHTML=icon(isRunning?'pause':b?.done?'chevron-right':'play')+`<span id="timerToggleText">${primaryText}</span>`;$('timerToggle').disabled=!!b&&b.done&&!nextUnfinished();$('resetTimer').disabled=!b;$('completeTimer').disabled=!b||b.done;
 $('timerFootnote').textContent=b?.done?'Save your result before moving on.':b?.output||'One block at a time. No automatic starts.';
 $('runningPill').hidden=!state.timer;if(state.timer)$('runningText').textContent=clock(Math.max(0,state.timer.deadline-Date.now()));
 document.title=isRunning?`${clock(ms)} · ${b.title} — Metron`:'Metron — Focus';updateInlineTimer();renderPairing();renderPhoneReminder();tickEntryUI();renderMinimalTimerState();renderSoundControls();renderSessionNotice();
}
function renderStats(){const d=getDay(),f=d.blocks.filter(b=>FOCUS_TYPES.has(b.type));$('blocksStat').textContent=`${f.filter(b=>b.done).length} / ${f.length}`;$('timeStat').textContent=duration(focusTime(d,currentDate));$('plannedStat').textContent=duration(f.reduce((s,b)=>s+b.minutes*60000,0));renderTimeProgress();updateCalendarCells();updateSageMetrics();renderSegmentWeek();updateMinimalTime();}
function renderParking(){const list=state.parking;$('parkList').innerHTML=list.map(p=>`<li class="park-item"><span>${escapeHtml(p.text)}</span><button class="icon-btn" data-park-id="${p.id}" aria-label="Remove parked idea: ${escapeHtml(p.text)}" title="Remove idea">${icon('x')}</button></li>`).join('');$('parkEmpty').hidden=!!list.length;$('parkCount').textContent=list.length?`${list.length} PARKED`:'PARKING LOT';}
function renderWeekly(){
 window.MetronPace?.changed();
 const w=getWeek(),end=shiftDate(weekStart,6);$('weekRange').textContent=`${prettyDate(weekStart,{day:'numeric',month:'short'})} – ${prettyDate(end,{day:'numeric',month:'short',year:'numeric'})}`;$('thisWeek').disabled=weekStart===monday(dateKey());
 for(const [id,key]of [['weekGoal','goal'],['weekReflection','reflection'],['weekChange','change'],['weekNext','next']])if(document.activeElement!==$(id))$(id).value=w[key];
 renderWeeklyStats();$('weekRows').innerHTML=Array.from({length:7},(_,i)=>{const key=shiftDate(weekStart,i),d=state.days[key];return `<tr><td><button class="day-link" data-date="${key}">${prettyDate(key,{weekday:'short'})}<span class="week-day-number">${prettyDate(key,{day:'numeric',month:'short'})}</span></button></td><td><span class="table-habit" data-week-habit="${key}"></span>${d?.deliverable?escapeHtml(d.deliverable):'<span class="subtle">No deliverable set</span>'}${d?.deliverableDone?'<span class="table-done">✓ In the project</span>':''}</td><td data-week-time="${key}"></td></tr>`;}).join('');renderWeeklyHabits();paintWeeklyTime();
}
function renderWeeklyStats(){let outputs=0,time=0,blocks=0;for(let i=0;i<7;i++){const key=shiftDate(weekStart,i),d=state.days[key];if(!d)continue;outputs+=d.deliverableDone?1:0;time+=focusTime(d,key);blocks+=d.blocks.filter(b=>b.done&&FOCUS_TYPES.has(b.type)).length;}$('weekOutputs').textContent=outputs;$('weekTime').textContent=duration(time);$('weekBlocks').textContent=blocks;paintWeeklyTime();}
function selectBlock(id){const b=getDay().blocks.find(x=>x.id===id);if(!b)return false;if(state.timer&&!runningFor(b)){pauseTimer(true);toast('Previous block paused.');}if(!guardBlockFeedback())return false;getDay().selectedId=id;save();renderBlocks();renderTimer();renderStats();return true;}
function toggleTimer(){
 expandedBlockId=getSelected()?.id||null;
 let b=getSelected();
 if(runningFor(b)){pauseTimer();renderBlocks();renderTimer();renderStats();return;}
 if(state.timer&&pendingBlockFeedback()){pauseTimer();renderBlocks();renderTimer();renderStats();guardBlockFeedback();return;}
 if(!guardBlockFeedback()||!guardBreakFlow())return;
 pauseEntry();if(!guardBlockFeedback()||!guardBreakFlow())return;if(!b){openBlock();return;}
 if(b.done){const n=nextUnfinished();if(n){selectBlock(n.id);if(currentDate===dateKey())toggleTimer();}return;}
 if(currentDate!==dateKey()){toast('Start or resume timers on today’s plan. Past work can be recorded manually.');return;}
 if(state.timer)pauseTimer(true);if(!guardBlockFeedback()||!guardBreakFlow())return;freezeWorkedSchedule(getDay());freezeBlockSlot(b);
 if(b.remainingMs<=0){finishBlock(state,b);save();renderBlocks();renderTimer();renderStats();toast('The countdown is already complete. Use Restart to run it again.');return;}
 const now=Date.now();
 beginGoalRun(b);
 if(state.assistant?.consent?.enabled){
  if(!b.actualStartedAt)b.actualStartedAt=now;
  if(FOCUS_TYPES.has(b.type)&&b.remainingMs===b.minutes*60000)b.feedbackRun={startedAt:now,trackedAtStart:b.trackedMs};
 }else b.feedbackRun=null;
 state.timer={date:currentDate,blockId:b.id,startedAt:now,deadline:now+b.remainingMs};startActivitySegment(state,now);armSessionAudio();save();renderBlocks();renderTimer();renderStats();
}
function completeBlock(id){const b=getDay().blocks.find(x=>x.id===id);if(!b||!guardBlockFeedback())return;freezeWorkedSchedule(getDay());freezeBlockSlot(b);const wasDone=b.done;if(runningFor(b))pauseTimer(true);if(wasDone){b.done=false;b.completedAt=null;b.completionFeedback=null;b.feedbackRun=null;b.activityRunId=null;delete b.intendedGoal;b.goalRunStartMs=b.trackedMs;b.remainingMs=b.minutes*60000;toast('Block reopened. The countdown is reset; logged time is kept.');}else{finishBlock(state,b);toast(b.type==='break'?'Break completed.':`Completed: ${b.title}`);}save();renderBlocks();renderTimer();renderStats();}
async function restartBlock(){const b=getSelected(),workspace=state,day=currentDate;if(!b||!guardBlockFeedback()||!guardBreakFlow())return;const ok=await confirmAction('Restart this block?',`The countdown will return to ${b.minutes} minutes. Previously logged time is kept. The block will be marked unfinished.`,'Restart');if(!ok||state!==workspace||day!==currentDate||!guardBlockFeedback()||!guardBreakFlow())return;if(runningFor(b))pauseTimer(true);if(!guardBlockFeedback()||!guardBreakFlow())return;b.done=false;b.completedAt=null;b.completionFeedback=null;b.feedbackRun=null;b.activityRunId=null;delete b.intendedGoal;b.goalRunStartMs=b.trackedMs;b.remainingMs=b.minutes*60000;save();renderBlocks();renderTimer();renderStats();toast('Countdown restarted. Logged time retained.');}
function openBlock(id=null){
 if(!guardBlockFeedback())return;
 const grouped=id&&getDay().blocks.find(b=>b.id===id);if(grouped?.activityId&&window.Metron){window.Metron.openActivity(grouped.activityId);return;}

 const d=getDay();if(!id&&d.blocks.length>=MetronCore.MAX_BLOCKS){toast('A daily plan can contain up to 160 intervals.');return;}
 editId=id;editDate=currentDate;pendingMove=0;const b=id?d.blocks.find(b=>b.id===id):null;if(id&&!b)return;
 freezeWorkedSchedule(d);
 if(b&&runningFor(b)){pauseTimer(true);renderTimer();renderBlocks();renderStats();toast('Timer paused while you edit this block.');}
 if(!guardBlockFeedback())return;
 $('blockDialogTitle').textContent=b?'Edit focus block':'Add a focus block';
 $('blockTitle').value=b?.title||'';$('blockMinutes').value=b?.minutes||45;$('blockType').value=b?.type||'writing';
 $('blockOutput').value=b?.output||'';$('blockEntry').value=b?.entryAction||'';
 $('blockMinutes').disabled=!!b?.done;$('blockType').disabled=!!b&&hasWorked(b);
 $('durationChips').hidden=!!b?.done;$('blockQuickChoices').closest('.single-block-quick').hidden=!!b&&hasWorked(b);
 $('blockHistoryNote').hidden=!b||!hasWorked(b);
 $('blockHistoryNote').textContent=b?.done?'Completed block: its time slot, duration and activity type are kept as history. You can still edit the name and output.':b&&hasWorked(b)?'Started block: its start stays fixed. Changing the duration keeps elapsed countdown time; the activity type is locked to protect time totals.':'';
 $('deleteBlock').hidden=!b;$('reorderTools').hidden=!b;$('blockError').hidden=true;
 updateMoveTools();setupStartChooser('block',b);$('blockDialog').showModal();
}
function updateMoveTools(){
 const blocks=getDay().blocks,from=blocks.findIndex(b=>b.id===editId),index=from+pendingMove;
 $('blockPosition').textContent=from<0?'':hasWorked(blocks[from])?'Started / completed blocks stay in place':`Position ${index+1} of ${blocks.length}`;
 $('moveBlockUp').disabled=!canReorderBlock(from,index-1);$('moveBlockDown').disabled=!canReorderBlock(from,index+1);
 if($('blockStartChooser'))updateStartChooser('block');
}
function saveBlock(event){
 event.preventDefault();const error=message=>{$('blockError').textContent=message;$('blockError').hidden=false;};
 if(!guardProgramBreak())return;
 if(!guardBlockFeedback())return;
 if(editDate!==currentDate){error('The selected day changed. Close this editor and try again.');return;}
 const title=$('blockTitle').value.trim(),minutes=Number($('blockMinutes').value),type=$('blockType').value,output=$('blockOutput').value.trim(),entryAction=$('blockEntry').value.trim();
 if(!title||!Number.isInteger(minutes)||minutes<1||minutes>360||!Object.hasOwn(TYPE_LABELS,type)){error('Enter a name and a whole-number duration between 1 and 360 minutes.');return;}
 const d=getDay();freezeWorkedSchedule(d);
 if(editId){
  const index=d.blocks.findIndex(b=>b.id===editId);if(index<0){error('This block no longer exists. Close the editor and try again.');return;}
  const b=d.blocks[index],worked=hasWorked(b),choice=worked?null:ensureStartChoice('block',minutes,startCandidates('block'));
  if(choice?.error){error(choice.error);return;}
  const candidate={...d,blocks:d.blocks.map(x=>({...x}))},future=candidate.blocks[index];
  if(!b.done)future.minutes=minutes;
  if(pendingMove&&canReorderBlock(index,index+pendingMove))reorderWithAnchors(candidate,index,index+pendingMove);
  if(!worked)future.startMinute=choice.anchor;
  const collision=newScheduleConflict(candidate,d);
  if(collision){error(`This edit would overlap “${collision.a.title}” and “${collision.b.title}”. Adjust the later session start or use a shorter duration.`);return;}
  if(!b.done&&b.minutes!==minutes){
   const used=Math.max(0,b.minutes*60000-b.remainingMs);b.remainingMs=Math.max(0,minutes*60000-used);
   if(used>0&&b.remainingMs===0){finishBlock(state,b);if(b.lockedSlot)b.lockedSlot.end=b.lockedSlot.start+minutes;}
  }
  Object.assign(b,{title,minutes:b.done&&$('blockMinutes').disabled?b.minutes:minutes,type:worked?b.type:type,output,entryAction});
  if(!FOCUS_TYPES.has(b.type))delete b.intendedGoal;
  if(pendingMove&&canReorderBlock(index,index+pendingMove))reorderWithAnchors(d,index,index+pendingMove);
  if(!worked)b.startMinute=choice.anchor;
 }else{
  if(d.blocks.length>=MetronCore.MAX_BLOCKS){error('A daily plan can contain up to 160 intervals.');return;}
  const choice=ensureStartChoice('block',minutes,d.blocks);if(choice.error){error(choice.error);return;}
  const noPending=d.blocks.every(b=>b.done),b=freshBlock({title,minutes,type,output,entryAction});b.startMinute=choice.anchor;d.blocks.push(b);
  if(!d.selectedId||noPending||getSelected()?.done){d.selectedId=b.id;expandedBlockId=null;}
 }
 save();$('blockDialog').close();renderBlocks();renderTimer();renderStats();toast(editId?'Block updated. Recorded time is unchanged.':'Block added at the chosen time. Press Start when ready.');
}
async function deleteEditedBlock(){if(!guardProgramBreak())return;const workspace=state,date=currentDate,d=getDay(),b=d.blocks.find(x=>x.id===editId);if(!b||!guardBlockFeedback())return;const ok=await confirmAction('Delete this block?',`“${b.title}” and its timer-recorded time will be removed from this day. Goal allocations and separately recorded work or breaks remain in history.`,'Delete');if(!ok||state!==workspace||date!==currentDate||!guardBlockFeedback()||!guardProgramBreak())return;if(runningFor(b))pauseTimer(true);if(!guardBlockFeedback())return;d.blocks=d.blocks.filter(x=>x.id!==b.id);if(d.selectedId===b.id)d.selectedId=(d.blocks.find(x=>!x.done)||d.blocks[0])?.id||null;save();$('blockDialog').close();renderDaily();toast('Block deleted.');}
function confirmAction(title,message,accept='Continue'){
 return new Promise(resolve=>{
  const dialog=$('confirmDialog');if(dialog.open){resolve(false);return;}
  $('confirmTitle').textContent=title;$('confirmMessage').textContent=message;$('confirmAccept').textContent=accept;
  let finished=false;
  function done(value){
   if(finished)return;finished=true;
   $('confirmAccept').removeEventListener('click',yes);$('confirmCancel').removeEventListener('click',no);dialog.removeEventListener('cancel',cancel);dialog.removeEventListener('close',closed);
   if(dialog.open)dialog.close();resolve(value);
  }
  const yes=()=>done(true),no=()=>done(false),cancel=e=>{e.preventDefault();done(false);},closed=()=>done(false);
  $('confirmAccept').addEventListener('click',yes);$('confirmCancel').addEventListener('click',no);dialog.addEventListener('cancel',cancel);dialog.addEventListener('close',closed);
  dialog.showModal();$('confirmCancel').focus();
 });
}
function toggleFocus(){
 const dialog=$('designFocusDialog');
 if(dialog.open){dialog.close();return;}
 document.body.classList.add('focus-mode');
 $('focusViewButton').setAttribute('aria-label','Exit focus view');
 $('focusViewButton').title='Exit focus view';
 $('focusViewButton').innerHTML=icon('collapse');
 mountDesignTimer();dialog.showModal();$('timerToggle').focus();
}
function backupSnapshot(){
 const copy=JSON.parse(JSON.stringify(state));
 settleTimer({forcePause:true,target:copy});settleEntry({forcePause:true,target:copy});
 copy.exportedAt=new Date().toISOString();
 return copy;
}
// Existing explicit JSON export API. User actions first request confirmation.
function exportWorkspace(){const copy=backupSnapshot();const blob=new Blob([JSON.stringify(copy,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`metron-backup-${dateKey()}.json`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Backup exported. It contains your full workspace.');}
// Check raw completion times on explicit restore only. Normalisation can
// discard a future answer or session before the user sees the replacement prompt.
function checkRestoreClock(days, now){
 const ahead=value=>Number.isFinite(value)&&value>now+60000;
 const stopped=()=>{throw new Error('Backup not restored. A recorded completion or check-in is in the future. Check both device clocks and try again. Your workspace is unchanged.');};
 for(const date of Object.keys(days)){
  const day=days[date];
  for(const list of [day?.blocks,day?.replannedBlocks]){
   if(!Array.isArray(list))continue;
   for(const block of list){
    const feedback=block?.completionFeedback;
    if((block?.done===true&&ahead(block.completedAt))||ahead(feedback?.completedAt)||ahead(feedback?.answeredAt))stopped();
   }
  }
  if(Array.isArray(day?.goalSessions)&&day.goalSessions.some(row=>ahead(row?.completedAt)))stopped();
 }
}
let backupImportBusy=false;
async function importWorkspace(event){
 const input=event.target,file=input.files?.[0];if(!file)return;
 if(backupImportBusy||window.MetronBackupUI?.busy()){input.value='';return;}
 backupImportBusy=true;
 try{
  const owner=state, before=JSON.stringify(state);
  const stillCurrent=()=>{
   if(owner!==state||JSON.stringify(state)!==before||ThesisCloud.pending)
    throw Error('Workspace changed or saving is pending. Check your work and try importing again.');
  };
  const cryptoBox=window.MetronBackupCrypto;
  const limit=12*1024*1024, wrapped=/\.metron\.json$/i.test(file.name||'');
  const max=wrapped&&cryptoBox?cryptoBox.MAX_FILE:limit;
  if(file.size>max)throw Error('The backup is too large (maximum 12 MB before encryption).');
  let raw=JSON.parse(await file.text());
  stillCurrent();
  const encrypted=cryptoBox?.encrypted(raw);
  if(wrapped&&!encrypted)throw Error('This file is not an encrypted Metron backup.');
  if(encrypted){
   const answer=await window.MetronBackupUI?.unlock(raw);
   if(!answer)return;
   raw=answer.data;
   stillCurrent();
  }
  const readAt=Date.now(),imported=normalizeState(raw);
  checkRestoreClock(raw.days,readAt);
  settleTimer({forcePause:true,target:imported});settleEntry({forcePause:true,target:imported});
  const ok=await confirmAction('Replace your workspace?','This replaces all current plans, notes, and recorded time with the backup. Export your current workspace first to keep a separate copy.','Restore backup');if(!ok)return;
  stillCurrent();
  const previous={state,saveBlocked,recoveryRaw,systemDirty,editId,expandedBlockId,currentDate,calendarMonth,weekStart};
  // An explicit restore is a new collection history, even when it restores
  // observations deleted earlier. Old queued batches remain retired. Reloads
  // and cross-tab application continue to preserve their saved epoch.
  imported.activity.epoch=uid();
  window.MetronWeekPlan?.lock?.();window.MetronPace?.lock?.();state=imported;saveBlocked=false;recoveryRaw='';systemDirty=false;editId=null;expandedBlockId=null;currentDate=availableDate(dateKey());calendarMonth=currentDate.slice(0,7)+'-01';weekStart=monday(currentDate);getDay();prepareGoalDay(dateKey());
  try{save();}catch(_){storageOK=false;}
  if(state!==imported||!storageOK||breakSaveBlocked()){
   if(state===imported){
    ({state,saveBlocked,recoveryRaw,systemDirty,editId,expandedBlockId,currentDate,calendarMonth,weekStart}=previous);
    try{ThesisCloud.queue(state);}catch(_){}
    syncSessionAlarm();renderSoundControls();window.MetronActivity?.changed();window.MetronCompletionFeedback?.changed();window.MetronBreakControls?.changed();window.MetronFocusReturn?.changed();
   }
   toast('Backup was not restored. Your previous workspace is kept. Review local saving and try again.');return;
  }
  $('dataDialog').close();setView('daily');renderWorkspaceNotice();toast('Workspace restored. All timers are paused.');
 }catch(e){toast(e instanceof SyntaxError?'The selected file is not valid JSON.':e.message||'The backup could not be read.');}
 finally{backupImportBusy=false;input.value='';}
}
async function clearWorkspace(){const ok=await confirmAction('Clear all saved work?','Every plan, note, and recorded timer in this local workspace will be removed. Export a backup first. If this is your sharing device, your Friends totals will also update.','Clear workspace');if(!ok)return;window.MetronWeekPlan?.lock?.();window.MetronPace?.lock?.();state=freshState();saveBlocked=false;recoveryRaw='';systemDirty=false;editId=null;expandedBlockId=null;currentDate=dateKey();calendarMonth=currentDate.slice(0,7)+'-01';weekStart=monday(currentDate);getDay();save();$('dataDialog').close();setView('daily');renderWorkspaceNotice();toast('Workspace cleared. The starter plan is ready.');}
function tick(){
 window.MetronFriends?.clockChanged(dateKey());
 window.Metron?.tick();
 if(ThesisCloud.locked)return;
 if(dateKey()!==observedWallDate){
  lastWallDate=observedWallDate;observedWallDate=dateKey();
  if(observedWallDate>lastWallDate){
   saveGoalDay(observedWallDate);
   window.MetronGoals?.newDay(lastWallDate,observedWallDate);
  }
  renderWorkspaceNotice();$('todayButton').disabled=currentDate===dateKey();
 }
 if($('blockDialog').open)updateStartChooser('block');if($('libraryDialog').open)updateStartChooser('sequence');
 const endingEntry=sessionAlarmInfo(state.entryTimer,'entry'),endingBlock=sessionAlarmInfo(state.timer);
 const entryFinished=settleEntry();if(entryFinished){finishSessionSound(endingEntry);save();renderEntry();renderHabits();renderTimer();signalSessionEnd(endingEntry);toast('Entry timer ended. Confirm the action only if you did it.');}
 const finished=settleTimer();if(finished){finishSessionSound(endingBlock);save();renderBlocks();renderStats();if(currentView==='weekly')renderWeekly();signalSessionEnd(endingBlock,finished);toast(finished.type==='break'?'Break complete. Start the next block when you are ready.':`Session complete: ${finished.title}. Take a moment before moving on.`);}
 // Avoid replacing a focused button during a keyboard press; update only dynamic values.
 const b=getSelected(),ms=b?remaining(b):0,isRunning=runningFor(b);$('timerDigits').textContent=b?clock(ms):'00:00';
 const progress=b?b.done?100:Math.min(100,Math.max(0,(1-ms/(b.minutes*60000))*100)):0;$('timerRing').style.setProperty('--progress',`${progress}%`);$('timerRing').setAttribute('aria-valuenow',String(Math.round(progress)));
 if(finished)renderTimer();$('runningPill').hidden=!state.timer;if(state.timer)$('runningText').textContent=clock(Math.max(0,state.timer.deadline-Date.now()));
 if(isRunning)document.title=`${clock(ms)} · ${b.title} — Metron`;updateInlineTimer();renderStats();if(currentView==='weekly')renderWeeklyStats();tickEntryUI();syncSessionAlarm();renderSoundControls();renderSessionNotice();window.MetronBreakControls?.changed();window.MetronFocusReturn?.changed();
 if(breakFlow().active||breakFlow().ready?.kind==='break'&&breakFlow().ready.waiting){renderMinimalPlan();renderMinimalTimerState();window.Metron?.changed();}
}
/* Habit UI and entry timer. Expiring a timer NEVER confirms a behaviour.
   Entry time is stored separately and is not counted again as focus time. */
let entryContext=null,systemDirty=false;
function getHabit(key=currentDate){const d=getDay(key);return d.habit||(d.habit=freshHabit(state.routine.entryMinutes));}
function scheduleDays(key=dateKey(),routine=state.routine){const revisions=routine.schedule.filter(x=>x.from<=key);return (revisions[revisions.length-1]||routine.schedule[0]).days;}
function isPlanned(key){const h=state.days[key]?.habit;if(h?.mode==='rest')return false;if(h?.mode==='work')return true;return key>=state.routine.startedOn&&scheduleDays(key).includes(dateObj(key).getDay());}
function hasCheckIn(key){return !!state.days[key]?.habit?.confirmedAt&&key<=dateKey();}
function habitStatus(key){
 if(key>dateKey())return {class:'future',label:'Future plan',mark:'·'};
 if(hasCheckIn(key))return {class:'checked',label:'Checked in',mark:'✓'};
 if(key<state.routine.startedOn)return {class:'untracked',label:'Before tracking began',mark:'·'};
 if(!isPlanned(key))return {class:'rest',label:'Rest / time off',mark:'—'};
 return key===dateKey()?{class:'pending',label:'Not checked in yet',mark:'○'}:{class:'unlogged',label:'No check-in recorded',mark:'·'};
}
function routineRun(asOf=currentDate){
 let n=0,k=asOf>dateKey()?dateKey():asOf;
 if(k===dateKey()&&!hasCheckIn(k))k=shiftDate(k,-1);
 for(let i=0;i<2000&&k>=state.routine.startedOn;i++,k=shiftDate(k,-1)){if(!isPlanned(k))continue;if(!hasCheckIn(k))break;n++;}return n;
}
function previousPlanned(key){for(let i=1,k=shiftDate(key,-1);i<=2000&&k>=state.routine.startedOn;i++,k=shiftDate(k,-1))if(isPlanned(k))return k;return null;}
function currentEntryAction(){const b=getSelected();return b&&FOCUS_TYPES.has(b.type)&&b.entryAction?.trim()?b.entryAction.trim():state.routine.action;}
function cueText(){const r=state.routine;return `After I ${r.cue}${r.time?' · usually '+r.time:''}${r.location?' · '+r.location:''}`;}
function renderHabits(){
 const h=getHabit(),r=state.routine,done=hasCheckIn(currentDate),future=currentDate>dateKey(),planned=isPlanned(currentDate);
 $('identitySummary').textContent=r.identity;$('editSystem').firstChild.textContent=r.configured?'Edit your system ':'Personalise the defaults ';
 $('cueSummary').textContent=cueText();$('tinyActionSummary').textContent=currentEntryAction();
 $('habitBadge').textContent=done?'SHOWED UP':future?'FUTURE PLAN':!planned?'REST IS PLANNED':`${h.entryMinutes}-MINUTE ENTRY`;
 document.querySelector('.habit-card').classList.toggle('confirmed',done);
 $('prepChecks').innerHTML=r.prep.map((text,i)=>text?`<label class="prep-chip"><input type="checkbox" data-prep="${i}" ${h.prep[i]?'checked':''}>${escapeHtml(text)}</label>`:'').join('');
 $('startTiny').disabled=currentDate!==dateKey();$('logTiny').disabled=future;$('logTiny').hidden=done;$('undoTiny').hidden=!done;
 $('startTinyLabel').textContent=state.entryTimer?.date===currentDate?'Return':done?'Start again':h.remainingMs>0&&h.remainingMs<h.entryMinutes*60000?'Resume':'Start small';
 $('habitNote').textContent=done?`Check-in recorded${h.evidence?': '+h.evidence:'.' } A check-in is not a finished output.`:future?'Plan ahead here. You can record the action on that day.':currentDate!==dateKey()?'You can record a past action using “I already did it”. Timers are for today.':!planned?'No check-in is expected on a rest day. Working anyway is optional.':'Do the action, then record it. A running timer alone is not a check-in.';
 $('dayMode').value=h.mode;$('dayModeHint').textContent=planned?'Included in planned-day counts.':'Rest does not break your planned-day run.';
 $('resetReady').checked=h.resetReady;$('frictionToday').value=h.friction;
 const previous=previousPlanned(currentDate),recover=currentDate===dateKey()&&planned&&!done&&!!previous&&!hasCheckIn(previous);
 $('recoveryBanner').hidden=!recover;if(recover)$('recoveryText').textContent=`No check-in was recorded on ${prettyDate(previous,{weekday:'short',day:'numeric',month:'short'})}. Resume with the tiny action; no extra work is added.`;
 renderRhythm();renderPairing();updatePreparationStep();renderExtraHabitChips();updateSageMetrics();renderSegmentWeek();renderMinimalPlan();
}
function renderRhythm(){
 const isMonth=calendarMode==='month',run=routineRun();
 $('calendarMonthView').setAttribute('aria-pressed',String(isMonth));$('calendarFortnightView').setAttribute('aria-pressed',String(!isMonth));
 $('calendarWeekdays').hidden=!isMonth;document.querySelector('.calendar-arrows').hidden=!isMonth;
 let start,count;
 if(isMonth){const first=dateObj(calendarMonth),offset=(first.getDay()+6)%7,last=new Date(first.getFullYear(),first.getMonth()+1,0);start=shiftDate(calendarMonth,-offset);count=Math.ceil((offset+last.getDate())/7)*7;$('rhythmRange').textContent=prettyDate(calendarMonth,{month:'long',year:'numeric'});}
 else{start=shiftDate(currentDate,-13);count=14;$('rhythmRange').textContent=`${prettyDate(start,{day:'numeric',month:'short'})} – ${prettyDate(currentDate,{day:'numeric',month:'short'})}`;}
 $('rhythmRun').textContent=run?`${run} PLANNED-DAY RUN`:'YOUR RHYTHM';
 $('rhythmGrid').innerHTML=Array.from({length:count},(_,i)=>{
  const key=shiftDate(start,i);if(!validDate(key))return '<span></span>';
  return `<button class="rhythm-cell ${isMonth&&key.slice(0,7)!==calendarMonth.slice(0,7)?'outside-month':''}" data-habit-date="${key}"><span class="day-fill" aria-hidden="true"></span>${isMonth?'':`<span class="rhythm-day">${WEEKDAYS[dateObj(key).getDay()]}</span>`}<span class="day-number">${dateObj(key).getDate()}</span><span class="day-time"></span><span class="cell-mark"></span></button>`;
 }).join('');
 updateCalendarCells();
}
function updateCalendarCells(){
 const nodes=$('rhythmGrid').querySelectorAll('[data-habit-date]');if(!nodes.length)return;
 let count=0,total=0;
 nodes.forEach(el=>{
  const key=el.dataset.habitDate,s=habitStatus(key),d=state.days[key],ms=showingUpTime(d,key),guide=timeGuideMs(d,key),pct=percentOf(ms,guide),outside=calendarMode==='month'&&key.slice(0,7)!==calendarMonth.slice(0,7);
  el.className=`rhythm-cell ${s.class} ${key===dateKey()?'today':''} ${outside?'outside-month':''} ${ms>0?'has-time':''}`;
  el.style.setProperty('--day-fill',pct+'%');el.querySelector('.day-time').textContent=ms>0?calendarMinutes(ms):s.class==='rest'?'rest':key>dateKey()?'·':'0m';
  el.querySelector('.cell-mark').textContent=hasCheckIn(key)?'✓':s.class==='rest'?'—':'';
  const label=`${prettyDate(key,{weekday:'long',day:'numeric',month:'long',year:'numeric'})}: ${duration(ms)} recorded, ${duration(guide)} guide. ${s.label}.`;
  el.title=label;el.setAttribute('aria-label',label);window.MetronWeekPlan?.mark(el,key,d);if(key===currentDate)el.setAttribute('aria-current','date');else el.removeAttribute('aria-current');
  if(!outside){total+=ms;if(hasCheckIn(key))count++;}
 });
 $('rhythmSummary').textContent=`${count} check-in${count===1?'':'s'} · ${duration(total)} recorded in this view. Minutes show recorded effort, not the quality of the work.`;
}

function renderPairing(){
 const b=getSelected(),done=!!b?.done&&FOCUS_TYPES.has(b.type),r=state.routine;
 const text=done?r.reward:r.enjoyment;$('workPairing').hidden=!text||!b||!FOCUS_TYPES.has(b.type);$('workPairing').classList.toggle('reward-visible',done);
 $('workPairing').innerHTML=`<b>${done?'YOUR PLANNED REWARD':'ENJOY WHILE YOU WORK'}</b>${escapeHtml(text)}`;
}
function renderWeeklyHabits(){
 let expected=0,checked=0,extra=0,ready=0;const friction={};
 for(let i=0;i<7;i++){
  const key=shiftDate(weekStart,i),d=state.days[key],has=hasCheckIn(key);if(key>dateKey())continue;
  if(isPlanned(key)&&(key<dateKey()||has)){expected++;if(has)checked++;}else if(has)extra++;
  if(d?.habit?.resetReady)ready++;if(d?.habit?.friction)friction[d.habit.friction]=(friction[d.habit.friction]||0)+1;
 }
 $('weekHabitCount').textContent=`${checked} / ${expected}`;$('weekResetCount').textContent=`${ready} day${ready===1?'':'s'}`;
 $('weekHabitNote').textContent=(expected?'Elapsed planned days. Today counts after check-in.':'No elapsed planned days yet.')+(extra?` Plus ${extra} optional check-in${extra===1?'':'s'}.`:'');
 const top=Object.entries(friction).filter(([key])=>key!=='clear').sort((a,b)=>b[1]-a[1])[0];
 const advice={unclear:'Write the exact first action in the handover, and leave the relevant file ready.',large:'Shrink the entry to one sentence or one concrete inspection. Keep the full deliverable separate.',distraction:'Make the distraction harder to reach before starting: put the phone away or close email.',energy:'Try a shorter focus block or fewer blocks. Keep a genuinely small entry and planned rest.',cue:'Move the cue to a reliable event in your day. The usual time is editable.',other:'Use the handover notes to choose one practical change for the next planned day.'};
 $('weekSuggestion').textContent=top?`Most recorded obstacle: ${FRICTION_LABELS[top[0]].toLowerCase()} (${top[1]} day${top[1]===1?'':'s'}). ${advice[top[0]]}`:friction.clear?'No starting obstacle was reported on the logged days. Keep what fits; there is no automatic increase in block length.':'Record a starting obstacle in your handover. Use the review to change one part of the routine, not to add more tasks.';
 document.querySelectorAll('[data-week-habit]').forEach(el=>{const s=habitStatus(el.dataset.weekHabit);el.textContent=`${s.mark} ${s.label}`;el.className=`table-habit ${s.class}`;});
}
function settleEntry({forcePause=false,target=state}={}){
 const t=target.entryTimer;if(!t)return null;const h=target.days[t.date]?.habit;
 if(!h){target.entryTimer=null;return null;}
 const now=Date.now();if(!forcePause&&now<t.deadline)return null;
 const elapsed=liveElapsed(t,now);h.entryTrackedMs+=elapsed;h.remainingMs=Math.max(0,t.deadline-t.startedAt-elapsed);target.entryTimer=null;
 if(h.remainingMs<=0)queueReadiness('entry',t.date,'entry',Math.min(now,t.deadline),target);
 return h.remainingMs<=0?t.date:null;
}
function pauseEntry(){if(!state.entryTimer)return;settleEntry({forcePause:true});save();}
function openEntry(start=false){
 if(!guardBlockFeedback())return;
 if(start&&!guardBreakFlow())return;
 if(currentDate>dateKey()){toast('Future days are for planning. Record the action when that day arrives.');return;}
 if(start&&currentDate!==dateKey()){toast('Entry timers run on today’s plan only.');return;}
 if(document.body.classList.contains('focus-mode'))toggleFocus();
 if(state.timer)pauseTimer(true);
 if(!guardBlockFeedback())return;
 if(start&&!guardBreakFlow())return;
 if(state.entryTimer&&state.entryTimer.date!==currentDate)pauseEntry();
 entryContext={date:currentDate,action:currentEntryAction()};$('entryEvidence').value=getHabit().evidence;
 if(!$('entryDialog').open)$('entryDialog').showModal();
 if(start&&!state.entryTimer)toggleEntry();else renderEntry();renderTimer();tickEntryUI();
}
function renderEntry(){
 if(!entryContext)return;const h=getHabit(entryContext.date),running=state.entryTimer?.date===entryContext.date,done=hasCheckIn(entryContext.date);
 $('entryAction').textContent=entryContext.action;$('entryCue').textContent=cueText();$('entryModeLabel').textContent=done?'ALREADY CHECKED IN':`${h.entryMinutes}-MINUTE ENTRY`;
 $('entryClock').textContent=clock(running?Math.max(0,state.entryTimer.deadline-Date.now()):h.remainingMs);
 $('entryToggle').textContent=running?'Pause entry timer':h.remainingMs===0?'Restart entry timer':h.remainingMs<h.entryMinutes*60000?'Resume entry timer':'Start entry timer';
 $('entryToggle').disabled=entryContext.date!==dateKey();
 $('entryTimerHint').textContent=h.remainingMs===0&&!running?'The timer ended. Record the action only if you actually did it.':'The timer is optional. You may finish the action before the countdown ends.';
 $('entrySuccess').hidden=!done;$('entryContinue').textContent=done?'Continue to focus':'I did it — continue to focus';$('entryStop').textContent=done?'Done for now':'I did it — stop here';
 $('entryContinue').disabled=entryContext.date!==dateKey();
}
function toggleEntry(){
 if(!entryContext||entryContext.date!==dateKey())return;
 const h=getHabit(entryContext.date);
 if(state.entryTimer){pauseEntry();}else{if(!guardBlockFeedback()||!guardBreakFlow())return;if(state.timer)pauseTimer(true);if(!guardBlockFeedback()||!guardBreakFlow())return;if(h.remainingMs<=0)h.remainingMs=h.entryMinutes*60000;const now=Date.now();state.entryTimer={date:entryContext.date,startedAt:now,deadline:now+h.remainingMs};armSessionAudio();save();}
 renderEntry();renderTimer();renderHabits();tickEntryUI();
}
function closeEntry(){pauseEntry();if($('entryDialog').open)$('entryDialog').close();entryContext=null;renderTimer();renderHabits();tickEntryUI();}
function finishEntry(continueFocus=false){
 if(!entryContext||entryContext.date>dateKey())return;
 if(!guardBlockFeedback())return;
 const owner=state,key=entryContext.date,h=getHabit(key);pauseEntry();
 if(owner!==state||entryContext?.date!==key){toast('The workspace changed. Review the tiny action before continuing.');return;}
 if(!guardBlockFeedback())return;
 const flow=breakFlow(),ownReady=!flow.active&&flow.ready?.kind==='entry'&&flow.ready.date===key;
 const update=h.confirmedAt?null:{date:key,confirmedAt:Date.now(),action:entryContext.action,evidence:$('entryEvidence').value.trim().slice(0,300)};
 let nextFlow=flow,resume=null;
 if(ownReady){nextFlow={...flow,ready:continueFocus?null:{...flow.ready,waiting:true}};if(continueFocus)resume=readinessResume(flow.ready);}
 else if(continueFocus&&!flow.active&&!flow.ready&&key===dateKey()){
  const d=state.days[key],b=d.blocks.find(x=>x.id===d.selectedId),candidate=b&&!b.done&&FOCUS_TYPES.has(b.type)?b:d.blocks.find(x=>!x.done&&FOCUS_TYPES.has(x.type));
  if(candidate)resume={kind:'block',date:key,blockId:candidate.id};
 }
 const result=commitBreakTransition(nextFlow,resume,'Action recorded. One check-in, separate from your work output.',update);
 if(!result.ok){toast(result.message);return;}
 closeEntry();toast(result.message);
 if(continueFocus&&!result.started)guardBreakFlow();
}
async function undoHabit(){
 const ok=await confirmAction('Undo this check-in?','Only the habit check-in is removed. Your blocks, focus time, and deliverable are kept.','Undo check-in');if(!ok)return;
 const h=getHabit();h.confirmedAt=null;h.action='';h.evidence='';save();renderHabits();toast('Habit check-in removed. Thesis work is unchanged.');
}
function tickEntryUI(){
 const t=state.entryTimer;document.body.classList.toggle('entry-active',!!t);
 if(t){const text=clock(Math.max(0,t.deadline-Date.now()));$('runningPill').hidden=false;$('runningText').textContent=text;document.title=`${text} · Tiny action — Metron`;if($('entryDialog').open&&entryContext?.date===t.date)$('entryClock').textContent=text;}
}
function renderSystem(){
 if(systemDirty)return;
 const r=state.routine;systemDirty=false;
 for(const [id,key]of [['habitIdentity','identity'],['habitCue','cue'],['habitTime','time'],['habitLocation','location'],['habitAction','action'],['habitMinutes','entryMinutes'],['habitEnjoyment','enjoyment'],['habitReward','reward']])$(id).value=r[key];
 $('habitPrep1').value=r.prep[0];$('habitPrep2').value=r.prep[1];
 syncAllHabitChoices();setGoalControls('habitTimeGoal',r.timeGoalMinutes);$('starterFeedback').hidden=true;document.querySelectorAll('[data-routine-pack]').forEach(el=>el.classList.remove('active'));
 $('weekdayPicker').innerHTML=[1,2,3,4,5,6,0].map(day=>`<label><input type="checkbox" value="${day}" ${scheduleDays().includes(day)?'checked':''} aria-label="${['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][day]}"><span>${WEEKDAYS[day]}</span></label>`).join('');
 $('systemError').hidden=true;$('systemSaveHint').textContent=r.configured?'Changes take effect after you save. Existing focus blocks keep their lengths.':'Defaults are ready to use. Change only what will help.';
}
function saveSystem(event){
 event.preventDefault();const identity=$('habitIdentity').value.trim(),cue=$('habitCue').value.trim(),action=$('habitAction').value.trim();
 const days=[...$('weekdayPicker').querySelectorAll('input:checked')].map(el=>Number(el.value)).sort();
 if(!identity||!cue||!action){$('systemError').textContent='Set an identity, an existing cue, and a small entry action.';$('systemError').hidden=false;return;}
 const goal=readGoalControls('habitTimeGoal');if(goal===false){$('systemError').textContent='Use a whole-number time guide between 1 and 1,440 minutes.';$('systemError').hidden=false;return;}
 pauseEntry();const r=state.routine;r.configured=true;r.timeGoalMinutes=goal;
 for(const [id,key]of [['habitIdentity','identity'],['habitCue','cue'],['habitTime','time'],['habitLocation','location'],['habitAction','action'],['habitEnjoyment','enjoyment'],['habitReward','reward']])r[key]=$(id).value.trim();
 r.entryMinutes=Number($('habitMinutes').value)===1?1:2;r.prep=[$('habitPrep1').value.trim(),$('habitPrep2').value.trim()];
 if(JSON.stringify(scheduleDays())!==JSON.stringify(days)){r.schedule=r.schedule.filter(x=>x.from!==dateKey());r.schedule.push({from:dateKey(),days});r.schedule.sort((a,b)=>a.from.localeCompare(b.from));}
 const h=historyFullFor(dateKey())?null:getHabit(dateKey());if(h&&!h.entryTrackedMs&&!h.confirmedAt){h.entryMinutes=r.entryMinutes;h.remainingMs=r.entryMinutes*60000;}
 systemDirty=false;save();$('systemError').hidden=true;setDate(dateKey());setView('daily');window.scrollTo({top:0,behavior:'smooth'});toast('System saved. Your full focus blocks are unchanged.');
}
function bindHabits(){
 $('systemTab').addEventListener('click',()=>setView('system'));
 for(const id of ['editSystem','adjustSystem'])$(id).addEventListener('click',()=>{setView('system');window.scrollTo({top:0,behavior:'smooth'});});
 $('cancelSystem').addEventListener('click',()=>{systemDirty=false;setDate(dateKey());setView('daily');});
 $('systemForm').addEventListener('submit',saveSystem);$('systemForm').addEventListener('input',()=>{systemDirty=true;$('systemSaveHint').textContent='Unsaved changes — use “Save my system” to apply them.';});
 $('startTiny').addEventListener('click',()=>openEntry(true));$('recoveryStart').addEventListener('click',()=>openEntry(true));$('logTiny').addEventListener('click',()=>openEntry(false));$('undoTiny').addEventListener('click',undoHabit);
 $('entryToggle').addEventListener('click',toggleEntry);$('entryContinue').addEventListener('click',()=>finishEntry(true));$('entryStop').addEventListener('click',()=>finishEntry(false));$('closeEntry').addEventListener('click',closeEntry);
 $('entryDialog').addEventListener('cancel',e=>{e.preventDefault();closeEntry();});
 $('prepChecks').addEventListener('change',e=>{if(e.target.matches('[data-prep]')){getHabit().prep[Number(e.target.dataset.prep)]=e.target.checked;save();}});
 $('dayMode').addEventListener('change',e=>{getHabit().mode=e.target.value;save();renderHabits();});
 $('resetReady').addEventListener('change',e=>{getHabit().resetReady=e.target.checked;save();});$('frictionToday').addEventListener('change',e=>{getHabit().friction=e.target.value;save();});
 $('rhythmGrid').addEventListener('click',e=>{const el=e.target.closest('[data-habit-date]');if(el)setDate(el.dataset.habitDate);});
 for(const id of ['methodButton','footerMethod'])$(id).addEventListener('click',()=>$('methodDialog').showModal());$('closeMethod').addEventListener('click',()=>$('methodDialog').close());

}

/* Version 3 additions: choices, sequence builder, separate time guide, and calendar fill.
   Minutes never imply a check-in, a completed block, or a deliverable. */
function normalizeTimeGoal(value){return Number.isInteger(value)&&value>=1&&value<=1440?value:null;}
function normalizeManualSessions(raw,key){
 if(!Array.isArray(raw)||key>dateKey())return [];
 return raw.slice(0,1000).filter(x=>x&&typeof x.ms==='number'&&Number.isFinite(x.ms)&&x.ms>0).map(x=>({id:uid(),ms:finiteNumber(x.ms,1,720*60000,0),label:cleanText(x.label,180).trim()||'Untimed focused work',createdAt:finiteNumber(x.createdAt,0,Date.now(),Date.now())}));
}
function manualFocusTime(d){return (d?.manualSessions||[]).reduce((sum,x)=>sum+x.ms,0);}
function tinyTime(d,key){return (d?.habit?.entryTrackedMs||0)+(state.entryTimer?.date===key?liveElapsed(state.entryTimer):0);}
function showingUpTime(d,key){return d?focusTime(d,key)+tinyTime(d,key):0;}
function timeGuideMs(d,key){
 const custom=d?d.timeGoalMinutes:state.routine.timeGoalMinutes;
 if(normalizeTimeGoal(custom)!==null)return custom*60000;
 const blocks=d?.blocks||state.template;
 const planned=blocks.reduce((sum,b)=>sum+(FOCUS_TYPES.has(b.type)?b.minutes:0),0);
 return Math.max(60000,planned*60000+replannedFocusTime(d)||(d?.habit?.entryMinutes||state.routine.entryMinutes)*60000);
}
function percentOf(ms,guide){return Math.max(0,Math.min(100,ms/Math.max(1,guide)*100));}
function calendarMinutes(ms){if(ms<=0)return '0m';if(ms<60000)return '<1m';const m=Math.floor(ms/60000);return m>=1000?duration(ms).replace(' ',''):m+'m';}
let calendarMode='month',calendarMonth=currentDate.slice(0,7)+'-01';
function renderTimeProgress(){
 const d=getDay(),total=showingUpTime(d,currentDate),guide=timeGuideMs(d,currentDate),pct=percentOf(total,guide),tiny=tinyTime(d,currentDate),manual=manualFocusTime(d);
 $('showingUpAmount').textContent=duration(total);
 $('timeGuideLabel').textContent=`of ${duration(guide)} ${d.timeGoalMinutes===null?'plan-linked':'daily'} guide`;
 $('timeBreakdown').textContent=`${duration(tiny)} tiny starts · ${duration(focusTime(d,currentDate))} focused work${manual?' ('+duration(manual)+' manual)':''}`;
 $('timePercent').textContent=total>0&&pct<1?'<1%':Math.floor(total/guide*100)+'%';
 $('dailyTimeFill').style.width=pct+'%';
 $('dailyTimeMeter').setAttribute('aria-valuenow',String(Math.round(pct*10)/10));
 $('dailyTimeMeter').setAttribute('aria-valuetext',`${duration(total)} recorded against a ${duration(guide)} guide`);
 $('timeProgressNote').textContent=currentDate>dateKey()?'A future plan. Time can be recorded on that day.':!isPlanned(currentDate)?'Rest day: the guide is optional. No catch-up work is expected.':total>=guide?'Guide reached. Extra time stays recorded; more is not automatically better.':'Time is feedback, not a test. Your tiny action still counts on its own.';
 $('openTimeLog').disabled=currentDate>dateKey();updateMinimalTime();
}
function renderPhoneReminder(){
 const b=getSelected();$('phoneFocus').hidden=!b;
 $('phoneFocusTitle').textContent=b?.type==='break'?'Keep this break phone-free.':'Do not check your phone!';
 $('phoneFocusNote').textContent=b?.type==='break'?'Stand up, stretch, get water. Let the task rest.':b?.done?'Save your result. Take the break you planned.':'Out of reach. Notifications off. Stay with this task.';
}
function paintWeeklyTime(){
 document.querySelectorAll('[data-week-time]').forEach(el=>{
  const key=el.dataset.weekTime,d=state.days[key],ms=showingUpTime(d,key),guide=timeGuideMs(d,key);
  if(!el.querySelector('.week-time-number'))el.innerHTML='<span class="week-time-number"></span><span class="week-time-guide"></span><div class="week-time-meter" role="progressbar" aria-label="Time toward this day’s guide" aria-valuemin="0" aria-valuemax="100"><span></span></div>';
  el.querySelector('.week-time-number').textContent=d?duration(ms):'—';el.querySelector('.week-time-guide').textContent='of '+duration(guide);
  const meter=el.querySelector('.week-time-meter');meter.firstElementChild.style.width=percentOf(ms,guide)+'%';meter.setAttribute('aria-valuenow',String(Math.round(percentOf(ms,guide)*10)/10));meter.setAttribute('aria-valuetext',`${duration(ms)} recorded of ${duration(guide)} guide`);
 });
}
const HABIT_CHOICES={
 habitIdentity:{required:true,options:[
  ['Return and finish useful work','I am someone who makes time for what matters.'],
  ['Write before I feel ready','I am a researcher who writes before the wording feels perfect.'],
  ['Test one clear hypothesis at a time','I am a researcher who tests one clear hypothesis at a time.'],
  ['Keep a small, repeatable promise','I am someone who keeps a small, repeatable promise to the project.']]},
 habitCue:{required:true,options:[
  ['After I put my coffee on the desk','put my morning coffee on the desk'],
  ['After I sit down at my work desk','sit down at my work desk'],
  ['After I finish breakfast','finish breakfast'],
  ['After I return from lunch','return from lunch']]},
 habitLocation:{options:[['At my desk','at my desk'],['At the university library','at the university library'],['At my campus workspace','at my campus workspace'],['In a quiet room at home','in a quiet room at home'],['No location prompt','']]},
 habitEnjoyment:{options:[['Instrumental playlist','my favourite instrumental playlist'],['Coffee or tea, with the phone away','a coffee or tea with my phone out of reach'],['Quiet and noise-cancelling headphones','quiet with my noise-cancelling headphones'],['Daylight and a comfortable workspace','daylight and a comfortable workspace'],['No extra pairing','']]},
 habitReward:{options:[['A fresh drink outside','Step outside with a fresh drink.'],['A short walk, without the phone','Take a short walk without my phone.'],['Stretch and enjoy a snack','Stretch and enjoy a snack.'],['A quiet screen-free break','Take a quiet, screen-free break.'],['No reward reminder','']]},
 habitAction:{required:true,options:[['Write one rough sentence','Open my work and take one small step.'],['Read the last paragraph','Open the project and read the last paragraph.'],['Write the next model test','Open the model and write down the next test.'],['Read the handover and open one file','Read yesterday’s next action and open the relevant file.']]},
 habitPrep1:{options:[['Work file open','Work file open'],['Relevant model and last run ready','Relevant model and last run ready'],['Next action visible on the desk','Next action visible on the desk'],['One paper open, everything else closed','One paper open, everything else closed'],['No preparation checklist item','']]},
 habitPrep2:{options:[['Phone away; email closed','Phone away; email closed'],['Phone in another room','Phone in another room'],['Phone in a bag; Do Not Disturb on','Phone in a bag; Do Not Disturb on'],['Email, chat and unrelated tabs closed','Email, chat and unrelated tabs closed'],['No extra checklist item','']]}
};
const customChoiceDrafts={};
function buildHabitChoices(){
 for(const [id,config]of Object.entries(HABIT_CHOICES)){
  $(id+'Choice').innerHTML=config.options.map(([label],i)=>`<option value="${i}">${escapeHtml(label)}</option>`).join('')+'<option value="other">Other / write your own…</option>';
  $(id+'Choice').addEventListener('change',()=>{
   const select=$(id+'Choice'),input=$(id),custom=select.value==='other';
   if(custom){input.value=customChoiceDrafts[id]??input.value;$(id+'Custom').hidden=false;input.required=!!config.required;input.focus();}
   else{if(!$(id+'Custom').hidden)customChoiceDrafts[id]=input.value;input.value=config.options[Number(select.value)][1];$(id+'Custom').hidden=true;input.required=false;}
   markSystemDirty();
  });
 }
}
function syncHabitChoice(id){
 const config=HABIT_CHOICES[id],value=$(id).value,index=config.options.findIndex(x=>x[1]===value),isOther=index<0;
 $(id+'Choice').value=isOther?'other':String(index);$(id+'Custom').hidden=!isOther;$(id).required=isOther&&!!config.required;
 if(isOther)customChoiceDrafts[id]=value;
}
function syncAllHabitChoices(){for(const id of Object.keys(HABIT_CHOICES))syncHabitChoice(id);}
function markSystemDirty(){systemDirty=true;$('systemSaveHint').textContent='Unsaved changes — use “Save my system” to apply them.';}
const ROUTINE_PACKS={
 writing:{name:'Writing day',habitIdentity:'I am a researcher who writes before the wording feels perfect.',habitCue:'put my morning coffee on the desk',habitLocation:'at my desk',habitAction:'Open my work and take one small step.',habitPrep1:'Work file open',habitPrep2:'Phone in another room',habitEnjoyment:'my favourite instrumental playlist',habitReward:'Step outside with a fresh drink.'},
 analysis:{name:'Analysis day',habitIdentity:'I am a researcher who tests one clear hypothesis at a time.',habitCue:'sit down at my work desk',habitLocation:'at my desk',habitAction:'Open the model and write down the next test.',habitPrep1:'Relevant model and last run ready',habitPrep2:'Phone in a bag; Do Not Disturb on',habitEnjoyment:'quiet with my noise-cancelling headphones',habitReward:'Take a short walk without my phone.'},
 gentle:{name:'A gentler start',habitIdentity:'I am someone who keeps a small, repeatable promise to the project.',habitCue:'sit down at my work desk',habitLocation:'at my desk',habitAction:'Read yesterday’s next action and open the relevant file.',habitPrep1:'Next action visible on the desk',habitPrep2:'Phone away; email closed',habitEnjoyment:'a coffee or tea with my phone out of reach',habitReward:'Take a quiet, screen-free break.'}
};
function applyRoutinePack(key){
 const pack=ROUTINE_PACKS[key];if(!pack)return;
 for(const id of Object.keys(HABIT_CHOICES))$(id).value=pack[id];
 syncAllHabitChoices();$('habitMinutes').value=key==='gentle'?'1':'2';markSystemDirty();
 document.querySelectorAll('[data-routine-pack]').forEach(el=>el.classList.toggle('active',el.dataset.routinePack===key));
 $('starterFeedback').hidden=false;$('starterFeedback').textContent=`${pack.name} selected. Your schedule, time guide and focus blocks are unchanged. Save to apply the routine.`;
}
function goalControlIds(prefix){return prefix==='habitTimeGoal'?['habitTimeGoal','habitTimeGoalCustom','habitTimeGoalMinutes']:['dayTimeGuide','dayTimeGuideCustom','dayTimeGuideMinutes'];}
function setGoalControls(prefix,goal){
 const [selectId,customId,numberId]=goalControlIds(prefix),select=$(selectId);
 if(goal===null||goal===undefined)select.value='plan';else if([...select.options].some(x=>x.value===String(goal)))select.value=String(goal);else select.value='custom';
 $(numberId).value=goal||120;$(customId).hidden=select.value!=='custom';$(numberId).required=select.value==='custom';$(numberId).disabled=select.value!=='custom';
}
function goalChoiceChanged(prefix){const [selectId,customId,numberId]=goalControlIds(prefix);$(customId).hidden=$(selectId).value!=='custom';$(numberId).required=$(selectId).value==='custom';$(numberId).disabled=$(selectId).value!=='custom';if(!$(customId).hidden)$(numberId).focus();}
function readGoalControls(prefix){const [selectId,,numberId]=goalControlIds(prefix),value=$(selectId).value;if(value==='plan')return null;const n=Number(value==='custom'?$(numberId).value:value);return normalizeTimeGoal(n)===null?false:n;}
function openTimeGuide(){
 setGoalControls('dayTimeGuide',getDay().timeGoalMinutes);$('guideAsDefault').checked=false;$('timeGuideError').hidden=true;
 $('timeGuideDate').textContent=prettyDate(currentDate,{weekday:'long',day:'numeric',month:'long',year:'numeric'});$('timeGuideDialog').showModal();
}
function saveTimeGuide(event){
 event.preventDefault();const guide=readGoalControls('dayTimeGuide');if(guide===false){$('timeGuideError').textContent='Enter a whole number from 1 to 1,440 minutes.';$('timeGuideError').hidden=false;return;}
 getDay().timeGoalMinutes=guide;if($('guideAsDefault').checked)state.routine.timeGoalMinutes=guide;
 save();$('timeGuideDialog').close();renderTimeProgress();renderRhythm();toast('Time guide saved. Check-ins and other days are unchanged.');
}
function openTimeLog(){
 if(currentDate>dateKey()){toast('Time can only be logged for today or a past day.');return;}
 $('timeLogDate').textContent=prettyDate(currentDate,{weekday:'long',day:'numeric',month:'long',year:'numeric'});$('manualMinutes').value=25;$('manualLabel').value='';$('manualTimeError').hidden=true;renderManualLog();$('timeLogDialog').showModal();
}
function renderManualLog(){
 const logs=getDay().manualSessions||[];
 $('manualLogList').innerHTML=logs.length?logs.map(x=>`<div class="manual-log-row"><span>${escapeHtml(x.label)}</span><strong>${duration(x.ms)}</strong><button type="button" class="icon-btn" data-remove-time="${escapeHtml(x.id)}" aria-label="Remove time entry: ${escapeHtml(x.label)}">${icon('trash')}</button></div>`).join(''):'<p>No manual entries. Timers are recorded separately and automatically.</p>';
 const work=manualWorkEntries(getDay());
 if(work.length)$('manualLogList').insertAdjacentHTML('beforeend',`<details class="replan-history"><summary>Work after the bell · ${duration(addedWorkMs(getDay()))}</summary><p class="form-note">Time you confirmed as work after a focus timer ended. Kept separately from timed work and breaks.</p>${work.slice(-30).reverse().map(record=>`<div class="manual-log-row"><span>${escapeHtml(record.title||'Extra focused work')}<small style="display:block">${escapeHtml(plainTimelineTime(record.start))}–${escapeHtml(plainTimelineTime(record.end))} · confirmed work${record.sourceDate!==currentDate?' · from '+escapeHtml(prettyDate(record.sourceDate,{day:'numeric',month:'short'}))+' block':''}</small></span><strong>${duration(record.durationMs)}</strong></div>`).join('')}${work.length>30?'<p class="form-note">Showing the latest 30. Your workspace backup includes all recorded work.</p>':''}</details>`);
 const earlier=getDay().replannedBlocks||[];
 if(earlier.length)$('manualLogList').insertAdjacentHTML('beforeend',`<details class="replan-history"><summary>Earlier work · ${duration(replannedFocusTime(getDay()))} kept</summary><p class="form-note">These blocks were set aside when you changed your plan. Only actual timer time counts; they were not marked complete.</p>${earlier.slice(-30).reverse().map(b=>`<div class="manual-log-row"><span>${escapeHtml(b.title)}<small style="display:block">${FOCUS_TYPES.has(b.type)?'Focused work':'Break'} · interrupted</small></span><strong>${duration(b.trackedMs)}</strong></div>`).join('')}${earlier.length>30?'<p class="form-note">Showing the latest 30. Your workspace backup includes all earlier blocks.</p>':''}</details>`);
}
function saveManualTime(event){
 event.preventDefault();const mins=Number($('manualMinutes').value);
 if(currentDate>dateKey()||!Number.isInteger(mins)||mins<1||mins>720){$('manualTimeError').textContent='Use 1–720 whole minutes, for today or a past date.';$('manualTimeError').hidden=false;return;}
 const d=getDay();d.manualSessions=d.manualSessions||[];if(d.manualSessions.length>=1000){toast('This day has too many manual entries.');return;}
 d.manualSessions.push({id:uid(),ms:mins*60000,label:$('manualLabel').value.trim().slice(0,180)||'Untimed focused work',createdAt:Date.now()});save();renderStats();renderRhythm();$('timeLogDialog').close();toast('Untimed work recorded. No check-in or output was marked complete.');
}
const SINGLE_BLOCKS=[
 {label:'Writing · 25m',title:'Draft one useful paragraph',type:'writing',minutes:25,output:'Put a rough paragraph into the named project section.',entryAction:'Open my work and take one small step.'},
 {label:'Figure · 45m',title:'Finish a figure and caption',type:'writing',minutes:45,output:'Save one project figure and draft its caption.',entryAction:'Open the figure and write its main message.'},
 {label:'Model test · 45m',title:'Run one bounded model test',type:'analysis',minutes:45,output:'Test one hypothesis and record the result.',entryAction:'Open the model and write down the next test.'},
 {label:'Reading · 15m',title:'Read for one specific question',type:'reading',minutes:15,output:'Answer one question and record its source.',entryAction:'Open the paper and write the question to answer.'},
 {label:'Handover · 10m',title:'Write tomorrow’s handover',type:'planning',minutes:10,output:'Record the result, blocker and exact next action.',entryAction:'Write the next action in one sentence.'},
 {label:'Admin · 15m',title:'Batch email and admin',type:'admin',minutes:15,output:'Handle necessary messages without starting new research tasks.',entryAction:''},
 {label:'Break · 5m',title:'Take a screen-free break',type:'break',minutes:5,output:'Stand up, stretch and get water. Keep the phone away.',entryAction:''}
];
const SEQUENCE_PRESETS={pomodoro:{name:'Pomodoro-inspired',work:25,short:5,long:15,rounds:4,every:4,final:true},long:{name:'Longer focus',work:50,short:10,long:20,rounds:2,every:4,final:true},gentle:{name:'Gentle start',work:15,short:5,long:10,rounds:2,every:4,final:true},deep:{name:'Deep work',work:90,short:15,long:20,rounds:2,every:4,final:false}};
let sequencePreset='pomodoro';
function openLibrary(){
 sequenceDate=currentDate;editId=null;freezeWorkedSchedule(getDay());$('libraryError').hidden=true;$('cycleTask').value='';$('cycleAsDefault').checked=false;
 const mode=getDay().blocks.some(b=>hasWorked(b))?'append':'replace';document.querySelector(`[name="sequenceApply"][value="${mode}"]`).checked=true;
 chooseSequencePreset(sequencePreset);setupStartChooser('sequence');$('libraryDialog').showModal();
}
function chooseSequencePreset(key){
 const p=SEQUENCE_PRESETS[key];if(!p)return;sequencePreset=key;
 for(const [id,prop]of [['cycleWork','work'],['cycleShort','short'],['cycleLong','long'],['cycleRounds','rounds'],['cycleEvery','every']])$(id).value=p[prop];$('cycleFinalBreak').checked=p.final;
 document.querySelectorAll('[data-sequence]').forEach(el=>{el.classList.toggle('active',el.dataset.sequence===key);el.setAttribute('aria-pressed',String(el.dataset.sequence===key));});$('sequenceModeLabel').textContent=p.name+' preset';renderSequencePreview();
}
function sequenceSpec(){
 const work=Number($('cycleWork').value),short=Number($('cycleShort').value),long=Number($('cycleLong').value),rounds=Number($('cycleRounds').value),every=Number($('cycleEvery').value),type=$('cycleType').value;
 if(![[work,1,360],[short,1,120],[long,1,120],[rounds,1,12],[every,1,12]].every(([n,min,max])=>Number.isInteger(n)&&n>=min&&n<=max)||!FOCUS_TYPES.has(type))return null;
 const output=$('cycleTask').value.trim().slice(0,500)||'Move one small part of today’s deliverable forward.',arr=[];
 const entries={writing:'Open my work and take one small step.',analysis:'Open the model and write down the next test.',reading:'Open one relevant source and write the question to answer.',planning:'Write the first action for this block.'};
 for(let i=1;i<=rounds;i++){
  arr.push({title:`${TYPE_LABELS[type].split(' / ')[0]} focus · ${i} of ${rounds}`,type,minutes:work,output,entryAction:entries[type]});
  if(i<rounds||$('cycleFinalBreak').checked){const isLong=i%every===0;arr.push({title:`${isLong?'Long':'Short'} break · after round ${i}`,type:'break',minutes:isLong?long:short,output:isLong?'Step away from the desk. Walk, stretch or eat. Keep it phone-free.':'Stand up, stretch and get water. Do not check your phone.',entryAction:''});}
 }
 return arr;
}
function renderSequencePreview(custom=false){
 if(custom){$('sequenceModeLabel').textContent='Custom sequence';document.querySelectorAll('[data-sequence]').forEach(el=>{el.classList.remove('active');el.setAttribute('aria-pressed','false');});}
 const seq=sequenceSpec();$('libraryError').hidden=true;
 if(!seq){$('sequenceTotal').textContent='Set valid whole-minute durations.';$('sequenceTimeline').innerHTML='';return;}
 const f=seq.filter(b=>FOCUS_TYPES.has(b.type)).reduce((s,b)=>s+b.minutes,0),rest=seq.filter(b=>b.type==='break').reduce((s,b)=>s+b.minutes,0);
 $('sequenceTotal').textContent=`${duration(f*60000)} focus · ${duration(rest*60000)} breaks`;
 $('sequenceTimeline').innerHTML=seq.map(b=>`<div class="sequence-unit ${b.type==='break'?'break-unit':''}" title="${escapeHtml(b.title)}: ${b.minutes} minutes"><strong>${b.minutes}m</strong><small>${b.type==='break'?'break':'focus'}</small></div>`).join('');
}
async function applySequence(event){
 event.preventDefault();if(sequenceSubmitting)return;
 if(!guardProgramBreak())return;
 const fail=message=>{$('libraryError').textContent=message;$('libraryError').hidden=false;};
 if(sequenceDate!==currentDate){fail('The selected day changed. Reopen the block library.');return;}
 const seq=sequenceSpec();if(!seq){fail('Check the durations and rounds. Use whole numbers within the displayed limits.');return;}
 const workspace=state,date=currentDate,d=getDay(),mode=document.querySelector('[name="sequenceApply"]:checked').value;
 freezeWorkedSchedule(d);let preserved=mode==='append'?d.blocks:d.blocks.filter(b=>hasWorked(b)||b.activityId);
 if(preserved.length+seq.length>MetronCore.MAX_BLOCKS){fail(`This would make ${preserved.length+seq.length} blocks. Use fewer rounds or remove an untouched block (maximum 160).`);return;}
 let choice=ensureStartChoice('sequence',seq.reduce((s,b)=>s+b.minutes,0),preserved);if(choice.error){fail(choice.error);return;}
 sequenceSubmitting=true;const submit=$('libraryForm').querySelector('button[type="submit"]');submit.disabled=true;
 try{
  if(mode==='replace'&&d.blocks.length>preserved.length){
   const ok=await confirmAction('Replace the untouched blocks?',`${d.blocks.length-preserved.length} unstarted block(s) will be replaced. ${preserved.length} completed or started block(s), their schedule and recorded time will be kept.`,'Replace untouched');
   if(!ok)return;
  }
  if(state!==workspace||date!==currentDate||!$('libraryDialog').open||!guardProgramBreak())return;
  // Re-read Start now at confirmation, not at the time the dialog opened.
  choice=ensureStartChoice('sequence',seq.reduce((s,b)=>s+b.minutes,0),preserved);if(choice.error){fail(choice.error);return;}
  if(state.timer)pauseTimer(true);pauseEntry();if(!guardProgramBreak())return;freezeWorkedSchedule(d);preserved=mode==='append'?d.blocks:d.blocks.filter(b=>hasWorked(b)||b.activityId);
  const added=seq.map(freshBlock);added[0].startMinute=choice.anchor;d.blocks=[...preserved,...added];d.selectedId=added[0].id;expandedBlockId=null;
  if($('cycleAsDefault').checked)state.template=seq;
  save();$('libraryDialog').close();renderDaily();toast('Sequence added at the chosen start. Earlier work is kept; each timer starts only when you choose.');
 }finally{sequenceSubmitting=false;submit.disabled=false;}
}
function applySinglePreset(index){const b=SINGLE_BLOCKS[index];if(!b)return;$('blockTitle').value=b.title;$('blockMinutes').value=b.minutes;$('blockType').value=b.type;$('blockOutput').value=b.output;$('blockEntry').value=b.entryAction;}
function moveCalendarMonth(offset){
 const d=dateObj(calendarMonth);d.setMonth(d.getMonth()+offset);const key=dateKey(d);if(!validDate(key))return;calendarMonth=key;renderRhythm();
}
function bindUpgrades(){
 buildHabitChoices();
 document.querySelectorAll('[data-routine-pack]').forEach(el=>el.addEventListener('click',()=>applyRoutinePack(el.dataset.routinePack)));
 $('habitTimeGoal').addEventListener('change',()=>{goalChoiceChanged('habitTimeGoal');markSystemDirty();});
 $('editTimeGuide').addEventListener('click',openTimeGuide);$('dayTimeGuide').addEventListener('change',()=>goalChoiceChanged('dayTimeGuide'));$('timeGuideForm').addEventListener('submit',saveTimeGuide);
 for(const id of ['closeTimeGuide','cancelTimeGuide'])$(id).addEventListener('click',()=>$('timeGuideDialog').close());
 $('openTimeLog').addEventListener('click',openTimeLog);$('closeTimeLog').addEventListener('click',()=>$('timeLogDialog').close());$('timeLogForm').addEventListener('submit',saveManualTime);
 $('manualLogList').addEventListener('click',async e=>{const btn=e.target.closest('[data-remove-time]');if(!btn)return;const d=getDay(),log=d.manualSessions?.find(x=>x.id===btn.dataset.removeTime);if(!log)return;const ok=await confirmAction('Remove this time entry?',`${duration(log.ms)} for “${log.label}” will be removed. Timers, check-ins and outputs will not change.`,'Remove entry');if(ok){d.manualSessions=d.manualSessions.filter(x=>x.id!==log.id);save();renderManualLog();renderStats();renderRhythm();}});
 $('calendarMonthView').addEventListener('click',()=>{calendarMode='month';calendarMonth=currentDate.slice(0,7)+'-01';renderRhythm();});
 $('calendarFortnightView').addEventListener('click',()=>{calendarMode='fortnight';renderRhythm();});$('calendarPrev').addEventListener('click',()=>moveCalendarMonth(-1));$('calendarNext').addEventListener('click',()=>moveCalendarMonth(1));$('calendarNow').addEventListener('click',()=>{calendarMonth=dateKey().slice(0,7)+'-01';renderRhythm();});
 $('openBlockLibrary').addEventListener('click',openLibrary);for(const id of ['closeLibrary','cancelLibrary'])$(id).addEventListener('click',()=>$('libraryDialog').close());
 $('sequencePresets').addEventListener('click',e=>{const b=e.target.closest('[data-sequence]');if(b)chooseSequencePreset(b.dataset.sequence);});
 for(const id of ['cycleWork','cycleShort','cycleLong','cycleRounds','cycleEvery','cycleType','cycleFinalBreak'])$(id).addEventListener('input',()=>renderSequencePreview(true));
 $('libraryForm').addEventListener('submit',applySequence);
 $('blockQuickChoices').innerHTML=SINGLE_BLOCKS.map((b,i)=>`<button type="button" class="quick-chip" data-single-preset="${i}">${escapeHtml(b.label)}</button>`).join('');
 $('blockQuickChoices').addEventListener('click',e=>{const b=e.target.closest('[data-single-preset]');if(b)applySinglePreset(Number(b.dataset.singlePreset));});
 $('durationChips').addEventListener('click',e=>{const b=e.target.closest('[data-minutes]');if(b)$('blockMinutes').value=b.dataset.minutes;});
 for(const id of ['libraryDialog','timeGuideDialog','timeLogDialog'])$(id).addEventListener('click',e=>{if(e.target===$(id)){const r=$(id).getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$(id).close();}});
}


/* Timeline presentation is deliberately separate from tracked time.
   Changing the planned start, a duration, or block order does not add recorded minutes.
   timelineStart is an optional, backward-compatible v3 day property. */
function validTime(value){return typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);}
function timeToMinutes(value){if(!validTime(value))return 540;const [h,m]=value.split(':').map(Number);return h*60+m;}
function plainTimelineTime(total){const m=Math.max(0,Math.round(total)),days=Math.floor(m/1440),dayMinute=m%1440;return `${String(Math.floor(dayMinute/60)).padStart(2,'0')}:${String(dayMinute%60).padStart(2,'0')}${days?' +'+days+'d':''}`;}
function timelineTime(total){const text=plainTimelineTime(total);return text.includes(' +')?escapeHtml(text.split(' +')[0])+`<span class="next-day"> +${text.split(' +')[1]}</span>`:text;}
function updatePreparationStep(){
 if(!$('prepPlanTime'))return;
 const d=getDay(),h=getHabit(),checked=hasCheckIn(currentDate);
 $('prepPlanTime').textContent=d.timelineStart||state.routine.time||'09:00';
 $('prepDuration').textContent=checked?'Checked in':`${h.entryMinutes} min`;
 document.querySelector('.preparation-step').classList.toggle('confirmed',checked);
}
function mountDesignTimer(){
 const timer=$('designTimer');if(!timer)return;
 if(document.body.classList.contains('focus-mode'))$('focusMount').append(timer);
 else ($('selectedTimerMount')||$('timerGarage')).append(timer);
}
function updateInlineTimer(){
 updatePlanStartButtons();
 const b=getSelected(),fill=$('inlineTimerFill');
 if(fill){const progress=b?b.done?100:Math.max(0,Math.min(100,(1-remaining(b)/(b.minutes*60000))*100)):0;fill.style.width=progress+'%';}
 document.querySelectorAll('[data-recorded]').forEach(node=>{
   const block=getDay().blocks.find(x=>x.id===node.dataset.recorded);if(!block)return;
   const ms=blockTime(block,currentDate);node.hidden=ms<=0;
   node.textContent=`${duration(ms)} ${block.type==='break'?'break time':block.type==='admin'?'admin time':'recorded'}`;
 });
}
function closeDesignMenu(){document.body.classList.remove('sidebar-open');$('mobileMenu').setAttribute('aria-expanded','false');$('mobileMenu').setAttribute('aria-label','Open navigation');syncSidebarAccessibility();}
function syncSidebarAccessibility(){
 const closed=window.matchMedia('(max-width: 980px)').matches&&!document.body.classList.contains('sidebar-open');
 $('designSidebar').inert=closed;
}
function updateDesignNavigation(view){
 const label=({daily:'Focus',plan:'Plan',weekly:'Progress',system:'Profiles',calendar:'Calendar',notes:'Notes'})[view]||'Focus';
 if($('viewBreadcrumb').textContent!==label)window.scrollTo({top:0,behavior:'instant'});
 $('viewBreadcrumb').textContent=label;document.body.classList.toggle('minimal-home',view==='daily');
 closeDesignMenu();
}

function jumpToDaily(selector,focusTarget=null){
 const target=document.querySelector(selector);if(!target)return;
 const panel=target.closest('[role="tabpanel"]'),view=MINIMAL_VIEWS.find(x=>x[2]===panel?.id)?.[0]||'plan';
 setView(view);
 requestAnimationFrame(()=>{
  for(let parent=target.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
  target.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
  if(focusTarget)$(focusTarget)?.focus({preventScroll:true});
 });
}

function bindDesignFive(){
 $('timelineStart').addEventListener('change',e=>{
   if(!guardProgramBreak()){e.target.value=getDay().timelineStart;return;}
   if(!validTime(e.target.value)){e.target.value=getDay().timelineStart||'09:00';toast('Choose a valid start time.');return;}
   freezeWorkedSchedule(getDay());
   const d=getDay(),collision=newScheduleConflict({...d,timelineStart:e.target.value},d);
   if(collision){e.target.value=d.timelineStart;toast('That day start would overlap a fixed session. Change that session’s start first.');return;}
   d.timelineStart=e.target.value;save();renderBlocks();renderTimer();
 });
 document.querySelectorAll('[data-rhythm]').forEach(button=>button.addEventListener('click',()=>{openLibrary();chooseSequencePreset(button.dataset.rhythm);}));
 $('libraryShortcut').addEventListener('click',()=>setView('plan'));
 $('calendarShortcut').addEventListener('click',()=>jumpToDaily('.rhythm-card','calendarMonthView'));
 $('handoverShortcut').addEventListener('click',()=>jumpToDaily('#deliverableCard','deliverable'));
 $('wrapShortcut').addEventListener('click',()=>jumpToDaily('.handover-card','nextAction'));
 $('mobileMenu').addEventListener('click',()=>{
   const opened=document.body.classList.toggle('sidebar-open');$('mobileMenu').setAttribute('aria-expanded',String(opened));$('mobileMenu').setAttribute('aria-label',opened?'Close navigation':'Open navigation');syncSidebarAccessibility();
 });
 document.addEventListener('click',e=>{if(document.body.classList.contains('sidebar-open')&&!e.target.closest('#designSidebar,#mobileMenu'))closeDesignMenu();});
 document.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&document.body.classList.contains('sidebar-open')){closeDesignMenu();$('mobileMenu').focus();}
   const dialog=$('designFocusDialog');
   if(dialog.open&&e.code==='Space'&&!e.target.closest('input,textarea,select,[contenteditable="true"],button')){e.preventDefault();if(!e.repeat)toggleTimer();}
 });
 const mq=window.matchMedia('(max-width: 980px)');mq.addEventListener('change',()=>{closeDesignMenu();});syncSidebarAccessibility();
 // The existing horizontal tab keys still work; vertical navigation follows the sidebar.

 $('designFocusDialog').addEventListener('close',()=>{
   document.body.classList.remove('focus-mode');
   $('focusViewButton').setAttribute('aria-label','Enter focus view');$('focusViewButton').title='Enter focus view';$('focusViewButton').innerHTML=icon('expand');mountDesignTimer();
   if(currentView==='plan'&&$('selectedTimerMount'))$('focusViewButton').focus({preventScroll:true});
 });
 // Navigate from any view back to the timeline while opening a library from a shortcut.
 $('designHandover').style.scrollMarginTop='80px';document.querySelector('.rhythm-card').style.scrollMarginTop='80px';
}

/* Sage dashboard presentation. Optional fields extend the existing v3 backup format.
   Timers and habit check-ins still use the original, separate accounting paths. */
function defaultQuickHabits(){
 return [{id:'silence',text:'Silence notifications'},{id:'desk',text:'Clear desk'},{id:'water',text:'Drink water'},{id:'plan',text:'Plan today’s focus'}];
}
function normalizeQuickHabits(raw){
 if(!Array.isArray(raw))return defaultQuickHabits();
 const used=new Set();return raw.slice(0,12).filter(x=>x&&typeof x.text==='string'&&x.text.trim()).map(x=>{
  let id=cleanText(x.id,100);if(!/^[\w-]+$/.test(id)||used.has(id))id=uid();used.add(id);return {id,text:cleanText(x.text,120).trim()};
 });
}
function normalizeQuickChecks(raw){return Array.isArray(raw)?[...new Set(raw.filter(x=>typeof x==='string'&&/^[\w-]{1,100}$/.test(x)))].slice(0,30):[];}
function normalizePriorities(raw,date){
 if(!Array.isArray(raw))return [];const ids=new Set();
 return raw.slice(0,50).filter(x=>x&&typeof x.text==='string'&&x.text.trim()).map(x=>{
  let id=cleanText(x.id,100);if(!/^[\w-]+$/.test(id)||ids.has(id))id=uid();ids.add(id);return {id,text:cleanText(x.text,300).trim(),done:x.done===true,...MetronPaceCore.goalPrefs(x.pace),...MetronPaceCore.goalOrigin(x.origin,date)};
 });
}
function sceneryName(value){
 return ['lake','dawn','forest','dusk','night','plain'].includes(value)?value:'lake';
}
function normalizeWorkspaceUI(raw){
 // Preserve the landscape and quote opt-out from older workspaces.
 const scenery=raw?.hideScenery===true?'plain':sceneryName(raw?.scenery);
 return {...MetronCore.preferences(raw),name:typeof raw?.name==='string'?cleanText(raw.name,40).trim():ThesisCloud.user.name,
  scenery,hideScenery:scenery==='plain',captureDraft:cleanText(raw?.captureDraft,500),
  endSoundEnabled:raw?.endSoundEnabled!==false,endSoundVolume:Math.round(finiteNumber(raw?.endSoundVolume,0,100,70))};
}
function renderScenery(){
 const choice=$('workspaceSettings').open?$('workspaceSettingsForm').elements.scenery.value:state.ui.scenery;
 const scene=sceneryName(choice);
 if(document.body.dataset.scenery!==scene)document.body.dataset.scenery=scene;
 document.body.classList.toggle('hide-scenery',scene==='plain');
}
function updateSageMetrics(){
 if(!$('dashFocusValue'))return;
 const d=getDay(),focus=d.blocks.filter(b=>FOCUS_TYPES.has(b.type)),ms=focusTime(d,currentDate),run=routineRun();
 $('dashFocusValue').textContent=(ms/3600000).toLocaleString('en-GB',{maximumFractionDigits:1});
 $('dashFocusNote').textContent=ms>0?`${duration(ms)} recorded ${currentDate===dateKey()?'today':'on this day'}`:'Focused work, not breaks';
 $('dashRunValue').innerHTML=`${run} <em>${run===1?'day':'days'}</em>`;
 $('dashRunValue').parentElement.title='Consecutive planned days with a confirmed tiny-action check-in. Rest days are skipped; an unfinished current day is not treated as a missed day.';
 $('dashSessionsValue').textContent=focus.filter(b=>b.done).length;
 $('dashSessionsNote').textContent=`${focus.length} planned ${currentDate===dateKey()?'today':'on this day'}`;
 const start=monday(currentDate);let outputs=0;for(let i=0;i<7;i++)if(state.days[shiftDate(start,i)]?.deliverableDone)outputs++;
 $('dashOutputsValue').textContent=outputs;
 $('dashOutputsNote').textContent='Finished pieces this week';
 $('dashOutputsValue').parentElement.title='Daily deliverables explicitly marked “in the project”. This is not an estimate of total project completion.';
}
function updatePlanStartButtons(){
 if(!$('blockList'))return;
 $('blockList').querySelectorAll('.plan-start').forEach(button=>{
  const b=getDay().blocks.find(x=>x.id===button.closest('[data-id]')?.dataset.id);if(!b)return;
  const label=b.done?'Done':runningFor(b)?'Pause':b.remainingMs<b.minutes*60000?'Resume':'Start';
  if(button.querySelector('span')?.textContent!==label)button.innerHTML=icon(b.done?'check':runningFor(b)?'pause':'play')+'<span>'+label+'</span>';
  button.dataset.action=b.done?'select':'start';button.classList.toggle('is-done',b.done);
  button.setAttribute('aria-label',`${label} ${b.title}`);button.disabled=currentDate!==dateKey()&&!b.done&&!runningFor(b);
 });
}
function renderSegmentWeek(){
 const list=$('segmentWeek');if(!list)return;
 if(segmentAnchorDate!==currentDate){segmentAnchor=monday(currentDate);segmentAnchorDate=currentDate;}
 const end=shiftDate(segmentAnchor,6);
 $('segmentWeekTitle').textContent=segmentAnchor===monday(dateKey())?'This week':`${prettyDate(segmentAnchor,{day:'numeric',month:'short'})} – ${prettyDate(end,{day:'numeric',month:'short'})}`;
 $('segmentWeekRange').textContent=`${prettyDate(segmentAnchor,{day:'numeric',month:'long',year:'numeric'})} to ${prettyDate(end,{day:'numeric',month:'long',year:'numeric'})}`;
 $('segmentPrev').disabled=!validDate(shiftDate(segmentAnchor,-7));$('segmentNext').disabled=!validDate(shiftDate(segmentAnchor,7));
 if(list.dataset.anchor!==segmentAnchor){
  list.dataset.anchor=segmentAnchor;
  list.innerHTML=Array.from({length:7},(_,i)=>{
   const key=shiftDate(segmentAnchor,i);return `<button class="segment-day" data-segment-date="${key}"><span class="segment-day-head"><b>${prettyDate(key,{weekday:'short'})}</b><small>${prettyDate(key,{month:'short',day:'numeric'})}</small></span><span class="segment-stack" aria-hidden="true">${Array.from({length:6},(_,j)=>`<span class="segment-track"><i data-segment-level="${j}"></i></span>`).join('')}</span><span class="segment-time">0m</span><span class="segment-check" aria-hidden="true"></span></button>`;
  }).join('');
 }
 for(const button of list.querySelectorAll('[data-segment-date]')){
  const key=button.dataset.segmentDate,d=state.days[key],ms=showingUpTime(d,key),guide=timeGuideMs(d,key),fraction=Math.max(0,Math.min(1,ms/guide));
  const future=key>dateKey();button.classList.toggle('is-today',key===dateKey());button.classList.toggle('selected-day',key===currentDate);button.classList.toggle('future-day',future);
  if(key===currentDate)button.setAttribute('aria-current','date');else button.removeAttribute('aria-current');
  button.querySelector('.segment-time').textContent=future&&!ms?'—':ms>=3600000?(ms/3600000).toFixed(1)+'h':duration(ms);
  button.querySelector('.segment-check').textContent=hasCheckIn(key)?'✓':'';
  for(const bar of button.querySelectorAll('[data-segment-level]')){
   const partial=Math.max(0,Math.min(1,fraction*6-Number(bar.dataset.segmentLevel)));
   bar.style.height=(partial*100)+'%';
  }
  const desc=`${prettyDate(key,{weekday:'long',day:'numeric',month:'long'})}: ${duration(ms)} recorded of a ${duration(guide)} guide. ${habitStatus(key).label}.`;
  button.title=desc;button.setAttribute('aria-label',desc);
 }
}
function renderExtraHabitChips(){
 const target=$('extraHabitChips');if(!target)return;
 const d=getDay(),checked=new Set(d.quickChecks||[]);
 target.innerHTML=state.routine.dashboardHabits.map(h=>`<label class="prep-chip extra-habit"><input type="checkbox" data-quick-habit="${h.id}" ${checked.has(h.id)?'checked':''}><span>${escapeHtml(h.text)}</span></label>`).join('');
}
function renderPriorities(){
 if(window.MetronGoals){window.MetronGoals.changed();return;}
 $('priorityList').innerHTML=(getDay().priorities||[]).map(item=>`<li class="${item.done?'priority-done':''}"><label><input type="checkbox" data-priority-check="${item.id}" ${item.done?'checked':''}><span>${escapeHtml(item.text)}</span></label><button class="icon-btn" data-remove-priority="${item.id}" aria-label="Remove priority: ${escapeHtml(item.text)}" title="Remove priority">${icon('x')}</button></li>`).join('');
}
function renderSageDashboard(){
 const ui=state.ui||(state.ui=normalizeWorkspaceUI(null)),hour=new Date().getHours();
 const salutation=currentDate===dateKey()?(hour<12?'Good morning':hour<18?'Good afternoon':'Good evening'):'Your plan';
 $('dashGreeting').textContent=salutation+(ui.name?', '+ui.name: '')+'.';
 $('headerDate').textContent=prettyDate(currentDate,{weekday:'short',day:'numeric',month:'short',year:'numeric'});
 $('headerWeek').textContent=currentDate===dateKey()?'Make room for what matters':'A plan, not a deadline';
 renderScenery();
 if(document.activeElement!==$('parkInput'))$('parkInput').value=ui.captureDraft||'';
 renderPriorities();renderExtraHabitChips();updateSageMetrics();renderSegmentWeek();
}
function openWorkspaceSettings(){
 $('displayNameInput').value=state.ui.name;$('workspaceSettingsForm').elements.scenery.value=state.ui.scenery;fillSoundSettings();$('workspaceSettings').showModal();
}
function renderManageHabits(){
 $('manageHabitList').innerHTML='<span class="field-label">Your additional daily checks</span>'+state.routine.dashboardHabits.map(h=>`<div><span>${escapeHtml(h.text)}</span><button type="button" class="icon-btn" data-remove-quick-habit="${h.id}" title="Remove from the routine" aria-label="Remove ${escapeHtml(h.text)}">${icon('x')}</button></div>`).join('');
}
function openQuickHabit(){
 $('quickHabitChoice').value='Silence notifications';$('quickHabitText').value='';$('quickHabitCustom').hidden=true;$('quickHabitText').required=false;renderManageHabits();$('quickHabitDialog').showModal();
}
function reorderPlan(fromId,toIndex){
 if(!guardProgramBreak())return;
 const d=getDay(),from=d.blocks.findIndex(b=>b.id===fromId);
 if(from<0||toIndex<0||toIndex>=d.blocks.length||from===toIndex)return;
 if(!canReorderBlock(from,toIndex)){toast('Started or completed blocks stay in place. Reorder untouched blocks within the remaining plan.');return;}
 freezeWorkedSchedule(d);
 const candidate={...d,blocks:d.blocks.map(b=>({...b}))};reorderWithAnchors(candidate,from,toIndex);
 const collision=newScheduleConflict(candidate,d);if(collision){toast('This move would overlap a fixed session. Adjust its start time first.');return;}
 const block=d.blocks[from];reorderWithAnchors(d,from,toIndex);save();renderBlocks();renderTimer();toast(`Moved “${block.title}” to position ${toIndex+1}.`);
 requestAnimationFrame(()=>document.querySelector(`[data-drag-id="${fromId}"]`)?.focus({preventScroll:true}));
}
function renderWorkspaceSearch(){
 const query=$('workspaceSearchInput').value.trim().toLocaleLowerCase();
 if(!query){$('workspaceSearchResults').innerHTML='<p class="search-empty">Search your daily outputs, focus blocks, notes, handovers, or captured ideas.</p>';return;}
 const results=[];const add=(text,meta,date,target)=>{if(results.length<40&&text?.toLocaleLowerCase().includes(query))results.push({text,meta,date,target});};
 for(const key of Object.keys(state.days).sort().reverse()){
  const d=state.days[key];add(d.deliverable,'Work direction',key,'deliverable');
  for(const block of d.blocks)add(block.title+' '+block.output,'Focus block',key,'block:'+block.id);
  for(const note of d.priorities||[])add(note.text,'Priority',key,'deliverable');
  add(d.nextAction,'Next action',key,'nextAction');add(d.progress,'Progress note',key,'progressNote');add(d.blocker,'Unresolved issue',key,'blockerNote');
 }
 for(const item of state.parking)add(item.text,'Captured '+(item.tag||'idea'),null,'capture');
 $('workspaceSearchResults').innerHTML=results.length?results.map(item=>`<button class="search-result" data-search-date="${item.date||''}" data-search-target="${escapeHtml(item.target)}"><span>${escapeHtml(item.text)}</span><small>${escapeHtml(item.meta)}${item.date?' · '+prettyDate(item.date,{day:'numeric',month:'short',year:'numeric'}):''}</small></button>`).join(''):'<p class="search-empty">No matches in your saved workspace.</p>';
}
function openWorkspaceSearch(){
 $('workspaceSearchInput').value='';renderWorkspaceSearch();$('workspaceSearch').showModal();$('workspaceSearchInput').focus();
}
function bindSage(){
 for(const id of ['settingsShortcut','profileButton'])$(id).addEventListener('click',()=>{closeDesignMenu();openWorkspaceSettings();});
 document.querySelectorAll('[data-close-sage]').forEach(button=>button.addEventListener('click',()=>$(button.dataset.closeSage).close()));
 $('settingsBackup').addEventListener('click',()=>{$('workspaceSettings').close();$('dataDialog').showModal();});
 $('sceneryPicker').addEventListener('change',renderScenery);
 $('workspaceSettings').addEventListener('close',renderScenery);
 $('workspaceSettingsForm').addEventListener('submit',e=>{
  e.preventDefault();
  state.ui.name=$('displayNameInput').value.trim().slice(0,40);
  state.ui.scenery=sceneryName(e.currentTarget.elements.scenery.value);
  state.ui.hideScenery=state.ui.scenery==='plain';
  state.ui.endSoundEnabled=$('endSoundEnabledInput').checked;
  state.ui.endSoundVolume=Math.round(finiteNumber(Number($('endSoundVolumeInput').value),0,100,70));
  state.ui.alarmSound=$('dmAlarmSound').value;
  state.ui.alarmRepeats=Number($('dmAlarmRepeats').value);
  window.Metron?.readSettings();
  if(state.ui.endSoundEnabled)initAudio();
  save();
  renderSageDashboard();
  $('workspaceSettings').close();
  toast('Workspace preferences saved.');
 });
 $('addQuickHabit').addEventListener('click',openQuickHabit);
 $('editHabitSystem').addEventListener('click',()=>{setView('system');window.scrollTo({top:0,behavior:'smooth'});});
 $('quickHabitChoice').addEventListener('change',e=>{const custom=e.target.value==='other';$('quickHabitCustom').hidden=!custom;$('quickHabitText').required=custom;if(custom)$('quickHabitText').focus();});
 $('quickHabitForm').addEventListener('submit',e=>{
  e.preventDefault();const text=($('quickHabitChoice').value==='other'?$('quickHabitText').value:$('quickHabitChoice').value).trim();if(!text)return;
  if(state.routine.dashboardHabits.length>=12){toast('Keep the list small: remove one of the 12 additional habits first.');return;}
  if([...state.routine.dashboardHabits.map(x=>x.text),...state.routine.prep].some(x=>x.toLowerCase()===text.toLowerCase())){toast('That habit is already in your routine.');return;}
  state.routine.dashboardHabits.push({id:uid(),text:text.slice(0,120)});save();renderExtraHabitChips();$('quickHabitDialog').close();toast('Daily habit added.');
 });
 $('manageHabitList').addEventListener('click',async e=>{
  const button=e.target.closest('[data-remove-quick-habit]');if(!button)return;const id=button.dataset.removeQuickHabit,h=state.routine.dashboardHabits.find(x=>x.id===id);if(!h)return;
  if(!await confirmAction('Remove this daily check?',`“${h.text}” will leave the routine. This does not change recorded time or your tiny-action check-ins.`,'Remove'))return;
  state.routine.dashboardHabits=state.routine.dashboardHabits.filter(x=>x.id!==id);save();renderManageHabits();renderExtraHabitChips();
 });
 $('extraHabitChips').addEventListener('change',e=>{if(!e.target.matches('[data-quick-habit]'))return;const set=new Set(getDay().quickChecks||[]),id=e.target.dataset.quickHabit;if(e.target.checked)set.add(id);else set.delete(id);getDay().quickChecks=[...set];save();});
 $('parkInput').addEventListener('input',e=>{state.ui.captureDraft=e.target.value.slice(0,500);save();});
 document.querySelectorAll('[data-capture-tag]').forEach(button=>button.addEventListener('click',()=>{captureTag=button.dataset.captureTag;document.querySelectorAll('[data-capture-tag]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));}));
 $('showSavedIdeas').addEventListener('click',()=>{$('capturedNotes').open=!$('capturedNotes').open;});
 $('segmentPrev').addEventListener('click',()=>{const next=shiftDate(segmentAnchor,-7);if(validDate(next)){segmentAnchor=next;renderSegmentWeek();}});
 $('segmentNext').addEventListener('click',()=>{const next=shiftDate(segmentAnchor,7);if(validDate(next)){segmentAnchor=next;renderSegmentWeek();}});
 $('segmentWeek').addEventListener('click',e=>{const button=e.target.closest('[data-segment-date]');if(button)setDate(button.dataset.segmentDate);});
 $('openFullCalendar').addEventListener('click',()=>jumpToDaily('.rhythm-card','calendarMonthView'));
 $('searchButton').addEventListener('click',openWorkspaceSearch);$('workspaceSearchInput').addEventListener('input',renderWorkspaceSearch);
 $('workspaceSearchResults').addEventListener('click',e=>{
  const button=e.target.closest('[data-search-target]');if(!button)return;
  $('workspaceSearch').close();if(button.dataset.searchDate)setDate(button.dataset.searchDate);setView('daily');const target=button.dataset.searchTarget;
  if(target.startsWith('block:')){expandedBlockId=target.slice(6);selectBlock(expandedBlockId);jumpToDaily('#focusBlocksPanel');}
  else if(target==='capture'){$('capturedNotes').open=true;jumpToDaily('#quickCaptureCard');}
  else if(target==='deliverable')jumpToDaily('#deliverableCard','deliverable');
  else{document.querySelector('.handover-details').open=true;jumpToDaily('.handover-card',target);}
 });
 document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){e.preventDefault();openWorkspaceSearch();}});
 $('blockList').addEventListener('keydown',e=>{const handle=e.target.closest('[data-drag-id]');if(!handle||!['ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const from=getDay().blocks.findIndex(b=>b.id===handle.dataset.dragId);reorderPlan(handle.dataset.dragId,from+(e.key==='ArrowDown'?1:-1));});
 $('blockList').addEventListener('click',e=>{const handle=e.target.closest('[data-drag-id]');if(handle)openBlock(handle.dataset.dragId);});
 $('blockList').addEventListener('dragstart',e=>{const handle=e.target.closest('[data-drag-id]');if(!handle)return;draggedBlockId=handle.dataset.dragId;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',draggedBlockId);handle.closest('[data-id]').classList.add('is-dragging');});
 $('blockList').addEventListener('dragover',e=>{if(!draggedBlockId)return;const row=e.target.closest('.plan-step');if(!row)return;e.preventDefault();e.dataTransfer.dropEffect='move';$('blockList').querySelectorAll('.drop-target').forEach(n=>n.classList.remove('drop-target'));row.classList.add('drop-target');});
 $('blockList').addEventListener('drop',e=>{if(!draggedBlockId)return;e.preventDefault();const row=e.target.closest('.plan-step'),id=draggedBlockId;draggedBlockId=null;if(row){const to=getDay().blocks.findIndex(b=>b.id===row.dataset.id);reorderPlan(id,to);}$('blockList').querySelectorAll('.drop-target,.is-dragging').forEach(n=>n.classList.remove('drop-target','is-dragging'));});
 $('blockList').addEventListener('dragend',()=>{draggedBlockId=null;$('blockList').querySelectorAll('.drop-target,.is-dragging').forEach(n=>n.classList.remove('drop-target','is-dragging'));});
 document.addEventListener('click',e=>{const picker=document.querySelector('.header-date');if(picker.open&&!picker.contains(e.target))picker.open=false;});
 $('datePicker').addEventListener('change',()=>{document.querySelector('.header-date').open=false;});
 for(const id of ['workspaceSettings','quickHabitDialog','workspaceSearch'])$(id).addEventListener('click',e=>{if(e.target===$(id)){const r=$(id).getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$(id).close();}});
}


/* A planned slot is not a time log. New sessions have their own optional anchor.
   Started/completed slots are frozen before any plan mutation. Legacy data is
   migrated from its original sequential schedule, without inventing activity. */
function normalizedMinute(value) {
 return Number.isInteger(value)&&value>=0&&value<20160?value:null;
}
function normalizeLockedSlot(raw) {
 if(!raw||normalizedMinute(raw.start)===null||!Number.isInteger(raw.end)||raw.end<raw.start||raw.end>20520)return null;
 return {start:raw.start,end:raw.end};
}
function calendarOffset(from,to) {
 const utc=k=>{const [y,m,d]=k.split('-').map(Number);return Date.UTC(y,m-1,d);};
 return Math.round((utc(to)-utc(from))/86400000);
}
function wallMinute(key=currentDate,now=new Date()) {
 return calendarOffset(key,dateKey(now))*1440+now.getHours()*60+now.getMinutes();
}
function hasWorked(b,key=currentDate,target=state) {
 return b.done||b.trackedMs>0||b.remainingMs<b.minutes*60000||(target.timer?.date===key&&target.timer.blockId===b.id);
}
function baseScheduleSlots(d,key=currentDate,target=state) {
 let cursor=timeToMinutes(d.timelineStart||target.routine.time||'09:00')+(d.habit?.entryMinutes||target.routine.entryMinutes||2);
 return d.blocks.map(b=>{
  const lock=normalizeLockedSlot(b.lockedSlot),anchor=normalizedMinute(b.startMinute);
  const start=lock?lock.start:anchor!==null?anchor:cursor;
  const end=lock&&b.done?lock.end:Math.min(20520,start+b.minutes+Math.ceil(((b.breakExtraMs||0)+(b.workExtraMs||0))/60000));
  cursor=end;return {id:b.id,start,end,locked:!!lock,anchored:anchor!==null};
 });
}
function scheduleSlots(d,key=currentDate,target=state){const records=pendingBreakRecords(target).filter(r=>r.date===key);return records.length?reflowBreakRecords(d,key,records,target).slots:baseScheduleSlots(d,key,target);}
function freezeWorkedSchedule(d,key=currentDate,target=state) {
 const slots=baseScheduleSlots(d,key,target);
 d.blocks.forEach((b,i)=>{if(hasWorked(b,key,target)&&!b.lockedSlot)b.lockedSlot={start:slots[i].start,end:slots[i].end};});
}
function freezeBlockSlot(b,d=getDay()) {
 const slot=baseScheduleSlots(d).find(s=>s.id===b.id);
 if(slot)b.lockedSlot={start:slot.start,end:slot.end};
}
function scheduleEnd(blocks=getDay().blocks) {
 const d={...getDay(),blocks},slots=scheduleSlots(d);
 return slots.length?slots.at(-1).end:timeToMinutes(d.timelineStart)+(d.habit?.entryMinutes||2);
}
function startCandidates(prefix) {
 const d=getDay();
 if(prefix==='sequence'){
  const mode=document.querySelector('[name="sequenceApply"]:checked')?.value;
  return mode==='replace'?d.blocks.filter(b=>hasWorked(b)||b.activityId):d.blocks;
 }
 if(editId){const i=d.blocks.findIndex(b=>b.id===editId),copy={...d,blocks:d.blocks.map(b=>({...b}))},to=Math.max(0,Math.min(copy.blocks.length-1,i+pendingMove));if(i<0)return d.blocks;if(to!==i)reorderWithAnchors(copy,i,to);return copy.blocks.slice(0,to);}
 return d.blocks;
}
function startMode(prefix) {
 return document.querySelector(`[name="${prefix}StartMode"]:checked`)?.value||'continue';
}
function suggestedStart(prefix) {
 if(currentDate!==dateKey())return 'continue';
 const blocks=startCandidates(prefix),allDone=blocks.every(b=>b.done);
 return allDone||scheduleEnd(blocks)<wallMinute()?'now':'continue';
}
function setupStartChooser(prefix,b=null) {
 const host=$(prefix+'StartChooser');host.hidden=!!b&&hasWorked(b);
 const slot=b?scheduleSlots(getDay()).find(s=>s.id===b.id):null;
 const initial=b?(b.startMinute!==null&&b.startMinute!==undefined?'custom':'continue'):suggestedStart(prefix);
 document.querySelector(`[name="${prefix}StartMode"][value="${initial}"]`).checked=true;
 const minute=b?(slot?.start??scheduleEnd(startCandidates(prefix))):(currentDate===dateKey()?Math.max(0,wallMinute()):scheduleEnd(startCandidates(prefix)));
 $(prefix+'StartDate').min=currentDate;$(prefix+'StartDate').max=shiftDate(currentDate,13);
 $(prefix+'StartDate').value=shiftDate(currentDate,Math.floor(minute/1440));
 $(prefix+'StartTime').value=plainTimelineTime(minute).slice(0,5);
 $(prefix+'ContinueLabel').textContent=b?'Follow the previous block':'After my existing plan';
 $(prefix+'StartTitle').textContent=b?'When should this block start?':prefix==='sequence'?'When should the new sequence start?':'When should the new block start?';
 updateStartChooser(prefix);
}
function readStartChoice(prefix) {
 const mode=startMode(prefix),base=scheduleEnd(startCandidates(prefix));
 if(mode==='now'){
  if(currentDate!==dateKey())return {error:'Start now is available on today’s plan. Choose a time for this date instead.'};
  const now=wallMinute();return {start:now,anchor:now,mode};
 }
 if(mode==='custom'){
  const date=$(prefix+'StartDate').value,time=$(prefix+'StartTime').value;
  if(!validDate(date)||!validTime(time))return {error:'Choose a valid date and start time.'};
  const start=calendarOffset(currentDate,date)*1440+timeToMinutes(time);
  if(normalizedMinute(start)===null)return {error:'Choose a start on the plan date or within the following 13 days.'};
  return {start,anchor:start,mode};
 }
 return {start:base,anchor:null,mode};
}
function startConflict(start,minutes,blocks,excludedId=null) {
 const slots=scheduleSlots({...getDay(),blocks});
 const conflict=slots.find((s,i)=>!blocks[i].done&&s.id!==excludedId&&start<s.end&&start+minutes>s.start);
 return conflict?blocks.find(b=>b.id===conflict.id):null;
}
function updateStartChooser(prefix) {
 const host=$(prefix+'StartChooser');if(!host||host.hidden)return;
 const nowInput=document.querySelector(`[name="${prefix}StartMode"][value="now"]`);
 nowInput.disabled=currentDate!==dateKey();
 $(prefix+'NowTime').textContent=currentDate===dateKey()?'Use '+plainTimelineTime(wallMinute())+' when saved':'Only on today’s plan';
 const custom=startMode(prefix)==='custom';$(prefix+'CustomStart').hidden=!custom;
 for(const id of ['StartDate','StartTime']){$(prefix+id).disabled=!custom;$(prefix+id).required=custom;}
 const base=scheduleEnd(startCandidates(prefix));$(prefix+'ContinueTime').textContent='Planned continuation · '+plainTimelineTime(base);
 host.querySelectorAll('.start-option').forEach(label=>label.classList.toggle('chosen',label.querySelector('input').checked));
 const choice=readStartChoice(prefix),spec=prefix==='sequence'?sequenceSpec():null;
 const minutes=prefix==='sequence'?(spec||[]).reduce((sum,b)=>sum+b.minutes,0):Number($('blockMinutes').value);
 const preview=$(prefix+'StartPreview'),note=$(prefix+'StartNote');
 if(choice.error){preview.textContent=choice.error;preview.classList.add('invalid');note.textContent='Earlier blocks and recorded time are not changed.';return;}
 preview.classList.remove('invalid');
 const day=choice.start>=1440?' · '+prettyDate(shiftDate(currentDate,Math.floor(choice.start/1440)),{day:'numeric',month:'short'}):currentDate===dateKey()?' · today':'';
 preview.textContent=Number.isFinite(minutes)&&minutes>0?`${plainTimelineTime(choice.start)} → ${plainTimelineTime(choice.start+minutes)}${day}`:'Set a duration to preview the new schedule.';
 const conflict=choice.mode!=='continue'&&Number.isFinite(minutes)?startConflict(choice.start,minutes,startCandidates(prefix),editId):null;
 if(conflict){note.textContent=`Overlaps the unfinished block “${conflict.title}”. Choose a later time, finish it, or replace untouched blocks.`;preview.classList.add('invalid');}
 else if(choice.start<wallMinute()&&currentDate===dateKey())note.textContent='This planned start is earlier than now. Choose Start now to begin a fresh session. No past minutes will be logged.';
 else note.textContent='Only the new session moves. Earlier work stays in place. Saving does not start a timer.';
}
function ensureStartChoice(prefix,minutes,blocks) {
 const choice=readStartChoice(prefix);if(choice.error)return choice;
 if(choice.start+minutes>20520)return {error:'This sequence extends too far beyond the plan date. Choose an earlier start or a shorter sequence.'};
 const conflict=choice.mode!=='continue'?startConflict(choice.start,minutes,blocks,editId):null;
 if(conflict)return {error:`This start overlaps the unfinished block “${conflict.title}”. Choose After my existing plan or a later start, or finish/replace that block first.`};
 return choice;
}

function scheduleCollisions(d) {
 const slots=scheduleSlots(d),pairs=[];
 for(let i=0;i<slots.length;i++)for(let j=i+1;j<slots.length;j++){
  if(d.blocks[i].done||d.blocks[j].done)continue;
  const a=slots[i],b=slots[j];if(a.start<b.end&&b.start<a.end)pairs.push({key:[a.id,b.id].sort().join('|'),a:d.blocks[i],b:d.blocks[j]});
 }
 return pairs;
}
function newScheduleConflict(candidate,original) {
 const known=new Set(scheduleCollisions(original).map(pair=>pair.key));
 return scheduleCollisions(candidate).find(pair=>!known.has(pair.key))||null;
}

function canReorderBlock(from,to) {
 const blocks=getDay().blocks;if(from<0||to<0||to>=blocks.length)return false;
 if(hasWorked(blocks[from])||blocks[from].activityId||blocks[to].activityId)return false;
 return !blocks.slice(Math.min(from,to),Math.max(from,to)+1).some(b=>hasWorked(b));
}
function reorderWithAnchors(d,from,to) {
 // Session boundaries stay in their positions when untouched blocks are reordered.
 const anchors=d.blocks.map(b=>b.startMinute??null);
 const [b]=d.blocks.splice(from,1);d.blocks.splice(to,0,b);
 d.blocks.forEach((b,i)=>{if(!b.lockedSlot)b.startMinute=anchors[i];});
}
function renderWorkspaceNotice() {
 const notice=$('workspaceNotice');
 if(saveBlocked){notice.hidden=false;$('workspaceNoticeText').textContent='Saved data could not be read. The original has not been overwritten. Export the recovery copy, then import a valid backup or clear this workspace.';$('recoverOriginal').hidden=false;$('noticeToday').hidden=true;return;}
 if(historyFullFor(dateKey())){
  notice.hidden=false;$('recoverOriginal').hidden=true;$('noticeToday').hidden=true;
  $('workspaceNoticeText').textContent=HISTORY_FULL+' Viewing '+prettyDate(currentDate,{day:'numeric',month:'short',year:'numeric'})+'.';
  return;
 }
 const changed=currentDate<dateKey()&&(state.timer?.date===currentDate||currentDate===lastWallDate);
 notice.hidden=!changed;$('recoverOriginal').hidden=true;$('noticeToday').hidden=!changed;
 if(changed)$('workspaceNoticeText').textContent='A new day has started. This plan keeps its recorded time. Going to today pauses any running timer.';
}
function bindRefinements() {
 for(const prefix of ['block','sequence']){
  $(prefix+'StartChooser').addEventListener('change',()=>updateStartChooser(prefix));
  $(prefix+'StartChooser').addEventListener('input',()=>updateStartChooser(prefix));
 }
 $('blockMinutes').addEventListener('input',()=>updateStartChooser('block'));
 $('blockQuickChoices').addEventListener('click',()=>updateStartChooser('block'));
 $('durationChips').addEventListener('click',()=>updateStartChooser('block'));
 $('libraryForm').addEventListener('input',()=>updateStartChooser('sequence'));
 $('libraryForm').addEventListener('change',()=>updateStartChooser('sequence'));
 $('sequencePresets').addEventListener('click',()=>updateStartChooser('sequence'));
 $('noticeToday').addEventListener('click',()=>{lastWallDate=dateKey();setDate(dateKey());renderWorkspaceNotice();});
 $('recoverOriginal').addEventListener('click',async()=>{
  const original=recoveryRaw;
  if(!original||!await window.MetronBackupUI?.recovery()||recoveryRaw!==original)return;
  const blob=new Blob([recoveryRaw],{type:'text/plain'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='metron-original-recovery.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
 window.addEventListener('beforeunload',e=>{if(systemDirty||!storageOK||saveBlocked){e.preventDefault();e.returnValue='';}});
 renderWorkspaceNotice();
}

/* Minimal home: time is the metric; the goal is a direction, not a gate. */
const MINIMAL_VIEWS=[
 ['daily','dailyTab','dailyView','Focus'],
 ['plan','libraryShortcut','planView','Plan'],
 ['system','systemTab','systemView','Profiles'],
 ['calendar','calendarShortcut','calendarView','Calendar'],
 ['weekly','weeklyTab','weeklyView','Progress'],
 ['notes','handoverShortcut','notesView','Notes']
];
let minimalPlanSignature='';
function minimalGlyph(type){return ({writing:'edit',analysis:'code',reading:'book',planning:'compass',admin:'note',break:'coffee'})[type]||'clock';}
function minimalSetText(id,value){const node=$(id);if(node&&node.textContent!==String(value))node.textContent=String(value);}
function isSlowGoalBlock(block,day=getDay()){
 if(!block?.activityId||block.type!=='planning')return false;
 const group=state.planner.days[currentDate]?.find(a=>a.id===block.activityId);
 return !!group?.rhythm?.introBreak&&day.blocks.find(b=>b.activityId===group.id)===block;
}
function renderMinimalPlan(){
 if(!$('minimalPlan'))return;
 const d=getDay(),h=getHabit(),slots=scheduleSlots(d),checked=hasCheckIn(currentDate);
 // A fresh Start slow plan already has its own two-minute entry. Preserve
 // the independent routine shortcut if it is in use or has recorded history.
 const showEntry=checked||!!h.entryTrackedMs||state.entryTimer?.date===currentDate||!isSlowGoalBlock(d.blocks[0],d);
 const recordedBreaks=manualBreakEntries(d).filter(r=>r.kind==='manual'),recordedWork=manualWorkEntries(d).filter(r=>!r.blockId||!d.blocks.some(b=>b.id===r.blockId)),signature=JSON.stringify([currentDate,d.selectedId,d.timelineStart,h.entryMinutes,checked,showEntry,state.timer?.blockId||null,Math.floor(programDurationMs(d)/60000),recordedBreaks.map(r=>[r.id,r.start,r.end,r.pending]),recordedWork.map(r=>[r.id,r.start,r.end,r.durationMs]),d.blocks.map((b,i)=>[b.id,b.title,b.output,b.type,b.minutes,b.done,b.remainingMs,slots[i].start,slots[i].end,b.startMinute,Math.floor(blockExtraBreakMs(d,b)/60000),b.workExtraMs||0])]);
 if(signature===minimalPlanSignature)return;
 minimalPlanSignature=signature;
 const currentFocus=document.activeElement?.closest('[data-mini-block]')?.dataset.miniBlock;
 const scroll=$('minimalPlan').parentElement.scrollTop;
 const entryTitle=checked?'Tiny action confirmed':`Start your ${h.entryMinutes}-minute entry action: ${state.routine.action}`;
 let html=!showEntry?'':`<div role="listitem"><button class="compact-block compact-entry ${checked?'is-done':''}" data-mini-entry aria-label="${escapeHtml(entryTitle)}" title="${escapeHtml(entryTitle)}" ${currentDate>dateKey()?'disabled':''}><span class="compact-block-time">${escapeHtml(d.timelineStart||'09:00')}</span><span class="compact-block-icon">${icon('leaf')}</span><span class="compact-block-duration">${h.entryMinutes}′</span><span class="compact-block-status">${checked?icon('check'):''}</span></button></div>`;
 const rows=d.blocks.map((b,i)=>{
  const active=d.selectedId===b.id,running=runningFor(b),slot=slots[i],time=plainTimelineTime(slot.start);
  const stateLabel=b.done?'Completed':running?'Running':b.remainingMs<b.minutes*60000?'Paused':'Planned';
  const desc=`${b.title}. ${plainTimelineTime(slot.start)} to ${plainTimelineTime(slot.end)}, ${blockProgramLabel(d,b)}. ${stateLabel}.${b.output?' '+b.output:''} Select to show this timer.`,minutes=['break','relax'].includes(b.type)?duration(blockProgramMs(d,b)):b.workExtraMs?duration(b.minutes*60000+b.workExtraMs):b.minutes+'′';
  return {start:slot.start,html:`<div role="listitem" ${b.startMinute!==null&&i>0?'class="compact-new-session"':''}><button class="compact-block ${b.done?'is-done':''} ${['break','relax'].includes(b.type)?'is-break':''}" data-mini-block="${b.id}" aria-label="${escapeHtml(desc)}" title="${escapeHtml(desc)}" aria-pressed="${active}"><span class="compact-block-time">${escapeHtml(time.split(' +')[0])}${time.includes(' +')?`<small>+${escapeHtml(time.split(' +')[1])}</small>`:''}</span><span class="compact-block-icon">${icon(minimalGlyph(b.type))}</span><span class="compact-block-duration">${escapeHtml(minutes)}</span><span class="compact-block-status">${b.done?icon('check'):running?'<i class="compact-running-dot"></i>':''}</span></button></div>`};
 });
 for(const r of recordedBreaks){const desc=`${r.pending?'On a break':'Recorded break'} · ${duration(r.durationMs)} · added to program`;rows.push({start:r.start,html:`<div role="listitem"><div class="compact-block is-break ${r.pending?'':'is-done'}" title="${escapeHtml(desc)}" aria-label="${escapeHtml(desc)}"><span class="compact-block-time">${escapeHtml(plainTimelineTime(r.start))}</span><span class="compact-block-icon">${icon('coffee')}</span><span class="compact-block-duration">${escapeHtml(duration(r.durationMs))}</span><span class="compact-block-status">${r.pending?'<i class="compact-running-dot"></i>':icon('check')}</span></div></div>`});}
 for(const r of recordedWork){const desc=`Confirmed work after the bell · ${duration(r.durationMs)} · ${r.title||'Focused work'}`;rows.push({start:r.start,html:`<div role="listitem"><div class="compact-block is-done" title="${escapeHtml(desc)}" aria-label="${escapeHtml(desc)}"><span class="compact-block-time">${escapeHtml(plainTimelineTime(r.start))}</span><span class="compact-block-icon">${icon('edit')}</span><span class="compact-block-duration">${escapeHtml(duration(r.durationMs))}</span><span class="compact-block-status">${icon('check')}</span></div></div>`});}
 html+=rows.sort((a,b)=>a.start-b.start).map(r=>r.html).join('');
 if(!d.blocks.length)html+='<div class="compact-empty" aria-label="No blocks planned">—</div>';
 $('minimalPlan').innerHTML=html;
 $('minimalPlan').parentElement.scrollTop=scroll;
 if(currentFocus)$('minimalPlan').querySelector(`[data-mini-block="${currentFocus}"]`)?.focus({preventScroll:true});
 const planned=programDurationMs(d);
 minimalSetText('minimalPlanTotal',duration(planned));
 $('minimalPlanDetails').title=`${duration(planned)} program, including ${duration(programBreakMs(d))} breaks. Open full plan.`;
}
function renderMinimalTimerState(){
 if(!$('minimalToggle'))return;
 window.MetronGoals?.renderDirection();
 const b=getSelected(),running=runningFor(b),next=b?.done?nextUnfinished():null,past=currentDate!==dateKey();
 const label=!b?'Add a block':b.done?(next?(past?'Select next':next.type==='break'?'Next break':'Next focus'):'Add time'):running?'Pause':b.remainingMs<b.minutes*60000?'Resume':b.type==='break'?'Start break':b.type==='admin'?'Start block':'Start focus';
 const glyph=!b||b.done&&!next?'plus':running?'pause':b?.done?'chevron-right':'play';
 if($('minimalToggleIcon').dataset.glyph!==glyph){$('minimalToggleIcon').innerHTML=icon(glyph);$('minimalToggleIcon').dataset.glyph=glyph;}
 minimalSetText('minimalToggleText',label);
 $('minimalToggle').disabled=!!b&&!b.done&&past&&!running;
 $('minimalToggle').title=$('minimalToggle').disabled?'Timers run on today’s plan. Use the date picker to return to today.':`${label}${b&&!b.done?' · '+b.title:''}`;
 $('minimalToggle').setAttribute('aria-label',$('minimalToggle').title);
 $('minimalReset').disabled=!b;
 $('minimalFinish').disabled=!b||b.done;
 $('minimalEditBlock').disabled=!b;
 $('minimalExpand').disabled=!b;
 minimalSetText('minimalBlockName',b?.title||'No blocks planned');
 minimalSetText('minimalBlockMinutes',b?blockProgramLabel(getDay(),b):'');
 $('minimalEditBlock').querySelector('.block-label-dot').hidden=!b;
 $('minimalEditBlock').title=b?`Edit ${b.title} · ${b.minutes} minutes`:'Add a block to begin';
 const type=b?.type||'planning';
 if($('minimalBlockIcon').dataset.type!==type){$('minimalBlockIcon').innerHTML=icon(minimalGlyph(type));$('minimalBlockIcon').dataset.type=type;}
 minimalSetText('minimalClockLabel',b&&!FOCUS_TYPES.has(b.type)?TYPE_LABELS[b.type].toUpperCase():'FOCUS');
 minimalSetText('minimalState',!b?'Ready when you are':b.done?'Block complete':running?(b.type==='break'?'Resting':'In progress'):b.remainingMs<b.minutes*60000?'Paused':'Ready');
 minimalSetText('minimalPhoneText',b?.type==='break'?'Keep this break phone-free.':'Do not check your phone!');
 updateMinimalTime();
}
function updateMinimalTime(){
 window.MetronPace?.tick();
 if(!$('minimalDigits'))return;
 document.body.classList.toggle('minimal-show-running-link',!!state.entryTimer||!!state.timer&&state.timer.date!==currentDate);
 const d=getDay(),b=getSelected(),ms=b?remaining(b):0,total=showingUpTime(d,currentDate),focus=focusTime(d,currentDate),guide=timeGuideMs(d,currentDate);
 minimalSetText('minimalDigits',clock(ms));
 const blockPct=b?(b.done?100:Math.max(0,Math.min(100,(1-ms/(b.minutes*60000))*100))):0;
 $('minimalRingFill').style.strokeDashoffset=String(100-blockPct);
 $('minimalRing').setAttribute('aria-valuenow',String(Math.round(blockPct*10)/10));
 $('minimalRing').setAttribute('aria-valuetext',b?`${clock(ms)} remaining in ${b.title}`:'No block selected');
 minimalSetText('minimalShowup',duration(total));
 // Floor to hundredths: this never presents 59m 59s as a full completed hour.
 const hours=Math.floor(focus/36000)/100;
 minimalSetText('minimalFocusHours',focus>0&&hours===0?'<0.01':hours.toLocaleString('en-GB',{maximumFractionDigits:2}));
 $('minimalFocusHours').parentElement.title=duration(focus)+' of focused work. Breaks and admin excluded.';
 const exact=total/guide*100,pct=percentOf(total,guide),number=exact>0&&exact<1?'<1':String(Math.floor(exact));
 if($('minimalPercent').dataset.number!==number){$('minimalPercent').innerHTML=escapeHtml(number)+'<span class="stat-unit">%</span>';$('minimalPercent').dataset.number=number;}
 $('minimalDayFill').style.width=pct+'%';
 $('minimalDayBar').setAttribute('aria-valuenow',String(Math.round(pct*10)/10));
 $('minimalDayBar').setAttribute('aria-valuetext',`${duration(total)} recorded toward ${duration(guide)}. ${Math.floor(exact)} percent. This is time, not task completion.`);
 minimalSetText('minimalGuideLabel','of '+duration(guide));
 $('minimalEditGuide').title=`${d.timeGoalMinutes===null?'Plan-linked':'Custom'} daily time guide: ${duration(guide)}. Click to change.`;
 // Editing dates at midnight must also disable an unstarted/paused timer immediately.
 if(b&&!b.done)$('minimalToggle').disabled=currentDate!==dateKey()&&!runningFor(b);
}
function renderMinimalHome(){renderMinimalPlan();renderMinimalTimerState();window.Metron?.refresh();window.MetronAI?.changed();}
function bindMinimalHome(){
 $('minimalAdd').addEventListener('click',()=>openBlock());
 $('minimalLibrary').addEventListener('click',openLibrary);
 $('minimalPlanDetails').addEventListener('click',()=>setView('plan'));
 $('minimalPlan').addEventListener('click',event=>{
  const entry=event.target.closest('[data-mini-entry]');if(entry){openEntry(!hasCheckIn(currentDate)&&currentDate===dateKey());return;}
  const button=event.target.closest('[data-mini-block]');if(button)selectBlock(button.dataset.miniBlock);
 });
 $('minimalToggle').addEventListener('click',()=>{
  const b=getSelected();if(b?.done&&!nextUnfinished()){openBlock();return;}toggleTimer();
 });
 $('minimalReset').addEventListener('click',restartBlock);
 $('minimalFinish').addEventListener('click',()=>{const b=getSelected();if(b&&!b.done)completeBlock(b.id);});
 $('minimalEditBlock').addEventListener('click',()=>{const b=getSelected();if(b)openBlock(b.id);});
 $('minimalExpand').addEventListener('click',toggleFocus);
 $('minimalEditGuide').addEventListener('click',openTimeGuide);
 $('minimalTimeInfo').addEventListener('click',()=>$('minimalInfoDialog').showModal());
 $('minimalInfoLog').addEventListener('click',()=>{$('minimalInfoDialog').close();openTimeLog();});
 $('minimalInfoGuide').addEventListener('click',()=>{$('minimalInfoDialog').close();openTimeGuide();});
 $('minimalInfoClose').addEventListener('click',()=>$('minimalInfoDialog').close());
 for(const id of ['minimalGoalDialog','minimalInfoDialog'])$(id).addEventListener('click',event=>{
  const dialog=$(id);if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();
  if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();
 });
 document.addEventListener('keydown',event=>{
  if(currentView!=='daily'||document.querySelector('dialog[open]')||document.body.classList.contains('sidebar-open'))return;
  if(event.code==='Space'&&!event.repeat&&!event.target.closest('button,input,textarea,select,summary,a,[contenteditable="true"]')){event.preventDefault();if(!$('minimalToggle').disabled)$('minimalToggle').click();}
 });
 // All six views are real tabs. Arrow keys follow their visual order.
 MINIMAL_VIEWS.forEach(([view,tabId],i)=>$(tabId).addEventListener('keydown',event=>{
  if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  event.preventDefault();
  const visible=MINIMAL_VIEWS.filter(x=>!$(x[1]).hidden),idx=visible.findIndex(x=>x[1]===tabId);
  const j=event.key==='Home'?0:event.key==='End'?visible.length-1:(idx+(['ArrowRight','ArrowDown'].includes(event.key)?1:visible.length-1))%visible.length;
  const [nextView,nextTab]=visible[j];setView(nextView);$(nextTab).focus();
 }));
 $('designFocusDialog').addEventListener('close',()=>{if(currentView==='daily')$('minimalExpand').focus({preventScroll:true});});
 updateDesignNavigation(currentView);
}


// Bind persistent UI once. Lists use delegated events so edits never leave stale handlers.
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
$('homeLink').addEventListener('click',e=>{e.preventDefault();if(document.body.classList.contains('focus-mode'))toggleFocus();setView('daily');setDate(dateKey());});
$('dailyTab').addEventListener('click',()=>setView('daily'));$('weeklyTab').addEventListener('click',()=>{weekStart=monday(currentDate);setView('weekly');});
// Arrow-key handling for all three tabs is installed by bindHabits().
$('datePicker').addEventListener('change',e=>{if(validDate(e.target.value))setDate(e.target.value);});$('prevDay').addEventListener('click',()=>setDate(shiftDate(currentDate,-1)));$('nextDay').addEventListener('click',()=>setDate(shiftDate(currentDate,1)));$('todayButton').addEventListener('click',()=>setDate(dateKey()));
for(const [id,key]of [['deliverable','deliverable'],['thesisSection','section'],['doneMeans','doneMeans'],['progressNote','progress'],['blockerNote','blocker'],['nextAction','nextAction']])$(id).addEventListener('input',e=>{getDay()[key]=e.target.value;if(key==='deliverable'){if(!e.target.value.trim())getDay().deliverableDone=false;updateDeliverableStatus();$('carryNote').hidden=!carryAction||!!e.target.value.trim();}save();});
$('deliverableDone').addEventListener('change',e=>{if(e.target.checked&&!getDay().deliverable.trim()){e.target.checked=false;$('deliverable').focus();toast('Name your deliverable before marking it finished.');return;}getDay().deliverableDone=e.target.checked;save();updateDeliverableStatus();updateSageMetrics();if(e.target.checked)toast('One finished piece in the project.');});
$('useCarry').addEventListener('click',()=>{getDay().deliverable=carryAction.slice(0,600);save();renderDaily();});
$('blockList').addEventListener('click',e=>{const button=e.target.closest('button[data-action]'),row=button?.closest('[data-id]');if(!row)return;const id=row.dataset.id;if(button.dataset.action==='select'){expandedBlockId=expandedBlockId===id?null:id;selectBlock(id);}else if(button.dataset.action==='start'){expandedBlockId=id;selectBlock(id);toggleTimer();}else if(button.dataset.action==='edit')openBlock(id);else completeBlock(id);});
$('addBlock').addEventListener('click',()=>openBlock());$('blockForm').addEventListener('submit',saveBlock);for(const id of ['closeBlockDialog','cancelBlock'])$(id).addEventListener('click',()=>$('blockDialog').close());$('deleteBlock').addEventListener('click',deleteEditedBlock);$('moveBlockUp').addEventListener('click',()=>{pendingMove--;updateMoveTools();});$('moveBlockDown').addEventListener('click',()=>{pendingMove++;updateMoveTools();});
$('saveTemplate').addEventListener('click',()=>{state.template=getDay().blocks.map(({title,type,minutes,output,entryAction})=>({title,type,minutes,output,entryAction}));save();toast('Default plan saved for new days. Existing days are unchanged.');});
$('timerToggle').addEventListener('click',toggleTimer);$('resetTimer').addEventListener('click',restartBlock);$('completeTimer').addEventListener('click',()=>{const b=getSelected();if(b)completeBlock(b.id);});$('focusViewButton').addEventListener('click',toggleFocus);$('runningPill').addEventListener('click',()=>{if(state.entryTimer){currentDate=state.entryTimer.date;setView('daily');openEntry(false);return;}if(!state.timer)return;currentDate=state.timer.date;getDay().selectedId=state.timer.blockId;weekStart=monday(currentDate);setView('daily');renderDaily();});
$('parkForm').addEventListener('submit',e=>{e.preventDefault();const text=$('parkInput').value.trim();if(!text)return;if(state.parking.length>=1000){toast('The parking lot is full. Remove an idea before adding another.');return;}state.parking.push({id:uid(),text,tag:captureTag,createdAt:Date.now()});$('parkInput').value='';state.ui.captureDraft='';save();renderParking();toast('Parked. Return to today’s deliverable.');});
$('parkList').addEventListener('click',async e=>{const button=e.target.closest('[data-park-id]');if(!button)return;const p=state.parking.find(x=>x.id===button.dataset.parkId);if(!p)return;const ok=await confirmAction('Remove this idea?',p.text,'Remove');if(ok){state.parking=state.parking.filter(x=>x.id!==p.id);save();renderParking();}});
for(const [id,key]of [['weekGoal','goal'],['weekReflection','reflection'],['weekChange','change'],['weekNext','next']])$(id).addEventListener('input',e=>{getWeek()[key]=e.target.value;save();});
$('prevWeek').addEventListener('click',()=>{weekStart=shiftDate(weekStart,-7);renderWeekly();});$('nextWeek').addEventListener('click',()=>{weekStart=shiftDate(weekStart,7);renderWeekly();});$('thisWeek').addEventListener('click',()=>{weekStart=monday(dateKey());renderWeekly();});$('weekRows').addEventListener('click',e=>{const b=e.target.closest('[data-date]');if(b){setDate(b.dataset.date);setView('daily');window.scrollTo({top:0,behavior:'smooth'});}});
$('dataButton').addEventListener('click',()=>$('dataDialog').showModal());$('closeDataDialog').addEventListener('click',()=>$('dataDialog').close());$('exportData').addEventListener('click',async()=>{if(await window.MetronBackupUI?.plain())exportWorkspace();});$('importData').addEventListener('click',()=>$('importFile').click());$('importFile').addEventListener('change',importWorkspace);$('clearData').addEventListener('click',clearWorkspace);
for(const id of ['blockDialog','dataDialog'])$(id).addEventListener('click',e=>{if(e.target===$(id)){const r=$(id).getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$(id).close();}});
document.addEventListener('keydown',e=>{if(document.querySelector('dialog[open]'))return;if(e.key==='Escape'&&document.body.classList.contains('focus-mode')){e.preventDefault();toggleFocus();return;}if(e.code==='Space'&&document.body.classList.contains('focus-mode')&&!e.target.closest('input,textarea,select,[contenteditable="true"]')){e.preventDefault();if(!e.repeat)toggleTimer();}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick();});

bindHabits();bindUpgrades();bindDesignFive();bindSage();bindRefinements();getDay();bindMinimalHome();bindSessionSound();const recovered=settleTimer();settleEntry();saveGoalDay(dateKey(),true);renderDaily();setInterval(tick,1000);if(loadWarning)setTimeout(()=>toast(loadWarning),300);else if(recovered)setTimeout(()=>toast(`Completed while away: ${recovered.title}`),300);else if(activeAlarmInfo()&&state.ui.endSoundEnabled)setTimeout(()=>toast('Timer restored. Click once in the page to enable its end chime.'),300);

// Cross-device replacements use the existing normalizer and renderers. Drafts
// remain local until explicitly saved; a remote read never closes an active editor.
ThesisCloud.attach({
 notify:toast,
 canApply:()=>!systemDirty&&!window.MetronGoals?.hasDraft?.()&&!window.MetronCompletionFeedback?.hasDraft?.()&&!window.MetronBreakControls?.hasDraft?.()&&!window.MetronFocusReturn?.hasDraft?.()&&!document.querySelector('dialog[open]:not(#completionFeedbackDialog):not(#designFocusDialog):not(#readinessDialog):not(#breakReasonDialog):not(#focusReturnDialog)')&&!document.activeElement?.closest('input,textarea,select,[contenteditable="true"]'),
 lock:()=>{window.MetronWeekPlan?.lock?.();window.MetronPace?.lock?.();cancelScheduledEndSound();clearSessionNotice();window.Metron?.lock();window.MetronAI?.lock();window.MetronCompletionFeedback?.lock();window.MetronBreakControls?.lock();window.MetronFocusReturn?.lock();window.MetronActivity?.changed();},
 apply:raw=>{
  const localAlarm=activeAlarmInfo();
  const updated=raw?normalizeState(raw):freshState();
  window.MetronCompletionFeedback?.lock();
  window.MetronBreakControls?.lock();
  window.MetronFocusReturn?.lock();
  for(const dialog of document.querySelectorAll('dialog[open]'))if(dialog.id!=='cloudDialog')dialog.close();
  window.MetronWeekPlan?.lock?.();window.MetronPace?.lock?.();state=updated;saveBlocked=false;recoveryRaw='';entryContext=null;editId=null;expandedBlockId=null;
  const newAlarm=activeAlarmInfo();remoteAlarmTimer=!!newAlarm&&localAlarm?.key!==newAlarm.key;
  if(!newAlarm)clearSessionNotice();
  if(historyFullFor(currentDate)){
   currentDate=availableDate(currentDate);calendarMonth=currentDate.slice(0,7)+'-01';weekStart=monday(currentDate);
  }
  getDay();
  if(currentView==='weekly')renderWeekly();else if(currentView==='system')renderSystem();else renderDaily();
  renderTimer();tickEntryUI();renderWorkspaceNotice();syncSessionAlarm();renderSoundControls();window.MetronGoals?.changed();window.Metron?.refresh();window.MetronFriends?.changed();window.MetronCompletionFeedback?.changed();window.MetronBreakControls?.changed();window.MetronFocusReturn?.changed();window.MetronActivity?.changed();
  return state;
 }
});
