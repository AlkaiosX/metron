/* Pure quick-session planning. The existing calendar remains the source of truth. */
(function(root,factory){
 'use strict';
 const api=factory(typeof module!=='undefined'&&module.exports?require('./metron-core.js'):root.MetronCore);
 root.MetronQuickPlanCore=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(D){
 'use strict';
 const normalizeSettings=raw=>D.quickPlanSettings(raw);

 function makeSession(raw={}){
  const settings=normalizeSettings(raw),slow=settings.preset==='slow';
  const rhythm=D.rhythm(slow?{id:'progressive',...settings.slow}:{id:settings.preset});
  const title=slow?'Start slow':settings.preset==='pomodoro'?'Pomodoro focus':'Balanced focus';
  let duration=settings.minutes;
  if(slow){
   // Keep complete focus/break cycles. Padding with a shortened focus period
   // would reverse the progression; the remaining horizon is deliberately free.
   duration=0;let round=0;
   while(true){
    const work=Math.min(rhythm.max,rhythm.work+round*rhythm.step);
    const rest=(round+1)%rhythm.every===0?rhythm.long:rhythm.rest;
    if(duration+work+rest>settings.minutes)break;
    duration+=work+rest;round++;
   }
  }
  const segments=D.segments({id:'quick-session',title,category:'work',start:0,duration,rhythm,workType:'writing',plannerSource:'quick'});
  const focusMinutes=segments.filter(s=>s.type!=='break').reduce((sum,s)=>sum+s.minutes,0);
  return {title,requestedMinutes:settings.minutes,duration,freeMinutes:settings.minutes-duration,focusMinutes,breakMinutes:duration-focusMinutes,segments,rhythm};
 }

 function nextPlacement(raw={}){
  const {start,duration,slots=[],dayEnd=1440}=raw||{};
  const unavailable=reason=>({start:null,end:null,reason,availableMinutes:0,largestGapMinutes:0});
  if(!Number.isInteger(start)||start<0||start>1440||!Number.isInteger(duration)||duration<1||duration>720||!Number.isInteger(dayEnd)||dayEnd<1||dayEnd>1440||!Array.isArray(slots))return unavailable('invalid-input');
  const busy=[];
  for(const slot of slots){
   const end=slot&&Object.hasOwn(slot,'end')?slot.end:slot?.start+slot?.duration;
   if(!Number.isSafeInteger(slot?.start)||!Number.isSafeInteger(end)||end<=slot.start)return unavailable('invalid-input');
   if(end>start&&slot.start<dayEnd)busy.push({start:Math.max(start,slot.start),end:Math.min(dayEnd,end)});
  }
  busy.sort((a,b)=>a.start-b.start||a.end-b.end);
  let cursor=start,availableMinutes=0,largestGapMinutes=0,chosen=null;
  function gap(end){
   const minutes=Math.max(0,end-cursor);
   availableMinutes+=minutes;largestGapMinutes=Math.max(largestGapMinutes,minutes);
   if(chosen===null&&minutes>=duration)chosen=cursor;
  }
  for(const slot of busy){gap(slot.start);cursor=Math.max(cursor,slot.end);}
  gap(dayEnd);
  return {start:chosen,end:chosen===null?null:chosen+duration,reason:chosen===null?'no-contiguous-space':null,availableMinutes,largestGapMinutes};
 }

 // Preview replacement at the block level. A partly used multi-hour activity
 // must not protect every untouched interval that follows it. This function
 // describes the change; the workspace owns timer settlement and persistence.
 function replanImpact(raw={}){
  const {blocks=[],activities=[],slots=[],start,duration,runningBlockId=null,feedbackTargetIds=[]}=raw||{};
  const idOK=id=>typeof id==='string'&&/^[-\w]{1,100}$/.test(id);
  if(!Array.isArray(blocks)||!Array.isArray(activities)||!Array.isArray(slots)||!Array.isArray(feedbackTargetIds)||!Number.isInteger(start)||start<0||start>1439||!Number.isInteger(duration)||duration<1||duration>720||start+duration>1440)throw Error('Choose a valid plan within one calendar day.');
  const parents=new Map();
  for(const rawActivity of activities){
   const activity=D.activity(rawActivity);
   if(!activity||parents.has(activity.id))throw Error('The existing activities could not be checked.');
   parents.set(activity.id,activity);
  }
  const byId=new Map();
  for(const block of blocks){
   if(!block||!idOK(block.id)||byId.has(block.id)||!Number.isInteger(block.minutes)||block.minutes<1||block.minutes>720||!Number.isFinite(block.remainingMs)||block.remainingMs<0||block.remainingMs>block.minutes*60000||!Number.isFinite(block.trackedMs)||block.trackedMs<0)throw Error('The existing blocks could not be checked.');
   byId.set(block.id,block);
  }
  const bySlot=new Map();
  for(const slot of slots){
   if(!slot||!byId.has(slot.id)||bySlot.has(slot.id)||!Number.isSafeInteger(slot.start)||slot.start<0||!Number.isSafeInteger(slot.end)||slot.end<slot.start)throw Error('The existing schedule could not be checked.');
   bySlot.set(slot.id,{id:slot.id,start:slot.start,end:slot.end});
  }
  if(bySlot.size!==byId.size||runningBlockId!==null&&!byId.has(runningBlockId)||feedbackTargetIds.some(id=>!idOK(id)))throw Error('The existing schedule changed. Open the plan again.');
  const feedback=new Set(feedbackTargetIds),focusTypes=new Set(['writing','analysis','reading','planning']),replaceableTypes=new Set([...focusTypes,'break','relax']);
  const removeIds=[],archiveIds=[],keepIds=[],occupiedSlots=[];
  let removeMinutes=0,archivedTrackedMs=0,archivedFocusMs=0,archivedRemainingMs=0;
  for(const block of blocks){
   const parent=parents.get(block.activityId),slot=bySlot.get(block.id);
   // Completed history remains intact but no longer reserves future time.
   // Personal commitments and pinned activities stay in the active schedule.
   if(block.done||parent?.fixed||!replaceableTypes.has(block.type)){
    keepIds.push(block.id);
    if(!block.done){if(slot.end<=slot.start)throw Error('An unfinished commitment has no valid time slot.');occupiedSlots.push(slot);}
    continue;
   }
   const started=block.trackedMs>0||block.remainingMs<block.minutes*60000||block.id===runningBlockId||Number.isFinite(block.actualStartedAt)&&block.actualStartedAt>0||!!block.feedbackRun;
   const reviewed=feedback.has(block.id)||!!parent&&feedback.has(parent.id);
   if(started||reviewed){
    archiveIds.push(block.id);archivedTrackedMs+=block.trackedMs;archivedRemainingMs+=block.remainingMs;
    if(focusTypes.has(block.type))archivedFocusMs+=block.trackedMs;
   }else{removeIds.push(block.id);removeMinutes+=block.minutes;}
  }
  occupiedSlots.sort((a,b)=>a.start-b.start||a.end-b.end);
  const conflict=D.overlap(start,start+duration,occupiedSlots);
  return {removeIds,archiveIds,keepIds,occupiedSlots,conflict,removeMinutes,archivedTrackedMs,archivedFocusMs,archivedRemainingMs};
 }
 return {normalizeSettings,makeSession,nextPlacement,replanImpact};
});
