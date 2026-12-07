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
 return {normalizeSettings,makeSession,nextPlacement};
});
