/* Metron Planner Engine 1.1.1 — deterministic, local, dependency-free.
   Heuristics, NOT a clinical model, LLM, or causal inference system.
   Raw confirmed feedback is the source of truth; all scores are recomputed.
   See docs/PLANNER.md for weights, thresholds, matching and limitations. */
(function(root){
 'use strict';
 const D=typeof module!=='undefined'&&module.exports?require('./metron-core.js'):root.MetronCore;
 const VERSION='1.1.1';
 const CFG=Object.freeze({halfLifeDays:28,retentionDays:180,prior:4,minDays:3,minN:4,minEffective:2.5,minContrast:.25,maxRatings:2000,maxExperiments:100,grid:15,sequenceWindow:120});
 const CATS=['work','relax','cooking','exercise','life','other'];
 const KINDS={work:'Work / study',gym:'Gym / strength',running:'Running',tennis:'Tennis',football:'Football',walking:'Walking',yoga:'Yoga / mobility',music:'Music / practice',creative:'Creative hobby',reading:'Leisure reading',social:'Friends / family',care:'Caregiving',commute:'Commute',chores:'Housework',meals:'Cooking / meals',relax:'Relaxation',other:'Other'};
 const CATALOG=[
  ['gym','Gym / strength','exercise',60,1080],['running','Running','exercise',30,1050],['tennis','Tennis','exercise',60,1080],['football','Football','exercise',90,1110],['walking','Walking','exercise',30,1020],['yoga','Yoga / mobility','exercise',30,480],
  ['music','Play music','other',45,1140],['creative','Creative hobby','other',60,1140],['reading','Leisure reading','relax',30,1230],['social','Friends / family','life',60,1110],['care','Caregiving','life',60,1020],['commute','Commute','life',30,510],['chores','Housework','life',30,1050],['meals','Cooking / meals','cooking',45,750],['relax','Relaxation','relax',60,1200]
 ].map(([kind,title,category,duration,preferred])=>({kind,title,category,duration,preferred,days:[0,1,2,3,4,5,6],fixed:false}));
 const TAGS={
  positive:[['focused','Focused'],['energized','Energized'],['clear','Clear next step'],['enjoyed','Enjoyed it'],['recovered','Felt restored'],['good_timing','Good timing'],['good_length','Right length'],['supported','Good company / support'],['other','Something else']],
  neutral:[['steady','Steady / ordinary'],['mixed','Mixed session'],['some_distraction','Some distraction'],['enough_energy','Enough energy'],['other','Something else']],
  negative:[['tired','Tired'],['distracted','Distracted'],['unclear','Unclear next step'],['too_long','Too long'],['rushed','Rushed'],['interrupted','Interrupted'],['uncomfortable','Uncomfortable'],['hungry','Hungry'],['stressed','Stressed'],['other','Something else']]
 };
 const ALL_TAGS=new Set(Object.values(TAGS).flat().map(x=>x[0]));
 const PRESETS={weekday:{label:'Standard weekday',dayStart:420,dayEnd:1320,workStart:540,workEnd:1020,workMinutes:420,workDays:[1,2,3,4,5]},flexible:{label:'Flexible / part-time',dayStart:480,dayEnd:1320,workStart:570,workEnd:1020,workMinutes:240,workDays:[1,2,3,4,5]},study:{label:'Study day',dayStart:480,dayEnd:1320,workStart:600,workEnd:1020,workMinutes:180,workDays:[1,2,3,4,5]},evening:{label:'Evening shift',dayStart:600,dayEnd:1439,workStart:960,workEnd:1320,workMinutes:300,workDays:[1,2,3,4,5]}};
 const BINS=['early','morning','afternoon','evening'];
 const BIN_LABELS={early:'before 09:00',morning:'09:00–12:00',afternoon:'12:00–17:00',evening:'after 17:00'};
 const WEEK=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
 const txt=(x,n=120)=>typeof x==='string'?x.trim().slice(0,n):'';
 const num=(x,min,max,fallback)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max?x:fallback;
 const int=(x,min,max,fallback)=>Number.isInteger(x)&&x>=min&&x<=max?x:fallback;
 const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(x)?x:'';
 const dayOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&x>='1900-01-01'&&x<='2200-12-31'&&!isNaN(Date.parse(x+'T12:00:00Z'))&&new Date(x+'T12:00:00Z').toISOString().slice(0,10)===x;
 const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
 const age=(date,now=today())=>(Date.parse(now+'T12:00:00Z')-Date.parse(date+'T12:00:00Z'))/86400000;
 const weekday=date=>new Date(date+'T12:00:00Z').getUTCDay();
 const bin=t=>t<540?'early':t<720?'morning':t<1020?'afternoon':'evening';
 const lengthBin=m=>m<=30?'short':m<=60?'medium':'long';
 const rhythmLabel=r=>r?.id==='custom'?`${r.work}/${r.rest}`:r?.id||'continuous';
 const cleanDays=x=>Array.isArray(x)?[...new Set(x.filter(v=>Number.isInteger(v)&&v>=0&&v<=6))].sort():[1,2,3,4,5];
 function normalRhythm(r){
  const known={continuous:[120,0],pomodoro:[25,5],balanced:[50,10],gentle:[15,5],deep:[90,15]};
  if(r?.id==='progressive'){
   return {id:'progressive',...D.progressiveSettings(r)};
  }
  const k=Object.hasOwn(known,r?.id)?r.id:r?.id==='custom'?'custom':'balanced';
  return k==='custom'?{id:k,work:int(r.work,1,180,25),rest:int(r.rest,1,60,5),long:int(r.long,1,60,15),every:int(r.every,2,12,4)}:{id:k};
 }
 function rhythmTimes(r){r=normalRhythm(r);const m={continuous:[720,0],pomodoro:[25,5],balanced:[50,10],gentle:[15,5],deep:[90,15]};return ['custom','progressive'].includes(r.id)?[r.work,r.rest]:m[r.id];}
 function focusMinutes(a){
  if(a.category!=='work')return 0;
  const r=normalRhythm(a.rhythm);
  if(r.id==='progressive'){
   const parts=D.segments({id:'budget',category:'work',start:0,duration:a.duration,rhythm:r});
   return parts.reduce((sum,s)=>sum+(s.type==='break'?0:s.minutes),0);
  }
  const [w,b]=rhythmTimes(r);if(!b)return a.duration;
  let at=0,total=0,round=0;
  while(at<a.duration){
   const n=Math.min(w,a.duration-at);total+=n;at+=n;round++;
   if(at>=a.duration)break;
   const br=r.id==='pomodoro'&&round%4===0?15:r.id==='custom'&&round%r.every===0?r.long:b;
   at+=Math.min(br,a.duration-at);
  }
  return total;
 }
 // A work budget includes its breaks. Grouped activities already contain theirs;
 // legacy timer breaks are separate rows and belong to the immediately preceding
 // work chain, including a final break. Free gaps and personal rest do not count.
 function workAccounting(activities=[]){
  const rows=(Array.isArray(activities)?activities:[]).filter(a=>a&&Number.isInteger(a.start)&&Number.isInteger(a.duration)&&a.duration>0&&a.duration<=720).slice().sort((a,b)=>a.start-b.start);
  let workMinutes=0,focused=0,standaloneBreakMinutes=0,workEnd=null;
  const standaloneBreakIds=[];
  for(const a of rows){
   if(a.category==='work'){
    workMinutes+=a.duration;focused+=focusMinutes(a);workEnd=a.start+a.duration;
   }else if(a.group!==true&&a.category==='relax'&&a.workType==='break'&&a.start===workEnd){
    workMinutes+=a.duration;standaloneBreakMinutes+=a.duration;workEnd=a.start+a.duration;
    if(typeof a.id==='string')standaloneBreakIds.push(a.id);
   }else workEnd=null;
  }
  return {workMinutes,focusMinutes:focused,breakMinutes:workMinutes-focused,standaloneBreakMinutes,standaloneBreakIds};
 }
 function workBudget(profile,date,occupied=[],plan=[]){
  const p=normalProfile(profile),kept=workAccounting(occupied),added=workAccounting(plan);
  // The budget is for the whole date. The work window only constrains new rows;
  // moving that window must not make existing work disappear from the budget.
  const targetMinutes=dayOK(date)&&p.workDays.includes(weekday(date))?p.workMinutes:0,totalMinutes=kept.workMinutes+added.workMinutes;
  return {targetMinutes,keptMinutes:kept.workMinutes,newMinutes:added.workMinutes,totalMinutes,shortfallMinutes:Math.max(0,targetMinutes-totalMinutes),keptFocusMinutes:kept.focusMinutes,newFocusMinutes:added.focusMinutes,focusMinutes:kept.focusMinutes+added.focusMinutes,keptBreakMinutes:kept.breakMinutes,newBreakMinutes:added.breakMinutes,breakMinutes:kept.breakMinutes+added.breakMinutes,keptStandaloneBreakMinutes:kept.standaloneBreakMinutes};
 }
 function normalProfile(raw={}){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))raw={};
  const p=Object.hasOwn(PRESETS,raw.preset)?raw.preset:'weekday',base=PRESETS[p];
  const dayStart=int(raw.dayStart,0,1438,base.dayStart),dayEnd=int(raw.dayEnd,dayStart+1,1440,Math.max(base.dayEnd,dayStart+1));
  const workStart=int(raw.workStart,dayStart,dayEnd-1,Math.max(dayStart,Math.min(base.workStart,dayEnd-1))),workEnd=int(raw.workEnd,workStart+1,dayEnd,Math.min(dayEnd,Math.max(base.workEnd,workStart+1)));
  const activities=[];const seen=new Set();
  for(const a of Array.isArray(raw.activities)?raw.activities.slice(0,20):[]){const aid=id(a?.id||a?.kind);if(!a||!aid||seen.has(aid))continue;seen.add(aid);activities.push({id:aid,kind:Object.hasOwn(KINDS,a.kind)?a.kind:'other',title:txt(a.title)||'My activity',category:CATS.includes(a.category)?a.category:'other',duration:int(a.duration,5,480,45),preferred:int(a.preferred,0,1439,1080),days:cleanDays(a.days??[0,1,2,3,4,5,6]),fixed:a.fixed===true});}
  return {version:1,configured:raw.configured===true,preset:p,dayStart,dayEnd,workStart,workEnd,workMinutes:int(raw.workMinutes,0,720,base.workMinutes),workDays:cleanDays(raw.workDays??base.workDays),rhythm:normalRhythm(raw.rhythm),activities,notes:txt(raw.notes,1000)};
 }
 function context(raw){
  if(!raw||!CATS.includes(raw.category)||!['timer','confirmed'].includes(raw.basis))return null;
  const start=int(raw.start,0,1439,null),duration=num(raw.duration,1,1440,null);if(start===null||duration===null||start+duration>1440)return null;
  const prev=raw.previous&&Object.hasOwn(KINDS,raw.previous.kind)&&CATS.includes(raw.previous.category)&&num(raw.previous.gap,0,CFG.sequenceWindow,null)!==null?{kind:raw.previous.kind,category:raw.previous.category,gap:raw.previous.gap,id:id(raw.previous.id),basis:['timer','confirmed'].includes(raw.previous.basis)?raw.previous.basis:'confirmed'}:null;
  return {category:raw.category,kind:Object.hasOwn(KINDS,raw.kind)?raw.kind:raw.category==='work'?'work':'other',start,duration,focusLength:num(raw.focusLength,1,720,duration),breakLength:num(raw.breakLength,0,60,0),rhythm:txt(raw.rhythm,40)||'continuous',basis:raw.basis,previous:prev,previousKnown:raw.previousKnown===true,experimentId:id(raw.experimentId),targetId:id(raw.targetId)};
 }
 function normalFeedback(r){
  if(!r||!id(r.id)||!dayOK(r.date)||![-1,0,1].includes(r.rating)||!['activity','interval','day'].includes(r.scope)||!id(r.targetId))return null;
  const c=r.scope==='day'?null:context(r.context);if(r.scope!=='day'&&!c&&!(r.scope==='interval'&&r.context===null))return null;
  return {id:r.id,date:r.date,scope:r.scope,targetId:r.targetId,parentId:id(r.parentId)||r.targetId,title:txt(r.title),rating:r.rating,tags:[...new Set((Array.isArray(r.tags)?r.tags:[]).filter(x=>ALL_TAGS.has(x)))].slice(0,6),note:txt(r.note,1000),context:c,updatedAt:num(r.updatedAt,0,1e15,Date.now())};
 }
 function normalize(raw={},now=today()){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))raw={};
  const byKey=new Map();for(const item of Array.isArray(raw.feedback)?raw.feedback.slice(-CFG.maxRatings):[]){const r=normalFeedback(item);if(!r||age(r.date,now)<0||age(r.date,now)>CFG.retentionDays)continue;const key=r.date+'|'+r.scope+'|'+r.targetId;if(!byKey.has(key)||byKey.get(key).updatedAt<=r.updatedAt)byKey.set(key,r);}
  const experiments=(Array.isArray(raw.experiments)?raw.experiments:[]).slice(-CFG.maxExperiments).filter(e=>e&&id(e.id)&&dayOK(e.createdOn)&&age(e.createdOn,now)<=CFG.retentionDays).map(e=>({id:e.id,feature:txt(e.feature,120),title:txt(e.title,180),createdOn:e.createdOn,status:['active','kept','stopped'].includes(e.status)?e.status:'active',baselineIds:(Array.isArray(e.baselineIds)?e.baselineIds:[]).map(id).filter(Boolean).slice(0,500),assignments:(Array.isArray(e.assignments)?e.assignments:[]).filter(a=>a&&dayOK(a.date)&&id(a.targetId)).slice(0,100).map(a=>({date:a.date,targetId:a.targetId})),note:txt(e.note,300)}));
  return {version:1,engineVersion:VERSION,profile:normalProfile(raw.profile),consent:{enabled:raw.consent?.enabled===true,updatedAt:num(raw.consent?.updatedAt,0,1e15,0),noticeVersion:1},feedback:[...new Map([...byKey.values()].sort((a,b)=>a.updatedAt-b.updatedAt).map(r=>[r.id,r])).values()].sort((a,b)=>a.date.localeCompare(b.date)),experiments,dismissed:(Array.isArray(raw.dismissed)?raw.dismissed:[]).map(x=>txt(x,120)).slice(-100)};
 }
 function upsert(history,r,now=today()){
  if(history.consent?.enabled!==true)throw Error('Enable optional learning before saving feedback.');
  r=normalFeedback(r);if(!r||age(r.date,now)<0)throw Error('Feedback must describe an activity that happened, not a future plan.');if(age(r.date,now)>CFG.retentionDays)throw Error('Choose an activity from the past 180 days. Older feedback is outside the learning window.');
  const next=normalize(history,now);next.feedback=next.feedback.filter(x=>x.id!==r.id&&!(x.date===r.date&&x.scope===r.scope&&x.targetId===r.targetId));next.feedback.push(r);next.feedback=next.feedback.slice(-CFG.maxRatings);return next;
 }
 function observations(history,now=today()){
  if(!history?.consent?.enabled)return [];
  // A required check-in can lack observed timing (for example manual Done).
  // Keep the rating, but do not invent timing or use it in timing comparisons.
  const raw=normalize(history,now).feedback.filter(r=>r.scope!=='day'&&r.context);
  // Prefer interval ratings over a whole-activity rating: never duplicate the same experience.
  const detailed=new Set(raw.filter(r=>r.scope==='interval').map(r=>r.date+'|'+r.parentId));
  const selected=raw.filter(r=>r.scope==='interval'||!detailed.has(r.date+'|'+r.targetId));
  const macro=new Map(),days=new Map();for(const r of selected){const k=r.date+'|'+r.parentId;macro.set(k,(macro.get(k)||0)+1);const d=r.date+'|'+r.context.category;if(!days.has(d))days.set(d,new Set());days.get(d).add(r.parentId);}
  return selected.map(r=>({...r,timeBin:bin(r.context.start),weekday:weekday(r.date),lengthBin:lengthBin(r.context.focusLength),w:Math.pow(2,-Math.max(0,age(r.date,now))/CFG.halfLifeDays)/macro.get(r.date+'|'+r.parentId)*Math.min(1,2/days.get(r.date+'|'+r.context.category).size)}));
 }
 function summary(rows){let sw=0,sw2=0,sy=0;for(const r of rows){sw+=r.w;sw2+=r.w*r.w;sy+=r.w*r.rating;}return {n:rows.length,days:new Set(rows.map(r=>r.date)).size,weight:sw,effective:sw2?sw*sw/sw2:0,mean:sw?sy/sw:0,shrunk:sy/(sw+CFG.prior)};}
 function sufficient(s){return s.n>=CFG.minN&&s.days>=CFG.minDays&&s.effective>=CFG.minEffective&&s.weight>=1.25;}
 function contrast(a,b){const sa=summary(a),sb=summary(b);const delta=sa.mean-sb.mean;return {a:sa,b:sb,delta,supported:sufficient(sa)&&sufficient(sb)&&Math.abs(delta)>=CFG.minContrast};}
 function reasonCounts(rows){const counts={};for(const r of rows)for(const t of r.tags)counts[t]=(counts[t]||0)+r.w;return Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([key])=>key);}
 function analyze(history,now=today()){
  const rows=observations(history,now),insights=[];
  function add(feature,label,a,b,meta={}){const c=contrast(a,b);if(!c.supported||c.delta>=0||history.dismissed?.includes(feature))return;insights.push({feature,label,...c,...meta,tags:reasonCounts(a),baselineIds:a.map(r=>r.id),evidence:`${c.a.n} ratings on ${c.a.days} days vs ${c.b.n} on ${c.b.days} days`,strength:Math.abs(c.delta)*Math.min(c.a.weight,c.b.weight)/(CFG.prior+Math.min(c.a.weight,c.b.weight)),status:'Tentative pattern'});}
  const work=rows.filter(r=>r.context.category==='work');
  for(const t of BINS)add('time:'+t,`Work feels harder ${BIN_LABELS[t]}`,work.filter(r=>r.timeBin===t),work.filter(r=>r.timeBin!==t),{kind:'time',value:t});
  for(let d=0;d<7;d++)add('weekday:'+d,`${WEEK[d]} work gets lower ratings`,work.filter(r=>r.weekday===d),work.filter(r=>r.weekday!==d),{kind:'weekday',value:d});
  for(const l of ['medium','long'])add('length:'+l,`${l==='long'?'Long':'Medium-length'} focus rounds get lower ratings`,work.filter(r=>r.lengthBin===l),work.filter(r=>r.lengthBin!==l&&r.context.focusLength<(l==='long'?60:30)),{kind:'length',value:l});
  // Compare work-after-X only to known sequences at the same time-of-day bins.
  const sequenceKinds=new Set(rows.filter(r=>r.context.previous).map(r=>r.context.previous.kind));
  for(const target of CATS)for(const prev of sequenceKinds){
   const eligible=rows.filter(r=>r.context.category===target&&r.context.previousKnown);
   const exposed=eligible.filter(r=>r.context.previous?.kind===prev);
   const controls=eligible.filter(r=>r.context.previous?.kind!==prev);
   const [a,b]=matchedSequence(exposed,controls);
   add(`sequence:${prev}:${target}`,`${target==='work'?'Work':target[0].toUpperCase()+target.slice(1)} after ${KINDS[prev].toLowerCase()} gets lower ratings`,a,b,{kind:'sequence',value:prev,target,matched:true});
  }
  insights.sort((a,b)=>b.strength-a.strength);
  return {version:VERSION,ratings:rows.length,days:new Set(rows.map(r=>r.date)).size,coverage:rows.length?'Only rated, confirmed activity is analysed. Unrated sessions are not treated as failures.':'No confirmed feedback yet.',insights:insights.slice(0,8),rows};
 }
 // Match sequence comparisons by time bin both for explanations and slot scoring.
 function matchedSequence(exposed,controls){
  const common=new Set(BINS.filter(b=>exposed.some(r=>r.timeBin===b)&&controls.some(r=>r.timeBin===b)));
  const a=exposed.filter(r=>common.has(r.timeBin));let b=controls.filter(r=>common.has(r.timeBin));
  const sa=summary(a),sb=summary(b);
  if(sa.weight&&sb.weight){const wa={},wb={};for(const r of a)wa[r.timeBin]=(wa[r.timeBin]||0)+r.w;for(const r of b)wb[r.timeBin]=(wb[r.timeBin]||0)+r.w;b=b.map(r=>({...r,w:r.w*(wa[r.timeBin]/sa.weight)/(wb[r.timeBin]/sb.weight)}));}
  return [a,b];
 }
 function prediction(context,rows){
  const base=rows.filter(r=>r.context.category===context.category);if(!base.length)return 0;let score=0,weights=0;
  const features=[[.4,r=>r.timeBin===bin(context.start)],[.15,r=>r.weekday===context.weekday],[.15,r=>r.lengthBin===lengthBin(context.focusLength)]];
  for(const [w,test] of features){const a=base.filter(test),b=base.filter(r=>!test(r));const c=contrast(a,b);if(c.supported){score+=w*(c.a.shrunk-c.b.shrunk);weights+=w;}}
  if(context.previousKnown){const known=base.filter(r=>r.context.previousKnown),[a,b]=matchedSequence(known.filter(r=>r.context.previous?.kind===context.previous?.kind),known.filter(r=>r.context.previous?.kind!==context.previous?.kind));const c=contrast(a,b);if(c.supported){score+=.3*(c.a.shrunk-c.b.shrunk);weights+=.3;}}
  return weights?Math.max(-1,Math.min(1,score)):0;
 }
 function overlaps(a,b){return a.start<b.start+b.duration&&a.start+a.duration>b.start;}
 function validatePlan(plan,occupied=[],bounds={dayStart:0,dayEnd:1440}){
  const issues=[];if(plan.length+occupied.length>40)issues.push('A day supports at most 40 activities.');
  for(let i=0;i<plan.length;i++){const a=plan[i];if(!a.title||!CATS.includes(a.category)||!Number.isInteger(a.start)||!Number.isInteger(a.duration)||a.duration<1||a.duration>720||a.start<bounds.dayStart||a.start+a.duration>bounds.dayEnd){issues.push(`“${a.title||'Activity'}” does not fit the day window.`);continue;}
   const b=[...occupied,...plan.slice(0,i)].find(b=>overlaps(a,b));if(b)issues.push(`“${a.title}” overlaps “${b.title||'an existing block'}”.`);}
  return [...new Set(issues)];
 }
 function candidateSlots(duration,min,max,busy){const out=[];for(let s=Math.ceil(min/CFG.grid)*CFG.grid;s+duration<=max;s+=CFG.grid)if(!busy.some(b=>overlaps({start:s,duration},b)))out.push(s);return out;}
 // A single day proposal may split a rhythm into multiple activities. Give
 // only the earliest Start slow activity the opening tasks, even after edits.
 function prepareSlowStart(plan,introBreak){
  const slow=plan.filter(a=>a.category==='work'&&a.rhythm?.id==='progressive').sort((a,b)=>a.start-b.start);
  for(const [index,a] of slow.entries()){
   const {introBreak:previous,...rounds}=a.rhythm;
   a.rhythm=index===0?{...rounds,introBreak:int(introBreak,2,5,2)}:rounds;
  }
 }
 function makePlan(profile,date,occupied=[],history={},options={}){
  if(!dayOK(date))throw Error('Choose a valid date.');const p=normalProfile(profile),rows=observations(history,options.now||today()),plan=[],unplaced=[],notes=[],busy=occupied.map(a=>({...a}));
  const cache=new Map();function predict(c){const k=[bin(c.start),c.weekday,lengthBin(c.focusLength),c.previousKnown,c.previous?.kind||'none'].join('|');if(!cache.has(k))cache.set(k,prediction(c,rows));return cache.get(k);}
  const nowMinute=int(options.notBefore,0,1440,0),lo=Math.max(p.dayStart,nowMinute),dow=weekday(date);
  const chosen=p.activities.filter(a=>a.days.includes(dow));
  const existingIds=new Set(occupied.map(a=>a.preferenceId).filter(Boolean));
  const pending=chosen.filter(a=>!existingIds.has(a.id));
  let seq=0;
  function add(a){a.id='draft-'+(++seq);a.workType=a.workType||'writing';plan.push(a);busy.push(a);}
  // Hard commitments are placed before soft activities, with visible infeasibility.
  for(const a of pending.filter(a=>a.fixed)){
   const x={...a,start:a.preferred,rhythm:{id:'continuous'},preferenceId:a.id};
   if(x.start<lo||x.start+x.duration>p.dayEnd||busy.some(b=>overlaps(x,b)))unplaced.push({title:a.title,minutes:a.duration,reason:'Fixed time is unavailable. It was not moved.'});else add(x);
  }
  for(const a of pending.filter(a=>!a.fixed)){
   const candidates=candidateSlots(a.duration,lo,p.dayEnd,busy);
   if(!candidates.length){unplaced.push({title:a.title,minutes:a.duration,reason:'No free slot inside your day window.'});continue;}
   candidates.sort((x,y)=>Math.abs(x-a.preferred)-Math.abs(y-a.preferred)||x-y);
   add({...a,start:candidates[0],rhythm:{id:'continuous'},preferenceId:a.id});
  }
  let remaining=workBudget(p,date,occupied).shortfallMinutes;
  const workMin=Math.max(lo,p.workStart),workMax=Math.min(p.workEnd,p.dayEnd);
  let guard=0;
  while(remaining>0&&guard++<30){
   let d=Math.min(120,remaining),slots=[];while(d>=Math.min(15,remaining)&&!(slots=candidateSlots(d,workMin,workMax,busy)).length)d-=15;
   if(!slots.length||d<1){unplaced.push({title:'Work time',minutes:remaining,reason:'Not enough free time inside your work window. Reduce the budget or edit commitments.'});break;}
   const [focus,rest]=rhythmTimes(p.rhythm);
   const scored=slots.map(start=>{const prior=[...busy].filter(a=>a.start+a.duration<=start).sort((a,b)=>(b.start+b.duration)-(a.start+a.duration))[0];const gap=prior?start-prior.start-prior.duration:null;const previous=prior&&gap<=CFG.sequenceWindow?{kind:prior.kind||'other',category:prior.category,gap}:null;const c={category:'work',start,focusLength:Math.min(d,focus),previous,previousKnown:!!prior,weekday:dow};return {start,score:predict(c)*180-(start-workMin)/1440*8};});
   scored.sort((a,b)=>b.score-a.score||a.start-b.start);
   add({title:'Focused work',category:'work',kind:'work',start:scored[0].start,duration:d,rhythm:p.rhythm,fixed:false,preferenceId:'',workType:'writing'});remaining-=d;
  }
  plan.sort((a,b)=>a.start-b.start);
  prepareSlowStart(plan,options.introBreak??p.rhythm.introBreak);
  if(!rows.length)notes.push('Editable template, not a population average or a personalised prediction.');else notes.push('Suggestions use only your opted-in feedback. Patterns are tentative associations.');
  if(!p.workDays.includes(dow))notes.push('This is not one of your selected workdays. No new work was added.');
  if(options.notBefore>p.dayStart)notes.push('Only the remaining part of this day is being planned.');
  return {version:VERSION,date,plan,unplaced,notes,issues:validatePlan(plan,occupied,{dayStart:lo,dayEnd:p.dayEnd}),workMinutes:plan.filter(a=>a.category==='work').reduce((s,a)=>s+a.duration,0),focusMinutes:plan.reduce((s,a)=>s+focusMinutes(a),0),budget:workBudget(p,date,occupied,plan)};
 }
 function proposeChanges(activities,history,date,options={}){
  const p=normalProfile(history.profile),analysis=analyze(history,options.now||today()),out=[];
  const notBefore=options.notBefore||0;
  const free=a=>!a.protected&&!a.fixed&&a.start>=notBefore;
  for(const insight of analysis.insights){
   const targets=activities.filter(a=>a.category===(insight.target||'work')&&free(a));let change=null;
   if(insight.kind==='sequence'){
    for(const t of targets){const prev=activities.filter(a=>a.start+a.duration<=t.start&&t.start-a.start-a.duration<=CFG.sequenceWindow).sort((a,b)=>b.start-a.start)[0];if(!prev||prev.kind!==insight.value||!free(prev))continue;
     const slots=candidateSlots(prev.duration,Math.max(t.start+t.duration,notBefore,p.dayStart),p.dayEnd,activities.filter(a=>a.id!==prev.id));
     if(slots.length){const after={...prev,start:slots[0]};change={before:prev,after,targetId:t.id,description:`Move ${prev.title} to after ${t.title}; keep all durations and the work rhythm unchanged.`,caveat:'Activity order and recovery time change together; this cannot isolate a physiological cause.'};break;}
    }
   }else if(insight.kind==='time'){
    for(const t of targets.filter(a=>bin(a.start)===insight.value)){
     const candidates=candidateSlots(t.duration,Math.max(p.workStart,p.dayStart,notBefore),Math.min(p.workEnd,p.dayEnd),activities.filter(a=>a.id!==t.id)).filter(s=>bin(s)!==insight.value);
     if(candidates.length){const rows=analysis.rows;const score=s=>summary(rows.filter(r=>r.context.category==='work'&&r.timeBin===bin(s))).shrunk; candidates.sort((a,b)=>score(b)-score(a)||Math.abs(a-t.start)-Math.abs(b-t.start));change={before:t,after:{...t,start:candidates[0]},targetId:t.id,description:`Move ${t.title} to ${fmt(candidates[0])}; keep its duration and rhythm unchanged.`,caveat:'Time and neighbouring activities may change together. Compare several days, not one rating.'};break;}
    }
   }else if(insight.kind==='length'||insight.kind==='weekday'&&weekday(date)===insight.value){
    const t=targets.find(a=>rhythmTimes(a.rhythm)[0]>25);if(t){change={before:t,after:{...t,rhythm:{id:'pomodoro'}},targetId:t.id,description:`Try 25/5 inside ${t.title}. Keep the activity’s total time; allow more breaks.`,caveat:'The wall-clock budget stays fixed, but planned focused minutes change. A weekday association does not identify its cause.'};}
   }
   if(change){const unchanged=activities.filter(a=>a.id!==change.before.id);if(!validatePlan([change.after],unchanged,{dayStart:p.dayStart,dayEnd:p.dayEnd}).length)out.push({...change,insight,feature:insight.feature,id:'change-'+out.length});}
  }
  return out.slice(0,5);
 }
 function experimentReport(experiment,history,now=today()){
  const rows=observations(history,now),baseSet=new Set(experiment.baselineIds),assign=new Set(experiment.assignments.map(a=>a.date+'|'+a.targetId));
  const before=rows.filter(r=>baseSet.has(r.id)&&r.date<experiment.createdOn);
  const after=rows.filter(r=>r.date>=experiment.createdOn&&assign.has(r.date+'|'+r.parentId));
  const a=summary(before),b=summary(after),ready=sufficient(a)&&sufficient(b),delta=b.mean-a.mean;
  const status=!ready?'Gathering feedback':delta>=CFG.minContrast?'Ratings improved — tentative':delta<=-CFG.minContrast?'Ratings worsened — tentative':'No clear change yet';
  return {before:a,after:b,delta,ready,status,caveat:'Before/after observation, not a randomised comparison. Task difficulty, sleep, time and other changes can explain differences.'};
 }
 function fmt(m){return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');}
 const api={VERSION,CFG,CATALOG,KINDS,TAGS,PRESETS,BINS,BIN_LABELS,WEEK,today,dayOK,age,weekday,bin,lengthBin,fmt,normalRhythm,rhythmTimes,focusMinutes,workAccounting,workBudget,normalProfile,context,normalFeedback,normalize,upsert,observations,summary,contrast,analyze,prediction,validatePlan,makePlan,prepareSlowStart,proposeChanges,experimentReport};
 root.MetronPlannerEngine=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
