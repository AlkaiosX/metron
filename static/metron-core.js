/* Pure, dependency-free planner logic. Also exercised directly by Node tests. */
(function(root){
 'use strict';
 const CATEGORIES = {work:{name:'Work / focus',type:'writing',icon:'code'},relax:{name:'Relaxation',type:'relax',icon:'coffee'},cooking:{name:'Cooking / meals',type:'cooking',icon:'coffee'},exercise:{name:'Exercise / gym',type:'exercise',icon:'activity'},life:{name:'Life / errands',type:'life',icon:'sun'},other:{name:'Other activity',type:'other',icon:'circle'}};
 const RHYTHMS = {continuous:{name:'Continuous',work:720,rest:0,long:0,every:4},pomodoro:{name:'Pomodoro · 25 / 5',work:25,rest:5,long:15,every:4},balanced:{name:'Balanced · 50 / 10',work:50,rest:10,long:10,every:4},gentle:{name:'Gentle · 15 / 5',work:15,rest:5,long:5,every:4},deep:{name:'Deep focus · 90 / 15',work:90,rest:15,long:15,every:4},progressive:{name:'Start slow',work:10,step:5,max:40,rest:5,long:15,every:4}};
 const SOUNDS = {bell:'Clear bell',chime:'Warm chime',digital:'Digital beeps',bowl:'Low bowl'};
 const MAX_BLOCKS=160, MAX_ACTIVITIES=40;
 const integer=(x,min,max,fallback)=>Number.isInteger(x)&&x>=min&&x<=max?x:fallback;
 const text=(v,n)=>typeof v==='string'?v.slice(0,n).trim():'';
 const idOK=x=>typeof x==='string'&&/^[\w-]{1,100}$/.test(x);
 const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number(x.slice(0,4))>=1900&&Number(x.slice(0,4))<=2200&&!isNaN(new Date(x+'T12:00:00'))&&new Date(x+'T12:00:00').getDate()===Number(x.slice(-2));
 function progressiveSettings(raw){
  const work=integer(raw?.work??raw?.start,1,60,10),rest=integer(raw?.rest,1,30,5);
  // Previously saved activities have no introBreak. Keep their original intervals.
  const introBreak=integer(raw?.introBreak,2,5,null);
  return {work,step:integer(raw?.step,1,30,5),max:integer(raw?.max,work,180,Math.max(work,40)),rest,long:integer(raw?.long,rest+1,60,Math.max(rest+1,15)),every:[3,4,5].includes(raw?.every)?raw.every:4,...(introBreak?{introBreak}:{})};
 }
 function quickPlanSettings(raw){
  return {preset:['balanced','pomodoro','slow'].includes(raw?.preset)?raw.preset:'balanced',minutes:[120,180].includes(raw?.minutes)?raw.minutes:120,slow:{introBreak:2,...progressiveSettings(raw?.slow)},used:raw?.used===true};
 }
 function rhythm(raw){
  const id=raw&&Object.hasOwn(RHYTHMS,raw.id)?raw.id:raw?.id==='custom'?'custom':'continuous';
  if(id==='progressive')return {id,name:RHYTHMS[id].name,...progressiveSettings(raw)};
  if(id!=='custom')return {id,...RHYTHMS[id]};
  return {id,name:'Custom rhythm',work:integer(raw.work,1,180,25),rest:integer(raw.rest,1,60,5),long:integer(raw.long,1,60,15),every:integer(raw.every,2,12,4)};
 }
 function activity(raw){
  if(!raw||!idOK(raw.id)||!Object.hasOwn(CATEGORIES,raw.category))return null;
  const start=integer(raw.start,0,1439,null),duration=integer(raw.duration,1,720,null);
  if(start===null||duration===null||start+duration>1440)return null;
  return {id:raw.id,title:text(raw.title,120)||CATEGORIES[raw.category].name,category:raw.category,start,duration,rhythm:rhythm(raw.rhythm),workType:['writing','analysis','reading','planning'].includes(raw.workType)?raw.workType:'writing',kind:text(raw.kind,40)|| (raw.category==='work'?'work':'other'),fixed:raw.fixed===true,preferenceId:idOK(raw.preferenceId)?raw.preferenceId:'',experimentId:idOK(raw.experimentId)?raw.experimentId:'',plannerSource:['assistant','quick'].includes(raw.plannerSource)?raw.plannerSource:''};
 }
 function normalizePlanner(raw){
  const out={version:1,days:{}};
  if(raw?.days&&typeof raw.days==='object'&&!Array.isArray(raw.days))for(const [key,items] of Object.entries(raw.days).slice(0,2000)){
   if(!validDay(key)||!Array.isArray(items))continue;
   const seen=new Set();out.days[key]=items.slice(0,MAX_ACTIVITIES).map(activity).filter(a=>a&&!seen.has(a.id)&&seen.add(a.id));
  }
  return out;
 }
 function preferences(raw){
  return {metronVersion:1,mode:raw?.mode==='full'?'full':'minimal',alarmSound:Object.hasOwn(SOUNDS,raw?.alarmSound)?raw.alarmSound:'bell',alarmRepeats:integer(raw?.alarmRepeats,1,3,2),remindersEnabled:raw?.remindersEnabled!==false,reminderInterval:[30,60].includes(raw?.reminderInterval)?raw.reminderInterval:60,reminderMinutes:[1,2,5,10].includes(raw?.reminderMinutes)?raw.reminderMinutes:5,reminderMovement:raw?.reminderMovement!==false,reminderWater:raw?.reminderWater!==false,reminderSound:raw?.reminderSound!==false,quickPlan:quickPlanSettings(raw?.quickPlan)};
 }
 function segments(a,{completeRounds=false}={}){
  a=activity(a);if(!a)throw Error('Invalid activity. Keep the entire block within this day.');
  const r=a.rhythm,out=[];let offset=0,round=0;
  if(a.category!=='work'||r.id==='continuous')return [{minutes:a.duration,offset:0,type:a.category==='work'?a.workType:CATEGORIES[a.category].type,title:a.title}];
  // The two opening tasks are outside the regular long-break count. Calendar
  // edits can end anywhere, even partway through the opening sequence.
  if(r.id==='progressive'&&r.introBreak){
   for(const [type,length,title] of [
    ['planning',2,'Write today’s goal'],['break',r.introBreak,'Break'],
    [a.workType,5,'Warm-up'],['break',5,'Break']
   ]){
    const minutes=Math.min(length,a.duration-offset);
    out.push({minutes,offset,type,title});offset+=minutes;
    if(offset===a.duration)return out;
   }
  }
  while(offset<a.duration){
   round++;const target=r.id==='progressive'?Math.min(r.max,r.work+(round-1)*r.step):r.work,work=Math.min(target,a.duration-offset);
   const pause=round%r.every===0?r.long:r.rest;
   if(completeRounds&&offset+target+pause>a.duration)break;
   out.push({minutes:work,offset,type:a.workType,title:a.title+' · focus '+round});offset+=work;
   if(offset>=a.duration)break;
   const rest=Math.min(pause,a.duration-offset);
   out.push({minutes:rest,offset,type:'break',title:(round%r.every===0?'Long break':'Break')+' · '+a.title});offset+=rest;
  }
  return out;
 }
 function overlap(start,end,slots,excludeIds=[]){const ids=new Set(excludeIds);return slots.find(s=>!ids.has(s.id)&&start<s.end&&end>s.start)||null;}
 function nextSpace(start,duration,slots){
  let at=Math.max(0,Math.ceil(start));
  for(const s of [...slots].sort((a,b)=>a.start-b.start))if(at<s.end&&at+duration>s.start)at=Math.ceil(s.end);
  return at+duration<=1440?at:null;
 }
 // Canvas/WebAudio are not needed for the calendar or timer calculations.
 const api={CATEGORIES,RHYTHMS,SOUNDS,MAX_BLOCKS,MAX_ACTIVITIES,activity,rhythm,segments,progressiveSettings,quickPlanSettings,preferences,normalizePlanner,overlap,nextSpace};
 root.MetronCore=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
