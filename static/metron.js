/* Full day planning is a view over the existing workspace, not a competing timer. */
(() => {
 'use strict';
 const D=MetronCore, E=escapeHtml;
 Object.assign(ICONS,{activity:'<path d="M2 12h5l3-8 4 16 3-8h5"/>',logo:'<path d="M5 4v16h5a8 8 0 0 0 0-16H5Z"/><path d="m10 12 3 3 6-7"/>'});
 let edit=null,fullSignature='',frame=0,scrollDate='',wellness=null,reminderShown=false,nextTick=0,lastWorkBlock=null,lastWorkDate=null;
 const legacyMark=document.querySelector('.brand-mark');
 if(legacyMark&&legacyMark.tagName!=='IMG')legacyMark.innerHTML=icon('logo');
 const word=document.createElement('span');word.className='dm-wordmark';word.textContent='Metron';$('dmModeSwitch').before(word);
 const stage=document.querySelector('.focus-stage'),stageHome=stage.parentElement,stageNext=stage.nextElementSibling;
 const categories=Object.entries(D.CATEGORIES).map(([k,v])=>`<option value="${k}">${E(v.name)}</option>`).join('');
 const rhythms=Object.entries(D.RHYTHMS).map(([k,v])=>`<option value="${k}">${E(v.name)}</option>`).join('')+'<option value="custom">Custom…</option>';
 $('dmFullHome').innerHTML=`<div class="dm-day-heading"><div><span class="dm-kicker">YOUR WHOLE DAY</span><h2 id="dmDayTitle"></h2></div><div class="dm-day-tools"><button class="btn dm-ai-launch" id="dmAIPlanner" title="Make a plan or learn from your feedback"><span class="dm-ai-spark" aria-hidden="true">✦</span> AI</button><button class="btn" id="dmCalendarToday">Today</button><button class="btn primary" id="dmAddActivity">${icon('plus')}<span>Add activity</span></button></div></div><div class="dm-full-grid"><section class="dm-calendar-card" aria-label="Day planner"><div class="dm-calendar-toolbar"><span>Day calendar</span><button class="text-btn" id="dmScrollNow">Go to now</button><button class="quiet-icon" id="dmPreviousDate" aria-label="Previous day">${icon('chevron-left')}</button><button class="quiet-icon" id="dmNextDate" aria-label="Next day">${icon('chevron-right')}</button></div><div class="dm-calendar-scroll" id="dmCalendarScroll"><div class="dm-calendar-canvas" id="dmCalendarCanvas"><div id="dmHourLines"></div><div id="dmEvents" role="list" aria-label="Activities"></div><div class="dm-now" id="dmNow" aria-hidden="true"><span></span></div></div></div><div class="dm-calendar-legend"><span class="dm-dot work"></span>Work<span class="dm-dot relax"></span>Rest<span class="dm-dot life"></span>Life<span id="dmPlannedSummary"></span></div></section><aside class="dm-day-dock"><div id="dmFocusDock"></div><section class="dm-day-stats" aria-label="Daily time"><div><span>Show-up</span><b id="dmFullShowup">0m</b></div><div><span>Focus</span><b id="dmFullFocus">0h</b></div><div><span>Time guide</span><b id="dmFullPercent">0%</b></div><div class="dm-progress-track"><span id="dmFullFill"></span></div></section><section class="dm-interval-card"><div class="dm-small-heading"><h3>Inside this activity</h3><button class="quiet-icon" id="dmEditSelected" title="Edit activity" aria-label="Edit selected activity">${icon('edit')}</button></div><div id="dmIntervals"></div></section><button class="dm-reminder-link" id="dmReminderOpen">${icon('bell')}<span id="dmReminderLabel"></span></button></aside></div>`;
 document.body.insertAdjacentHTML('beforeend',`
 <dialog class="dm-dialog" id="dmModeDialog" aria-labelledby="dmModeTitle"><div class="dialog-header"><div><span class="eyebrow">ONE WORKSPACE · TWO VIEWS</span><h2 id="dmModeTitle">Make room for your day.</h2></div><button class="icon-btn" data-dm-close="dmModeDialog" aria-label="Close">${icon('x')}</button></div><div class="dialog-body"><div class="dm-mode-cards"><div><b>Minimal</b><p>A large timer, a compact plan, and your time totals. Stay with one thing.</p></div><div><b>Full</b><p>A day calendar for work, rest, meals, exercise, and life. Add focus rhythms inside work blocks, with optional wellbeing reminders.</p></div></div><p class="form-note">Same plans, same progress. Switching views never starts, stops, or resets a timer.</p></div><div class="dialog-footer"><button class="btn" data-dm-close="dmModeDialog">Stay here</button><button class="btn primary" id="dmConfirmMode">Switch to full</button></div></dialog>
 <dialog class="dm-dialog dm-activity-dialog" id="dmActivityDialog" aria-labelledby="dmActivityTitle"><form id="dmActivityForm"><div class="dialog-header"><div><span class="eyebrow">A PLACE IN YOUR DAY</span><h2 id="dmActivityTitle">Add an activity</h2></div><button type="button" class="icon-btn" data-dm-close="dmActivityDialog" aria-label="Close">${icon('x')}</button></div><div class="dialog-body"><label class="field-label" for="dmActivityName">Name</label><input id="dmActivityName" maxlength="120" placeholder="What are you making time for?" required><div class="dm-fields"><label>Activity<select id="dmActivityCategory">${categories}</select></label><label id="dmWorkTypeLabel">Focus type<select id="dmWorkType"><option value="writing">Work / writing</option><option value="analysis">Analysis / coding</option><option value="reading">Reading / learning</option><option value="planning">Planning / review</option></select></label></div><div class="dm-fields"><label>Activity detail<select id="dmActivityKind">${Object.entries(MetronPlannerEngine.KINDS).map(([k,v])=>`<option value="${k}">${E(v)}</option>`).join('')}</select></label><label class="check-control" style="align-self:end;padding:12px 0"><input id="dmActivityPinned" type="checkbox">Pin time against planner changes</label></div><div class="dm-fields"><label>Start<div class="dm-time-input"><input id="dmActivityStart" type="time" required><button type="button" class="btn" id="dmActivityNow">Now</button></div></label><label>Duration (minutes)<input id="dmActivityDuration" type="number" min="1" max="720" step="1" value="60" required></label></div><div id="dmRhythmFields"><label class="field-label" for="dmRhythm">Focus rhythm inside this activity</label><select id="dmRhythm">${rhythms}</select><div class="dm-fields dm-custom-rhythm" id="dmCustomRhythm" hidden><label>Focus (min)<input id="dmCustomWork" type="number" min="1" max="180" value="25"></label><label>Break (min)<input id="dmCustomRest" type="number" min="1" max="60" value="5"></label><label>Long break (min)<input id="dmCustomLong" type="number" min="1" max="60" value="15"></label><label>Every rounds<input id="dmCustomEvery" type="number" min="2" max="12" value="4"></label></div></div><div class="dm-activity-preview" id="dmActivityPreview" aria-live="polite"></div><p class="form-note" id="dmActivityHint">The activity includes its breaks. The final interval is shortened to fit. Timers only start when you press Start.</p><p class="dm-error" id="dmActivityError" role="alert"></p></div><div class="dialog-footer"><button type="button" class="btn danger" id="dmDeleteActivity" hidden>Remove</button><span class="dm-footer-space"></span><button type="button" class="btn" data-dm-close="dmActivityDialog">Cancel</button><button class="btn primary" type="submit" id="dmSaveActivity">Add to day</button></div></form></dialog>
 <section id="dmReminder" class="dm-reminder-toast" role="region" aria-label="Work break reminder" hidden><div class="dm-reminder-top"><span class="dm-care-icon">${icon('sun')}</span><div><b id="dmReminderTitle">A little room to reset.</b><p id="dmReminderText"></p></div><button class="quiet-icon" id="dmReminderDismiss" aria-label="Dismiss reminder">${icon('x')}</button></div><div class="dm-reminder-actions"><button class="btn primary" id="dmTakeBreak">Take a break</button><button class="btn" id="dmSnooze">In 5 work minutes</button></div><span class="sr-only" id="dmReminderLive" role="status"></span></section>`);
 $('dmReminderSettings').innerHTML=`<h3>Work reminders · Full mode</h3><label class="check-control setting-check"><input type="checkbox" id="dmRemindersEnabled">Offer a screen break during work</label><div class="dm-fields"><label>After work time<select id="dmReminderInterval"><option value="30">30 minutes</option><option value="60">60 minutes</option></select></label><label>Break timer<select id="dmReminderDuration"><option value="1">1 minute · quick reset</option><option value="2">2 minutes · quick reset</option><option value="5">5 minutes</option><option value="10">10 minutes</option></select></label></div><div class="dm-care-checks"><label><input type="checkbox" id="dmReminderMovement">Stand / move / stretch comfortably</label><label><input type="checkbox" id="dmReminderWater">Check whether I need water</label><label><input type="checkbox" id="dmReminderSound">Play a single sound with the reminder</label></div><details class="dm-evidence"><summary>Why these defaults?</summary><p>The default is 5 minutes after 60 minutes of active work. HSE suggests short, frequent screen breaks, for example 5–10 minutes each hour. Micro-break research finds small benefits for fatigue and vigour, not a general performance guarantee. One- and two-minute resets are optional extras, not a proven replacement for longer screen breaks. There is no hydration dose or required drinking interval here.</p><p>Existing rhythm breaks count as breaks; reminders do not duplicate them. Focus time pauses only when you accept a reminder. Return to work deliberately.</p><p><a href="https://www.hse.gov.uk/msd/dse/work-routine.htm" target="_blank" rel="noopener noreferrer">HSE guidance</a> · <a href="https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0272460" target="_blank" rel="noopener noreferrer">Albulescu et al., 2022</a></p></details>`;
 $('dmHourLines').innerHTML=Array.from({length:24},(_,h)=>`<button class="dm-hour-line" style="top:${h*60}px" data-hour="${h}" aria-label="Add an activity at ${String(h).padStart(2,'0')}:00"><span>${String(h).padStart(2,'0')}:00</span></button>`).join('');
 const minuteText=m=>`${String(Math.floor(m/60)%24).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
 function activities(){return state.planner.days[currentDate]||[];}
 function children(id){return getDay().blocks.filter(b=>b.activityId===id);}
 function autoWork(){return getDay().blocks.reduce((n,b)=>n+(FOCUS_TYPES.has(b.type)?blockTime(b,currentDate):0),0)+replannedFocusTime(getDay());}
 function care(){const d=getDay();return d.care||(d.care={anchorMs:autoWork(),breakId:null});}
 function resetCare(){care().anchorMs=autoWork();}
 function full(){return state.ui.mode==='full';}
 function refreshMode(){
  const isFull=full();document.body.classList.toggle('dm-full',isFull);
  $('dmFullHome').hidden=!isFull;document.querySelector('#dailyView > .focus-layout').hidden=isFull;
  if(isFull&&stage.parentElement!==$('dmFocusDock'))$('dmFocusDock').append(stage);
  else if(!isFull&&stage.parentElement!==stageHome)stageHome.insertBefore(stage,stageNext);
  $('dmModeSwitch').querySelectorAll('[data-mode-label]').forEach(x=>x.classList.toggle('active',x.dataset.modeLabel===state.ui.mode));
  $('dmModeSwitch').setAttribute('aria-label',`Current mode: ${state.ui.mode}. Explain and switch to ${isFull?'minimal':'full'} mode.`);
  $('dailyTab').setAttribute('title',isFull?'Day planner':'Focus');
 }
 function renderCalendar(){
  const d=getDay(),slots=scheduleSlots(d),groups=activities().filter(a=>children(a.id).length);
  const current=getSelected();
  const recorded=[...manualBreakEntries(d).filter(x=>x.kind==='manual'&&x.durationMs>0),...manualWorkEntries(d).filter(x=>!x.blockId||!d.blocks.some(b=>b.id===x.blockId)).map(x=>({...x,recordedWork:true}))];
  const sig=JSON.stringify([currentDate,current?.id,state.timer?.blockId,groups,slots,recorded.map(x=>[x.id,x.start,x.end,x.pending]),d.blocks.map(b=>[b.id,b.activityId,b.title,b.done,b.minutes,Math.floor(blockExtraBreakMs(d,b)/60000)])]);
  if(sig===fullSignature)return;fullSignature=sig;
  $('dmDayTitle').textContent=prettyDate(currentDate,{weekday:'long',day:'numeric',month:'long'});
  let items=groups.map(a=>{const blocks=children(a.id),spans=blocks.map(b=>slots.find(s=>s.id===b.id)).filter(Boolean),start=Math.min(...spans.map(s=>s.start)),end=Math.max(...spans.map(s=>s.end));return {id:a.id,group:true,title:a.title,category:a.category,start,duration:end-start,blocks,rhythm:a.rhythm.name};});
  const groupIds=new Set(groups.map(a=>a.id));
  items.push(...d.blocks.filter(b=>!groupIds.has(b.activityId)).map(b=>{const slot=slots.find(s=>s.id===b.id);return {id:b.id,title:b.title,category:FOCUS_TYPES.has(b.type)?'work':b.type==='break'?'relax':Object.hasOwn(D.CATEGORIES,b.type)?b.type:'other',start:slot.start,duration:slot.end-slot.start,blocks:[b],rhythm:'Single block'};}));
  items.push(...recorded.map(x=>({...x,title:x.recordedWork?'Work after the bell':'Break',category:x.recordedWork?'work':'relax',duration:Math.max(0,x.end-x.start),blocks:[],recorded:true,rhythm:''})));
  items.sort((a,b)=>a.start-b.start);
  // Completed planned slots may overlap a fresh 'start now' activity. Lay them
  // side by side rather than concealing history behind the new card.
  let cluster=[],clusterEnd=-1;
  function lanes(){const ends=[];for(const a of cluster){let lane=ends.findIndex(e=>e<=a.start);if(lane<0)lane=ends.length;ends[lane]=a.start+Math.max(22,a.duration);a.lane=lane;}for(const a of cluster)a.lanes=ends.length;cluster=[];}
  for(const a of items){if(a.start>=clusterEnd){lanes();clusterEnd=-1;}cluster.push(a);clusterEnd=Math.max(clusterEnd,a.start+Math.max(22,a.duration));}lanes();
  const horizon=Math.max(1440,Math.ceil(Math.max(0,...items.map(a=>a.start+a.duration))/60)*60);
  if($('dmCalendarCanvas').dataset.horizon!==String(horizon)){$('dmCalendarCanvas').dataset.horizon=horizon;$('dmCalendarCanvas').style.height=horizon+'px';$('dmHourLines').innerHTML=Array.from({length:horizon/60},(_,h)=>h<24?`<button class="dm-hour-line" style="top:${h*60}px" data-hour="${h}" aria-label="Add an activity at ${plainTimelineTime(h*60)}"><span>${plainTimelineTime(h*60)}</span></button>`:`<div class="dm-hour-line" style="top:${h*60}px"><span>${plainTimelineTime(h*60)}</span></div>`).join('');}
  $('dmEvents').innerHTML=items.map(a=>{
   const completed=a.recorded?!a.pending:a.blocks.every(b=>b.done),selected=a.blocks.some(b=>b.id===current?.id),timing=`${plainTimelineTime(a.start)}–${plainTimelineTime(a.start+a.duration)}`;
   const layout=`left:calc(55px + (100% - 63px) * ${a.lane||0} / ${a.lanes||1});width:calc((100% - 63px) / ${a.lanes||1} - 4px);right:auto;top:${a.start}px;height:${Math.max(19,a.duration-3)}px`;
   if(a.recorded)return `<article role="listitem" class="dm-event ${a.recordedWork?'work dm-recorded-work':'relax dm-recorded-break'} ${a.duration<40?'short':''}" style="${layout}" aria-label="${E(`${a.recordedWork?'Work':'Break'}, ${timing}, ${duration(a.durationMs)} ${a.pending?'so far':'recorded'}`)}"><div class="dm-event-main"><span class="dm-event-header">${icon(a.recordedWork?'clock':'coffee')}<b>${a.recordedWork?'Work after the bell':a.pending?'On a break':'Recorded break'}</b></span><span class="dm-event-time">${E(timing)} · ${E(duration(a.durationMs))}</span></div></article>`;
   const stripe=a.blocks.map(b=>{const work=FOCUS_TYPES.has(b.type),extra=blockExtraBreakMs(d,b),span=work?b.minutes+(b.workExtraMs||0)/60000:blockProgramMs(d,b)/60000;return `<span class="${work?'work':'rest'} ${b.done?'done':''}" style="flex:${span}" title="${E(b.title)} · ${duration(span*60000)}"></span>${work&&extra?`<span class="rest" style="flex:${extra/60000}" title="${E(duration(extra))} extra break"></span>`:''}`;}).join('');
   return `<article role="listitem" class="dm-event ${a.category} ${selected?'selected':''} ${completed?'completed':''} ${a.duration<40?'short':a.duration<75?'medium':''}" style="${layout}" data-event-id="${a.id}"><button class="dm-event-main" data-select-event="${a.id}" data-group="${!!a.group}" aria-label="${E(a.title)}, ${timing}, ${a.rhythm}. ${completed?'Complete. ':''}Select timer."><span class="dm-event-header">${icon(D.CATEGORIES[a.category]?.icon||'clock')}<b>${E(a.title)}</b>${completed?icon('check'):''}</span><span class="dm-event-time">${timing}${a.category==='work'?`<span> · ${E(a.rhythm)}</span>`:''}</span>${a.duration>=75&&a.category==='work'?`<div class="dm-event-segments" aria-hidden="true">${stripe}</div>`:''}</button><button class="dm-event-edit" data-edit-event="${a.id}" data-group="${!!a.group}" aria-label="Edit ${E(a.title)}" title="Edit activity">${icon('more')}</button></article>`;
  }).join('');
  $('dmPlannedSummary').textContent=`${duration(programDurationMs(d))} program · ${duration(programBreakMs(d))} breaks`;
  if(scrollDate!==currentDate){scrollDate=currentDate;requestAnimationFrame(()=>{$('dmCalendarScroll').scrollTop=Math.max(0,(items[0]?.start??480)-50);});}
  renderIntervals();
 }
 function renderIntervals(){
  const selected=getSelected(),a=activities().find(x=>x.id===selected?.activityId),list=a?children(a.id):selected?[selected]:[];
  $('dmEditSelected').disabled=!selected;
  const day=getDay();
  $('dmIntervals').innerHTML=list.length?`<div class="dm-interval-title">${E(a?.title||selected.title)}</div><div class="dm-interval-list">${list.map((b,i)=>{const rest=['break','relax'].includes(b.type),extra=blockExtraBreakMs(day,b),workExtra=b.workExtraMs||0,span=rest?blockProgramMs(day,b):b.minutes*60000+workExtra,label=duration(span),detail=[workExtra?`${b.minutes} min planned + ${duration(workExtra)} work after the bell`:'',extra?`${rest?`${b.minutes} min planned + ${duration(extra)} extra`:`${b.minutes} min focus + ${duration(extra)} break`}`:''].filter(Boolean).join(' · ');return `<button class="dm-interval ${rest?'rest':''} ${b.id===selected.id?'selected':''} ${b.done?'done':''}" data-interval="${b.id}" aria-label="${E(b.title)} · ${label}${detail?' · '+E(detail):''}${b.done?' · complete':''}" title="${E(b.title)}${detail?' · '+E(detail):''}" aria-pressed="${b.id===selected.id}">${b.done?icon('check'):icon(minimalGlyph(b.type))}<span>${E(label)}</span></button>`;}).join('')}</div><p class="form-note">${a?E(a.rhythm.name)+' · ':''}${list.filter(b=>b.done).length} / ${list.length} intervals complete. Start each deliberately.</p>`:'<p class="form-note">Add an activity, then choose its timer.</p>';
 }
 function refresh(){refreshMode();if(full()){renderCalendar();paintTime();}}
 function changed(){if(frame)return;frame=requestAnimationFrame(()=>{frame=0;refresh();});}
 function paintTime(){
  const d=getDay(),time=showingUpTime(d,currentDate),guide=timeGuideMs(d,currentDate),pct=Math.floor(time/guide*100);
  $('dmFullShowup').textContent=duration(time);$('dmFullFocus').textContent=duration(focusTime(d,currentDate));$('dmFullPercent').textContent=pct+'%';$('dmFullFill').style.width=percentOf(time,guide)+'%';
  $('dmReminderLabel').textContent=state.ui.remindersEnabled?`Work reset · ${state.ui.reminderInterval} / ${state.ui.reminderMinutes} min`:'Work reminders off';
  $('dmNow').hidden=currentDate!==dateKey();if(currentDate===dateKey())$('dmNow').style.top=(new Date().getHours()*60+new Date().getMinutes()+new Date().getSeconds()/60)+'px';
 }
 function parseActivity(){
  const category=$('dmActivityCategory').value,custom=$('dmRhythm').value==='custom';
  const r=custom?{id:'custom',work:Number($('dmCustomWork').value),rest:Number($('dmCustomRest').value),long:Number($('dmCustomLong').value),every:Number($('dmCustomEvery').value)}:$('dmRhythm').value==='progressive'
   ? (edit?.rhythm?.id==='progressive'?edit.rhythm:{id:'progressive',...D.quickPlanSettings(state.ui?.quickPlan).slow})
   : {id:$('dmRhythm').value};
  const spec={id:edit?.id||'preview',title:$('dmActivityName').value,category,start:validTime($('dmActivityStart').value)?timeToMinutes($('dmActivityStart').value):-1,duration:Number($('dmActivityDuration').value),rhythm:category==='work'?r:{id:'continuous'},workType:$('dmWorkType').value,kind:$('dmActivityKind').value,fixed:$('dmActivityPinned').checked};
  return D.activity(spec);
 }
 function previewActivity(){
  const work=$('dmActivityCategory').value==='work',custom=work&&$('dmRhythm').value==='custom';
  $('dmRhythmFields').hidden=!work;$('dmWorkTypeLabel').hidden=!work;$('dmCustomRhythm').hidden=!custom;
  for(const id of ['dmCustomWork','dmCustomRest','dmCustomLong','dmCustomEvery']){$(id).disabled=!custom||edit?.locked;$(id).required=custom;}
  if(edit?.locked&&edit.id){const ids=new Set(children(edit.id).map(b=>b.id)),spans=scheduleSlots(getDay()).filter(s=>ids.has(s.id));if(spans.length){const start=Math.min(...spans.map(s=>s.start)),end=Math.max(...spans.map(s=>s.end));$('dmActivityPreview').innerHTML=`<b>${E(plainTimelineTime(start))} → ${E(plainTimelineTime(end))}</b><span>${duration((end-start)*60000)} in your program, including recorded extra time.</span>`;return;}}
  const a=parseActivity();if(!a){$('dmActivityPreview').textContent='Choose a valid time and duration within this day.';return;}
  const parts=D.segments(a),focus=parts.filter(b=>FOCUS_TYPES.has(b.type)).reduce((n,b)=>n+b.minutes,0),rest=a.duration-focus;
  $('dmActivityPreview').innerHTML=`<b>${minuteText(a.start)} → ${a.start+a.duration===1440?'24:00':minuteText(a.start+a.duration)}</b><span>${a.category==='work'?`${focus} min focused work · ${rest} min breaks · ${parts.length} intervals`:`${a.duration} min · not counted as focused work`}</span><div class="dm-preview-strip">${parts.map(b=>`<span style="flex:${b.minutes}" class="${FOCUS_TYPES.has(b.type)?'work':'rest'}" title="${E(b.title)} · ${b.minutes} min"></span>`).join('')}</div>`;
 }
 function openActivity(id=null,start=null){
  const a=id?activities().find(x=>x.id===id):null;if(id&&!a){toast('This activity no longer exists.');return;}
  const allSlots=scheduleSlots(getDay()),ids=new Set(a?children(a.id).map(b=>b.id):[]),spans=allSlots.filter(s=>ids.has(s.id));
  const projectedStart=spans.length?Math.min(...spans.map(s=>s.start)):a?.start,projectedEnd=spans.length?Math.max(...spans.map(s=>s.end)):a?a.start+a.duration:0;
  const available=allSlots.filter(s=>!getDay().blocks.find(b=>b.id===s.id)?.done);
  const base=currentDate===dateKey()?Math.max(0,Math.min(1439,wallMinute())):540,defaultDuration=Math.min(60,1440-base);
  const slot=D.nextSpace(base,defaultDuration,available);
  const spec=a?{...a,start:projectedStart}:{title:'',category:'work',start:start??slot??base,duration:start===null?defaultDuration:60,rhythm:D.rhythm({id:'continuous'}),workType:'writing'};
  const overnight=!!a&&(projectedStart>=1440||projectedEnd>1440),locked=!!a&&(overnight||children(a.id).some(b=>hasWorked(b)));edit={state,date:currentDate,id:a?.id||null,locked,originalStart:spec.start,rhythm:spec.rhythm,useNow:!a&&start===null&&slot===base&&currentDate===dateKey()};
  $('dmActivityKind').value=spec.kind||(spec.category==='work'?'work':'other');$('dmActivityPinned').checked=spec.fixed===true;$('dmActivityName').value=spec.title;$('dmActivityCategory').value=spec.category;$('dmActivityStart').value=minuteText(spec.start);$('dmActivityDuration').value=spec.duration;$('dmRhythm').value=spec.rhythm.id;$('dmWorkType').value=spec.workType;
  for(const [key,rkey]of [['dmCustomWork','work'],['dmCustomRest','rest'],['dmCustomLong','long'],['dmCustomEvery','every']])$(key).value=spec.rhythm.id==='custom'?spec.rhythm[rkey]:({work:25,rest:5,long:15,every:4})[rkey];
  for(const key of ['dmActivityCategory','dmActivityStart','dmActivityDuration','dmRhythm','dmWorkType','dmActivityKind','dmActivityPinned'])$(key).disabled=locked;
  $('dmActivityNow').disabled=locked||currentDate!==dateKey();$('dmDeleteActivity').hidden=!a;$('dmDeleteActivity').disabled=locked;
  $('dmActivityTitle').textContent=a?'Edit activity':'Add an activity';$('dmSaveActivity').textContent=a?'Save activity':'Add to day';$('dmActivityError').textContent='';
  $('dmActivityHint').textContent=overnight?'This activity now extends beyond this day. Its adjusted time is kept; you can change its name here. Use a new plan to change the remaining work.':locked?'This activity has recorded work. Only its name can change; times, rhythm, and progress are protected. Add a new activity for a fresh session.':'The activity includes its breaks. The final interval is shortened to fit. Timers only start when you press Start.';
  previewActivity();$('dmActivityDialog').showModal();$('dmActivityName').focus();
 }
 function saveActivity(event){
  event.preventDefault();const error=m=>{$('dmActivityError').textContent=m;};
  if(!edit||edit.state!==state||edit.date!==currentDate){error('The workspace changed. Reopen this editor.');return;}
  if(edit.useNow&&currentDate===dateKey())$('dmActivityStart').value=minuteText(new Date().getHours()*60+new Date().getMinutes());
  if(edit.locked){const old=activities().find(x=>x.id===edit.id);if(!old)return;const title=old.title,next=$('dmActivityName').value.trim().slice(0,120);if(!next){error('Give this activity a name.');return;}old.title=next;for(const b of children(old.id))b.title=b.title===title?next:b.title.replace(title,next);}
  else{
   if(!guardProgramBreak()){error('Finish the current break before changing the plan.');return;}
   if(edit.id){const current=children(edit.id);if(current.some(b=>hasWorked(b))){error('This activity has started. Reopen it to edit its name without changing recorded time.');return;}const ids=new Set(current.map(b=>b.id)),spans=scheduleSlots(getDay()).filter(s=>ids.has(s.id));if(!spans.length){error('This activity changed. Reopen it before saving.');return;}if($('dmActivityStart').value===minuteText(edit.originalStart)){const projectedStart=Math.min(...spans.map(s=>s.start));if(projectedStart>=1440){error('This activity has moved beyond this day. Reopen it to review its adjusted time.');return;}$('dmActivityStart').value=minuteText(projectedStart);}}
   const a=parseActivity();if(!a){error('Choose a valid activity within one calendar day. Split an overnight activity across the two days.');return;}
   const d=getDay(),excluded=edit.id?children(edit.id).map(b=>b.id):[],collision=D.overlap(a.start,a.start+a.duration,scheduleSlots(d).filter(s=>!d.blocks.find(b=>b.id===s.id)?.done),excluded);
   if(collision){error('This overlaps “'+(d.blocks.find(b=>b.id===collision.id)?.title||'another block')+'”. Choose another time or edit that activity first.');return;}
   if(!edit.id&&activities().length>=D.MAX_ACTIVITIES){error('This day already has 40 activities.');return;}
   const specs=D.segments(a);if(d.blocks.length-excluded.length+specs.length>D.MAX_BLOCKS){error('This would exceed 160 intervals on this day. Choose a longer focus rhythm.');return;}
   // Freeze untouched legacy positions too: inserting a macro must not move the old plan.
   for(const slot of scheduleSlots(d)){const b=d.blocks.find(x=>x.id===slot.id);if(!b.lockedSlot)b.startMinute=slot.start;}
   const previous=activities().find(x=>x.id===edit.id);if(previous){a.preferenceId=previous.preferenceId;a.plannerSource=previous.plannerSource;a.experimentId='';if(previous.experimentId)for(const trial of state.assistant?.experiments||[]){if(trial.id===previous.experimentId)trial.assignments=trial.assignments.filter(x=>x.date!==currentDate);} }a.id=edit.id||uid();const blocks=specs.map(spec=>({...freshBlock(spec),activityId:a.id,startMinute:a.start+spec.offset}));
   d.blocks=d.blocks.filter(b=>!excluded.includes(b.id));d.blocks.push(...blocks);d.blocks.sort((x,y)=>(x.lockedSlot?.start??x.startMinute??0)-(y.lockedSlot?.start??y.startMinute??0));
   state.planner.days[currentDate]=[...activities().filter(x=>x.id!==a.id),a].sort((x,y)=>x.start-y.start);
   if(!state.timer)d.selectedId=blocks[0].id;
  }
  save();$('dmActivityDialog').close();fullSignature='';renderDaily();toast('Activity saved. No time has been logged.');
 }
 async function removeActivity(){
  if(!edit||edit.locked)return;const context=edit;
  if(!await confirmAction('Remove this activity?','Only untouched intervals in this activity will be removed.','Remove'))return;
  if(context.state!==state||context.date!==currentDate||children(context.id).some(b=>hasWorked(b)))return;
  getDay().blocks=getDay().blocks.filter(b=>b.activityId!==context.id);state.planner.days[currentDate]=activities().filter(a=>a.id!==context.id);save();$('dmActivityDialog').close();fullSignature='';renderDaily();
 }
 function fillSettings(){
  for(const [id,key]of [['dmRemindersEnabled','remindersEnabled'],['dmReminderMovement','reminderMovement'],['dmReminderWater','reminderWater'],['dmReminderSound','reminderSound']])$(id).checked=state.ui[key];
  $('dmReminderInterval').value=state.ui.reminderInterval;$('dmReminderDuration').value=state.ui.reminderMinutes;
 }
 function readSettings(){
  for(const [id,key]of [['dmRemindersEnabled','remindersEnabled'],['dmReminderMovement','reminderMovement'],['dmReminderWater','reminderWater'],['dmReminderSound','reminderSound']])state.ui[key]=$(id).checked;
  state.ui.reminderInterval=Number($('dmReminderInterval').value);state.ui.reminderMinutes=Number($('dmReminderDuration').value);resetCare();if(!wellness)hideReminder();
 }
 function showReminder(){
  reminderShown=true;$('dmReminder').hidden=false;$('dmReminderTitle').textContent='A little room to reset.';
  const texts=[];if(state.ui.reminderMovement)texts.push('Stand up, move, or stretch comfortably.');if(state.ui.reminderWater)texts.push('Check whether you need some water.');
  $('dmReminderText').textContent=texts.join(' ');$('dmTakeBreak').textContent=`Take ${state.ui.reminderMinutes} min`;$('dmSnooze').hidden=false;$('dmTakeBreak').hidden=false;
  $('dmReminderLive').textContent='Work break reminder. '+texts.join(' ');
  if(state.ui.reminderSound&&state.ui.endSoundEnabled&&audioContext?.state==='running')scheduleEndSound(null,0,state.ui.endSoundVolume,state.ui.alarmSound,1);
 }
 function hideReminder(){reminderShown=false;$('dmReminder').hidden=true;$('dmReminderLive').textContent='';}
 function cancelWellnessBreak(){const previous=wellness;wellness=null;hideReminder();return previous?{date:previous.date,blockId:previous.blockId,deadline:previous.deadline}:null;}
 function takeBreak(){
  if(wellness){
   const w=wellness;wellness=null;hideReminder();resetCare();
   if(w.date===currentDate&&w.blockId===getSelected()?.id&&!getSelected()?.done&&currentDate===dateKey()&&!state.timer)toggleTimer();return;
  }
  if(!state.timer||state.timer.date!==currentDate){hideReminder();return;}
  const blockId=state.timer.blockId;pauseTimer(true);resetCare();wellness={date:currentDate,blockId,deadline:Date.now()+state.ui.reminderMinutes*60000,finished:false};
  // These seconds are intentionally outside the focus timer and work totals.
  $('dmReminderTitle').textContent='Take your time.';$('dmSnooze').hidden=true;$('dmTakeBreak').textContent='Return to work';save();renderTimer();renderBlocks();
 }
 function tick(){
  if(Date.now()<nextTick)return;nextTick=Date.now()+900;
  if(ThesisCloud.locked){lock();return;}
  if(full()&&currentView==='daily'){renderCalendar();paintTime();}
  if(wellness){
   if(wellness.date!==currentDate||state.timer){wellness=null;hideReminder();return;}
   const ms=Math.max(0,wellness.deadline-Date.now());$('dmReminderText').textContent=ms>0?clock(ms)+' · Focus time is paused.':'Break complete. Resume when you are ready.';
   if(ms===0){const finished=wellness;wellness=null;hideReminder();resetCare();queueReadiness('wellness',finished.date,finished.blockId,finished.deadline);save();if(state.ui.endSoundEnabled&&audioContext?.state==='running')scheduleEndSound(null,0,state.ui.endSoundVolume,state.ui.alarmSound,1);}
   return;
  }
  const t=state.timer,b=t?state.days[t.date]?.blocks.find(x=>x.id===t.blockId):null;
  const nowWork=autoWork(),c=care();if(c.anchorMs>nowWork)c.anchorMs=nowWork;
  // A natural rhythm break resets the work clock, so 25/5 and 50/10 do not also nag.
  if(lastWorkDate===currentDate&&lastWorkBlock){const previous=getDay().blocks.find(x=>x.id===lastWorkBlock);if(previous&&!FOCUS_TYPES.has(previous.type)&&previous.done&&c.breakId!==previous.id){resetCare();c.breakId=previous.id;}}
  if(b){lastWorkBlock=b.id;lastWorkDate=t.date;}
  if(b&&!FOCUS_TYPES.has(b.type)&&t.date===currentDate&&blockTime(b,currentDate)>=Math.min(state.ui.reminderMinutes,b.minutes)*60000&&c.breakId!==b.id){resetCare();c.breakId=b.id;}
  if(!full()||!state.ui.remindersEnabled||!state.ui.reminderMovement&&!state.ui.reminderWater||!b||!FOCUS_TYPES.has(b.type)||t.date!==currentDate||currentDate!==dateKey()||t.deadline-Date.now()<3000){if(reminderShown)hideReminder();return;}
  if(!reminderShown&&nowWork-c.anchorMs>=state.ui.reminderInterval*60000&&!document.hidden&&!document.querySelector('dialog[open]'))showReminder();
 }
 function lock(){wellness=null;hideReminder();}
 $('dmModeSwitch').addEventListener('click',()=>{$('dmConfirmMode').textContent=full()?'Switch to minimal':'Switch to full';$('dmModeDialog').showModal();});
 $('dmConfirmMode').addEventListener('click',()=>{state.ui.mode=full()?'minimal':'full';resetCare();if(!wellness)hideReminder();save();$('dmModeDialog').close();setView('daily');refresh();});
 document.querySelectorAll('[data-dm-close]').forEach(b=>b.addEventListener('click',()=>$(b.dataset.dmClose).close()));
 $('dmActivityCategory').addEventListener('change',()=>{const c=$('dmActivityCategory').value,current=$('dmActivityKind').value;const match=MetronPlannerEngine.CATALOG.find(a=>a.kind===current);if((c==='work'&&current!=='work')||(c!=='work'&&current==='work')||(match&&match.category!==c))$('dmActivityKind').value=({work:'work',cooking:'meals',relax:'relax'})[c]||'other';previewActivity();});
 $('dmAddActivity').addEventListener('click',()=>openActivity());$('dmActivityForm').addEventListener('submit',saveActivity);$('dmActivityForm').addEventListener('input',previewActivity);$('dmActivityForm').addEventListener('change',previewActivity);$('dmDeleteActivity').addEventListener('click',removeActivity);
 $('dmActivityStart').addEventListener('input',()=>{if(edit)edit.useNow=false;});
 $('dmActivityNow').addEventListener('click',()=>{if(edit)edit.useNow=true;$('dmActivityStart').value=minuteText(new Date().getHours()*60+new Date().getMinutes());previewActivity();});
 $('dmHourLines').addEventListener('click',e=>{const b=e.target.closest('[data-hour]');if(b)openActivity(null,Number(b.dataset.hour)*60);});
 $('dmEvents').addEventListener('click',e=>{
  const edit=e.target.closest('[data-edit-event]');if(edit){edit.dataset.group==='true'?openActivity(edit.dataset.editEvent):openBlock(edit.dataset.editEvent);return;}
  const b=e.target.closest('[data-select-event]');if(!b)return;const list=b.dataset.group==='true'?children(b.dataset.selectEvent):getDay().blocks.filter(x=>x.id===b.dataset.selectEvent);const child=list.find(x=>!x.done)||list[0];if(child){selectBlock(child.id);fullSignature='';refresh();}
 });
 $('dmIntervals').addEventListener('click',e=>{const b=e.target.closest('[data-interval]');if(b){selectBlock(b.dataset.interval);fullSignature='';refresh();}});
 $('dmEditSelected').addEventListener('click',()=>{const b=getSelected();if(b)openBlock(b.id);});
 $('dmScrollNow').addEventListener('click',()=>{$('dmCalendarScroll').scrollTop=Math.max(0,(currentDate===dateKey()?wallMinute():540)-80);});
 $('dmCalendarToday').addEventListener('click',()=>setDate(dateKey()));$('dmPreviousDate').addEventListener('click',()=>setDate(shiftDate(currentDate,-1)));$('dmNextDate').addEventListener('click',()=>setDate(shiftDate(currentDate,1)));
 $('dmReminderOpen').addEventListener('click',()=>{openWorkspaceSettings();$('dmReminderSettings').scrollIntoView({block:'nearest'});});
 $('dmTakeBreak').addEventListener('click',takeBreak);
 $('dmSnooze').addEventListener('click',()=>{care().anchorMs=autoWork()-state.ui.reminderInterval*60000+5*60000;hideReminder();save();});
 $('dmReminderDismiss').addEventListener('click',()=>{wellness=null;resetCare();hideReminder();save();});
 $('dmOfflineSettings').addEventListener('click',()=>{$('workspaceSettings').close();window.MetronPWA?.open();});
 // Minimal activity labels remain neutral for non-work time.
 const orig=renderMinimalTimerState;renderMinimalTimerState=function(){orig();const b=getSelected();if(b&&!FOCUS_TYPES.has(b.type)&&b.type!=='break'){$('minimalPhoneText').textContent='Make room for this part of your day.';if(!b.done&&!runningFor(b))$('minimalToggleText').textContent=b.remainingMs<b.minutes*60000?'Resume':'Start activity';}};
 window.Metron={refresh,refreshMode,changed,openActivity,fillSettings,readSettings,tick,lock,cancelWellnessBreak};
 refresh();fillSettings();
})();

/* Optional presentation layer. All core editors remain available if it cannot load. */
(() => {
 'use strict';
 if (window.MetronPortable || !document.currentScript?.src) return;
 const base = new URL('.', document.currentScript.src);
 const css = document.createElement('link'); css.rel = 'stylesheet';
 css.href = new URL('clarity.css?v=20261207.1', base).href; document.head.append(css);
 const load = () => {
  if (window.MetronUX || document.getElementById('metronClarityScript')) return;
  const script = document.createElement('script'); script.id = 'metronClarityScript';
  script.src = new URL('clarity.js?v=20261214.1', base).href;
  script.onerror = () => console.warn('Metron: the simplified layout could not load; the original controls remain available.');
  document.body.append(script);
 };
 if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load, {once:true}); else load();
})();
