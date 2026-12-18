/* Metron's optional local assistant. All writes use the existing workspace
   save/sync adapter. Nothing is sent to an AI provider; proposals need approval. */
(()=>{
 'use strict';
 const P=MetronPlannerEngine,D=MetronCore,E=escapeHtml;
 const slowBreak=()=>D.quickPlanSettings(state.ui?.quickPlan).slow.introBreak;
 const thumbs={up:'<path d="M7 10v11H3V10h4Zm0 0 5-8c2 0 2 2 1 6h6c2 0 3 1 2 4l-2 7c0 1-1 2-3 2H7"/>',down:'<path d="M7 14V3H3v11h4Zm0 0 5 8c2 0 2-2 1-6h6c2 0 3-1 2-4l-2-7c0-1-1-2-3-2H7"/>',dash:'<path d="M5 12h14"/>'};
 const glyph=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${thumbs[k]}</svg>`;
 let view=null,feedbackView=null,frame=0,signature='';
 const dialog=document.createElement('dialog');dialog.id='aiDialog';dialog.className='ai-dialog';dialog.setAttribute('aria-labelledby','aiTitle');
 dialog.innerHTML=`<div class="ai-shell"><header class="ai-head"><div><span class="ai-eyebrow">METRON · YOUR DAY, WITH A LITTLE HELP</span><h2 id="aiTitle">AI planner</h2></div><span class="ai-pill">Local engine · no LLM</span><button class="icon-btn" id="aiClose" aria-label="Close planner">${icon('x')}</button></header><nav class="ai-tabs" aria-label="Planner sections" id="aiTabs"></nav><div class="ai-body" id="aiBody"></div><footer class="ai-foot"><span>No automatic changes. You approve every plan.</span><button class="btn" id="aiDone">Close</button></footer></div>`;document.body.append(dialog);
 const fd=document.createElement('dialog');fd.id='aiFeedback';fd.className='ai-dialog ai-small-dialog';fd.setAttribute('aria-labelledby','aiFeedbackTitle');document.body.append(fd);
 const dock=document.createElement('section');dock.id='aiFeedbackDock';dock.className='ai-feedback-dock';dock.setAttribute('aria-label','Feedback history');document.querySelector('.dm-day-dock').append(dock);
 const settingsButton=document.createElement('button');settingsButton.className='btn settings-backup';settingsButton.type='button';settingsButton.id='aiPrivacyOpen';settingsButton.textContent='Planner learning & privacy';$('dmOfflineSettings').after(settingsButton);
 const fresh=()=>P.normalize({});
 function data(){if(!state.assistant)state.assistant=fresh();return state.assistant;}
 function msg(s){toast(s);}
 function timeInput(m){return P.fmt(Math.min(1439,m));}
 function parseTime(s){if(!/^\d\d:\d\d$/.test(s))return NaN;const [h,m]=s.split(':').map(Number);return h<24&&m<60?h*60+m:NaN;}
 const isStarted=b=>!!(b.done||b.trackedMs>0||b.remainingMs<b.minutes*60000||b.lockedSlot||state.timer?.blockId===b.id);
 const ownFeedback=(date,target)=>data().feedback.some(r=>r.date===date&&(r.targetId===target||r.parentId===target));
 const localMinute=t=>new Date(t).getHours()*60+new Date(t).getMinutes();
 const nowMinute=()=>{const d=new Date();return d.getHours()*60+d.getMinutes();};
 const rhythmOptions=selected=>[...Object.entries(D.RHYTHMS).map(([id,r])=>`<option value="${id}" ${selected===id?'selected':''}>${E(r.name)}</option>`),`<option value="custom" ${selected==='custom'?'selected':''}>Custom (use activity editor)</option>`].join('');
 function items(date){
  const d=state.days[date];if(!d)return [];
  const slots=scheduleSlots(d,date),groups=state.planner?.days[date]||[],out=[];const grouped=new Set();
  for(const a of groups){const bs=d.blocks.filter(b=>b.activityId===a.id);if(!bs.length)continue;bs.forEach(b=>grouped.add(b.id));const spans=bs.map(b=>slots.find(s=>s.id===b.id)),start=Math.min(...spans.map(s=>s.start)),end=Math.max(...spans.map(s=>s.end));out.push({...a,start,duration:end-start,group:true,protected:a.fixed||bs.some(isStarted)||ownFeedback(date,a.id),blockIds:bs.map(b=>b.id)});}
  for(const b of d.blocks.filter(b=>!grouped.has(b.id))){const s=slots.find(s=>s.id===b.id);out.push({id:b.id,title:b.title,start:s.start,duration:s.end-s.start,category:FOCUS_TYPES.has(b.type)?'work':b.type==='break'?'relax':D.CATEGORIES[b.type]?b.type:'other',kind:FOCUS_TYPES.has(b.type)?'work':'other',rhythm:{id:'continuous'},workType:b.type,group:false,fixed:false,protected:isStarted(b)||ownFeedback(date,b.id),blockIds:[b.id]});}
  return out.sort((a,b)=>a.start-b.start);
 }
 function fingerprint(date){return JSON.stringify({items:items(date),blocks:(state.days[date]?.blocks||[]).map(b=>[b.id,b.done,isStarted(b),b.minutes,b.startMinute]),feedback:data().feedback.map(r=>[r.id,r.updatedAt]),learning:data().consent.enabled});}
 function preserved(date,mode){return items(date).filter(a=>mode==='keep'||a.protected||a.fixed);}
 function targetNotBefore(date){return date===dateKey()?nowMinute():0;}
 function open(tab='home'){
  if(ThesisCloud.locked){msg('This workspace is temporarily locked. Close and reopen the app.');return;}
  data();view={tab,profile:structuredClone(data().profile),date:currentDate<dateKey()?dateKey():currentDate,mode:'keep',preview:null,proposals:[],draftLearning:data().consent.enabled,dirty:false,owner:state};
  render();if(!dialog.open)dialog.showModal();
 }
 function close(){if(view?.dirty&&!confirm('Discard your unsaved planner changes?'))return;dialog.close();view=null;}
 function render(){
  if(!view)return;
  $('aiTabs').innerHTML=[['home','Overview'],['setup','My routine'],['learn','Patterns & trials'],['history','Feedback'],['privacy','Privacy']].map(([k,v])=>`<button type="button" class="ai-tab" data-ai-tab="${k}" aria-selected="${view.tab===k}">${v}</button>`).join('');
  ({home:renderHome,setup:renderSetup,preview:renderPreview,learn:renderLearn,history:renderHistory,privacy:renderPrivacy})[view.tab]?.();$('aiBody').scrollTop=0;
 }
 function renderHome(){
  const a=data(),history=P.analyze(a);
  $('aiBody').innerHTML=`<h3>A day that fits your life.</h3><p class="ai-lead">Start with an editable routine, or use your own feedback to try a better arrangement. Work, rest and the things you enjoy all have a place.</p><div class="ai-cards"><button class="ai-choice" data-go="setup">${icon('calendar')}<b>Make my schedule</b><span>Choose your hours and activities. Review a complete day before adding it to the calendar.</span></button><button class="ai-choice" data-go="learn">${icon('chart')}<b>Improve future days</b><span>Look for timing, rhythm and activity-order patterns. Try one change, then compare how it felt.</span></button></div><div class="ai-summary"><div><b>${history.ratings}</b><span>usable ratings</span></div><div><b>${history.days}</b><span>days with feedback</span></div><div><b>${history.insights.length}</b><span>tentative patterns</span></div></div><div class="ai-note">This “AI” button currently runs a small, transparent rules-and-feedback engine on your device. It does not use a language model, read your free-text notes, or send anything to an AI service.</div>${a.profile.configured?'<p class="ai-muted">Your routine is saved. You can change it at any time; exercise is optional, and hobbies or caring responsibilities are equally valid.</p>':'<p class="ai-muted">No exercise requirement. Music, reading, friends, caregiving, meals, errands and your own activities are available.</p>'}`;
 }
 function dayChips(days,attribute){return P.WEEK.map((name,i)=>`<button type="button" class="ai-chip" ${attribute}="${i}" aria-pressed="${days.includes(i)}" title="${name}">${name.slice(0,3)}</button>`).join('');}
 function renderSetup(){
  const p=view.profile;
  $('aiBody').innerHTML=`<div class="ai-title-row"><h3>Make room for your actual day.</h3><span class="ai-pill">1 · Routine → 2 · Review</span></div><p class="ai-lead">These are editable starting templates, not estimates of how much you should work.</p><div class="ai-fields"><label class="ai-field">Starting template<select id="aiPreset">${Object.entries(P.PRESETS).map(([k,v])=>`<option value="${k}" ${p.preset===k?'selected':''}>${v.label}</option>`).join('')}</select></label><label class="ai-field">Plan date<input type="date" id="aiDate" value="${view.date}" min="${dateKey()}"/></label><label class="ai-field">Existing calendar<select id="aiExisting"><option value="keep" ${view.mode==='keep'?'selected':''}>Keep my schedule · fill gaps</option><option value="replace" ${view.mode==='replace'?'selected':''}>Rebuild unstarted blocks</option></select><small>Keep adds around your schedule. Rebuild replaces unstarted blocks; started, completed, pinned and rated blocks stay.</small></label></div><div class="ai-fields"><label class="ai-field">My day starts<input type="time" id="aiDayStart" value="${timeInput(p.dayStart)}"/></label><label class="ai-field">My day ends<input type="time" id="aiDayEnd" value="${timeInput(p.dayEnd)}"/></label><label class="ai-field">Work budget · hours<input type="number" id="aiWorkHours" min="0" max="12" step="0.25" value="${p.workMinutes/60}"/><small>Includes focus and its breaks, including existing work breaks.</small></label><label class="ai-field">Work may start<input type="time" id="aiWorkStart" value="${timeInput(p.workStart)}"/></label><label class="ai-field">Work must end<input type="time" id="aiWorkEnd" value="${timeInput(p.workEnd)}"/></label><label class="ai-field">Focus rhythm<select id="aiRhythm">${rhythmOptions(p.rhythm.id)}</select></label></div><label class="ai-field">Usual workdays</label><div class="ai-chips" id="aiWorkDays">${dayChips(p.workDays,'data-workday')}</div><h4>What else belongs in your day?</h4><p class="ai-muted">Select only what you do. Choose days, preferred times and durations below. Pin a time when it cannot move.</p><div class="ai-chips">${P.CATALOG.map(a=>`<button class="ai-chip" type="button" data-catalog="${a.kind}" aria-pressed="${p.activities.some(x=>x.id===a.kind)}">${E(a.title)}</button>`).join('')}</div><div id="aiPreferences">${preferenceRows()}</div><details><summary class="ai-link">Other / write your own</summary><div class="ai-custom-fields"><label class="ai-field">Activity name<input id="aiCustomTitle" maxlength="120" placeholder="e.g. choir rehearsal"/></label><label class="ai-field">Category<select id="aiCustomCategory">${Object.entries(D.CATEGORIES).filter(([k])=>k!=='work').map(([k,v])=>`<option value="${k}">${E(v.name)}</option>`).join('')}</select></label><button class="btn" id="aiCustomAdd" type="button">Add</button></div></details><label class="ai-field" style="margin-top:16px">Notes for yourself · optional<textarea id="aiProfileNotes" maxlength="1000" rows="2" placeholder="Use the controls above for constraints. Free text is not interpreted by this version.">${E(p.notes)}</textarea></label><div class="ai-note"><label class="ai-check"><input type="checkbox" id="aiLearningConsent" ${view.draftLearning?'checked':''}/><span><b>Enable optional learning from my feedback.</b><br/>Store ratings, selected reasons and confirmed activity timing for up to 180 days in this workspace${ThesisCloud.local?' on this device':'; it also syncs to my account'}. No third-party tracking or LLM calls. I can pause learning or erase it in Privacy.</span></label></div><div id="aiSetupError" class="ai-inline-error" role="alert"></div><div class="ai-actions"><button type="button" class="btn" id="aiSaveRoutine">Save routine only</button><button type="button" class="btn primary" id="aiGenerate">Propose my day ${icon('chevron-right')}</button></div>`;
 }
 function preferenceRows(){return view.profile.activities.map(a=>`<div class="ai-pref-wrap" data-preference="${a.id}"><div class="ai-row preference"><div class="ai-label-name">${E(a.title)}</div><label class="ai-field">Minutes<input data-pref-duration="${a.id}" type="number" min="5" max="480" step="5" value="${a.duration}"/></label><label class="ai-field">Preferred<input data-pref-time="${a.id}" type="time" value="${timeInput(a.preferred)}"/></label><label class="ai-check"><input data-pref-fixed="${a.id}" type="checkbox" ${a.fixed?'checked':''}/>Pin time</label><button class="icon-btn" type="button" data-pref-remove="${a.id}" aria-label="Remove ${E(a.title)}">${icon('x')}</button></div><div class="ai-weekdays">${dayChips(a.days,`data-pref-day="${a.id}" data-value`)}</div></div>`).join('');}
 function captureSetup(){
  if(!$('aiPreset'))return;
  const p=view.profile;p.preset=$('aiPreset').value;p.dayStart=parseTime($('aiDayStart').value);p.dayEnd=parseTime($('aiDayEnd').value);p.workStart=parseTime($('aiWorkStart').value);p.workEnd=parseTime($('aiWorkEnd').value);p.workMinutes=Math.round(Number($('aiWorkHours').value)*60);p.notes=$('aiProfileNotes').value;
  if($('aiRhythm').value!==p.rhythm.id)p.rhythm=P.normalRhythm({id:$('aiRhythm').value});
  view.date=$('aiDate').value;view.mode=$('aiExisting').value;view.draftLearning=$('aiLearningConsent').checked;
  for(const a of p.activities){const d=dialog.querySelector(`[data-pref-duration="${a.id}"]`),t=dialog.querySelector(`[data-pref-time="${a.id}"]`),f=dialog.querySelector(`[data-pref-fixed="${a.id}"]`);if(d)a.duration=Number(d.value);if(t)a.preferred=parseTime(t.value);if(f)a.fixed=f.checked;}
 }
 function validSetup(){
  captureSetup();const p=view.profile,issues=[];
  if(!P.dayOK(view.date)||view.date<dateKey())issues.push('Choose today or a future date.');
  if(![p.dayStart,p.dayEnd,p.workStart,p.workEnd].every(Number.isInteger)||p.dayStart>=p.dayEnd||p.workStart<p.dayStart||p.workEnd>p.dayEnd||p.workStart>=p.workEnd)issues.push('Keep the work window inside your day, with start before end. Split overnight plans across two days.');
  if(!Number.isInteger(p.workMinutes)||p.workMinutes<0||p.workMinutes>720)issues.push('Choose a work budget from 0 to 12 hours.');
  if(p.activities.length>20)issues.push('Choose at most 20 routine activities.');
  if(p.activities.some(a=>!Number.isInteger(a.duration)||a.duration<5||a.duration>480||!Number.isInteger(a.preferred)))issues.push('Check activity times and durations (5–480 minutes).');
  $('aiSetupError').textContent=issues.join(' ');return !issues.length;
 }
 function saveProfile(){
  view.profile=P.normalProfile({...view.profile,configured:true});data().profile=structuredClone(view.profile);data().consent={enabled:view.draftLearning,updatedAt:Date.now(),noticeVersion:1};view.dirty=false;save();
 }
 function generate(){
  if(!validSetup())return;saveProfile();generatePreview(view.mode);
 }
 function generatePreview(mode){
  const occupied=preserved(view.date,mode),notBefore=targetNotBefore(view.date);
  view.mode=mode;view.preview=P.makePlan(view.profile,view.date,occupied,data(),{notBefore,introBreak:slowBreak()});
  Object.assign(view.preview,{occupied,notBefore,fingerprint:fingerprint(view.date),owner:state,mode,edited:false,replaced:items(view.date).length-occupied.length});
  view.tab='preview';view.dirty=true;render();
 }
 function previewContext(x){
  const messages=[],p=view.profile,cutoff=x.notBefore||0;
  if(cutoff>p.dayStart)messages.push(`Today, new blocks can start only after ${P.fmt(cutoff)}.`);
  const first=x.plan.filter(a=>a.category==='work'&&Number.isFinite(a.start)).sort((a,b)=>a.start-b.start)[0];
  if(first){
   const start=Math.max(p.workStart,p.dayStart,cutoff);let end=start;
   for(const a of x.occupied.slice().sort((a,b)=>a.start-b.start)){
    if(a.start<=end&&a.start+a.duration>end)end=a.start+a.duration;
   }
   if(end>start&&first.start>=end)messages.push(`${P.fmt(start)}–${P.fmt(end)} is already in your calendar. New work starts at ${P.fmt(first.start)}.`);
   else messages.push(`New work starts at ${P.fmt(first.start)}${first.start>start?', around the other blocks shown below':''}.`);
  }else if(x.occupied.length)messages.push('The blocks below stay in your calendar. No new work has been added.');
  return messages.join(' ');
 }
 function updatePreviewSummary(){
  const x=view?.preview;if(!x||!$('aiPreviewWork'))return;
  const valid=x.plan.every(a=>Number.isInteger(a.start)&&Number.isInteger(a.duration)&&a.duration>0&&a.duration<=720);
  if(!valid){
   $('aiPreviewWork').textContent='—';$('aiPreviewFocus').textContent='—';
   $('aiBudgetBreakdown').textContent='Enter a valid start time and duration to update the totals.';
   $('aiPreviewUnplaced').innerHTML='';return;
  }
  P.prepareSlowStart(x.plan,slowBreak());
  const b=P.workBudget(view.profile,x.date,x.occupied,x.plan),time=n=>duration(n*60000);
  $('aiPreviewWork').textContent=`${time(b.totalMinutes)} of ${time(b.targetMinutes)}`;
  $('aiPreviewFocus').textContent=time(b.focusMinutes);
  $('aiBudgetBreakdown').textContent=`${time(b.keptMinutes)} already scheduled + ${time(b.newMinutes)} new. Work totals include their breaks.`;
  $('aiPreviewContext').textContent=previewContext(x);
  const notices=[];
  if(b.shortfallMinutes){
   const reason=x.edited?'Add or extend a work block, or change your budget.':`The current blocks and remaining time before ${P.fmt(view.profile.workEnd)} do not fit the full budget.`;
   notices.push(`${time(b.shortfallMinutes)} of your work budget is still unscheduled. ${reason}`);
  }else if(b.totalMinutes>b.targetMinutes){
   notices.push(`${time(b.totalMinutes-b.targetMinutes)} over your work budget. Shorten a work block or change your budget.`);
  }
  const scheduled=new Set([...x.occupied,...x.plan].map(a=>a.preferenceId).filter(Boolean));
  for(const a of view.profile.activities.filter(a=>a.days.includes(P.weekday(x.date))&&!scheduled.has(a.id))){
   notices.push(`${a.title} · ${time(a.duration)} is not scheduled.`);
  }
  $('aiPreviewUnplaced').innerHTML=notices.length?`<div class="ai-note warning"><b>Still to review</b>${notices.map(n=>`<div>${E(n)}</div>`).join('')}</div>`:'';
 }
 function renderPreview(){
  const x=view.preview;if(!x){view.tab='setup';render();return;}
  const kept=x.occupied.slice().sort((a,b)=>a.start-b.start),canRebuild=items(x.date).some(a=>!a.protected&&!a.fixed);
  $('aiBody').innerHTML=`<div class="ai-title-row"><h3>Your day, before it becomes a plan.</h3><span class="ai-pill">${E(prettyDate(x.date,{weekday:'short',day:'numeric',month:'short'}))}</span></div>
   <p class="ai-lead">Review what stays and what will be added. Nothing changes until you choose Use this plan.</p>
   <div class="ai-summary ai-preview-summary"><div><b id="aiPreviewWork"></b><span>work + breaks · planned / budget</span></div><div><b id="aiPreviewFocus"></b><span>planned focus · kept + new</span></div><div><b>${kept.length}</b><span>existing blocks kept</span></div></div>
   <p id="aiBudgetBreakdown" class="ai-budget-breakdown" aria-live="polite"></p>
   <p id="aiPreviewContext" class="ai-plan-context"></p>
   ${kept.length?`<section class="ai-kept" aria-labelledby="aiKeptTitle"><h4 id="aiKeptTitle">Already in your calendar</h4><ul class="ai-kept-list">${kept.map(a=>`<li data-kept="${E(a.id)}"><span class="ai-kept-time">${P.fmt(a.start)}–${P.fmt(a.start+a.duration)}</span><b>${E(a.title)}</b><span class="ai-kept-meta">${duration(a.duration*60000)} · ${a.protected||a.fixed?'Protected':'Kept'}</span></li>`).join('')}</ul></section>`:''}
   <h4 class="ai-draft-heading">New blocks to add</h4>
   <div id="aiDraftRows">${x.plan.map(a=>`<div class="ai-row" data-draft="${a.id}"><label><span class="ai-row-label">${E(D.CATEGORIES[a.category]?.name||'Activity')}</span><input data-draft-title="${a.id}" maxlength="120" value="${E(a.title)}" aria-label="Activity name"/></label><label><span class="ai-row-label">Start</span><input data-draft-start="${a.id}" type="time" value="${timeInput(a.start)}" aria-label="Start time for ${E(a.title)}"/></label><label><span class="ai-row-label">Minutes</span><input data-draft-duration="${a.id}" type="number" min="1" max="720" value="${a.duration}"/></label><label class="ai-rhythm-cell"><span class="ai-row-label">${a.category==='work'?'Rhythm':'Timing'}</span>${a.category==='work'?`<select data-draft-rhythm="${a.id}">${rhythmOptions(a.rhythm.id)}</select>`:`<label class="ai-check"><input data-draft-fixed="${a.id}" type="checkbox" ${a.fixed?'checked':''}/>Pin this time</label>`}</label><button class="icon-btn" type="button" data-draft-remove="${a.id}" aria-label="Remove ${E(a.title)}">${icon('x')}</button></div>`).join('')||'<div class="ai-empty">No new blocks fit this request. Review the kept blocks and your work budget above.</div>'}</div>
   <div class="ai-actions ai-draft-actions"><button type="button" class="btn" id="aiAddDraftWork">${icon('plus')} Work block</button><button type="button" class="btn" id="aiAddDraftRest">${icon('plus')} Rest block</button></div>
   <div id="aiPreviewUnplaced" aria-live="polite"></div>
   <p class="ai-plan-help" id="aiPreviewMode">${x.mode==='replace'?`${x.replaced} unstarted block${x.replaced===1?'':'s'} will be replaced when you use this plan. Started, completed, pinned and rated blocks stay.`:'Your existing schedule stays. To rearrange it, preview a rebuild of the unstarted blocks.'}</p>
   <div id="aiPreviewError" class="ai-inline-error" role="alert"></div>
   <div class="ai-actions"><button class="btn" id="aiBackSetup">Back to routine</button>${x.mode==='keep'&&canRebuild?'<button class="btn" id="aiRebuildPreview" title="Create a new preview while keeping started, completed, pinned and rated blocks">Rebuild unstarted blocks</button>':''}<button class="btn primary" id="aiApplyPlan" ${!x.plan.length?'disabled':''}>Use this plan</button></div>`;
  updatePreviewSummary();
 }
 function capturePreview(){
  if(!view?.preview)return;for(const a of view.preview.plan){const q=selector=>dialog.querySelector(`[data-draft-${selector}="${a.id}"]`);if(q('title'))a.title=q('title').value.trim();if(q('start'))a.start=parseTime(q('start').value);if(q('duration'))a.duration=Number(q('duration').value);if(q('rhythm')&&q('rhythm').value!==a.rhythm.id)a.rhythm=P.normalRhythm({id:q('rhythm').value});if(q('fixed'))a.fixed=q('fixed').checked;}
 }
 function commitPlan(){
  if(!guardProgramBreak(view?.preview?.date))return;
  capturePreview();const x=view.preview;if(!x||ThesisCloud.locked)return;
  P.prepareSlowStart(x.plan,slowBreak());
  const error=s=>$('aiPreviewError').textContent=s;
  if(x.owner!==state||x.fingerprint!==fingerprint(x.date)){error('The calendar or feedback changed while this preview was open. Go back and regenerate; nothing has been overwritten.');return;}
  const issues=P.validatePlan(x.plan,x.occupied,{dayStart:Math.max(view.profile.dayStart,targetNotBefore(x.date)),dayEnd:view.profile.dayEnd});
  if(issues.length){error(issues.join(' '));return;}
  if(historyFullFor(x.date)){error(HISTORY_FULL);return;}
  const old=state.days[x.date],keepIds=new Set(x.occupied.flatMap(a=>a.blockIds)),remaining=(old?.blocks||[]).filter(b=>keepIds.has(b.id)),newActivities=[],newBlocks=[];
  for(const a of x.plan){const activity=D.activity({...a,id:uid(),plannerSource:'assistant'});if(!activity){error('An activity is invalid. Check its title and times.');return;}const bs=D.segments(activity).map(spec=>({...freshBlock(spec),activityId:activity.id,startMinute:activity.start+spec.offset}));newActivities.push(activity);newBlocks.push(...bs);}
  if(remaining.length+newBlocks.length>D.MAX_BLOCKS){error('This rhythm would exceed 160 intervals. Use longer rounds or fewer activities.');return;}
  // Prepare first, then commit once. No timer or tracked minutes are created.
  for(const a of x.occupied)for(const bid of a.blockIds){const b=remaining.find(b=>b.id===bid),slot=old?scheduleSlots(old,x.date).find(s=>s.id===bid):null;if(b&&slot&&!b.lockedSlot)b.startMinute=slot.start;}
  const day=getDay(x.date);day.blocks=[...remaining,...newBlocks].sort((a,b)=>(a.lockedSlot?.start??a.startMinute??0)-(b.lockedSlot?.start??b.startMinute??0));
  state.planner.days[x.date]=[...(state.planner.days[x.date]||[]).filter(a=>x.occupied.some(k=>k.id===a.id&&k.group)),...newActivities].sort((a,b)=>a.start-b.start);
  if(!day.blocks.some(b=>b.id===day.selectedId))day.selectedId=day.blocks.find(b=>!b.done)?.id||day.blocks[0]?.id||null;
  view.dirty=false;save();dialog.close();view=null;setDate(x.date);Metron.refresh();msg('Plan added. Timers have not started; no time was logged.');
 }
 function learnControls(){return `<div class="ai-fields two"><label class="ai-field">Day to improve<input type="date" id="aiImproveDate" value="${view.date}" min="${dateKey()}"/></label><div class="ai-field"><span>&nbsp;</span><button class="btn" id="aiReviewDay">Review this day</button></div></div>`;}
 function renderLearn(){
  const a=data(),analysis=P.analyze(a),plans=items(view.date);view.proposals=P.proposeChanges(plans,a,view.date,{notBefore:targetNotBefore(view.date)});view.learnFingerprint=fingerprint(view.date);view.learnOwner=state;
  $('aiBody').innerHTML=`<h3>Learn gently. Change one thing.</h3><p class="ai-lead">Compare your own rated sessions—not other people’s routines. Every suggestion is a small experiment, never a conclusion about your body or ability.</p>${!a.consent.enabled?'<div class="ai-note warning">Learning is paused or has not been enabled. Your calendar still works. Enable learning in Privacy to analyse feedback.</div>':''}<div class="ai-summary"><div><b>${analysis.ratings}</b><span>usable ratings</span></div><div><b>${analysis.days}</b><span>different days</span></div><div><b>180</b><span>day history window</span></div></div>${learnControls()}${!analysis.insights.length?`<div class="ai-empty"><b>Not enough comparable evidence yet.</b><br/>Rate a few work and non-work activities across different days and times. The engine needs at least 4 ratings on 3 days in each comparison group; many Pomodoro ratings on one day are not enough.</div>`:analysis.insights.map(i=>`<article class="ai-insight"><span class="ai-pill">${E(i.status)}</span><h4>${E(i.label)}</h4><p>${E(i.evidence)}. Weighted average ${i.a.mean.toFixed(2)} vs ${i.b.mean.toFixed(2)} on a −1 to +1 scale.${i.matched?' Comparison is balanced by time-of-day bin.':''}</p>${i.tags.length?`<p>Common selected reasons: ${E(i.tags.map(tagName).join(', '))}. These are clues, not explanations.</p>`:''}<p>Other factors may explain this pattern; missing feedback is not treated as negative.</p><button class="ai-link" data-dismiss-insight="${E(i.feature)}">Hide this suggestion</button></article>`).join('')}<h4>Possible changes for ${E(prettyDate(view.date,{weekday:'short',day:'numeric',month:'short'}))}</h4>${!view.proposals.length?`<p class="ai-muted">${!plans.length?'There is no plan on this date yet. Make a day first.':analysis.insights.length?'No supported change fits your available, unpinned slots on this day. Fixed and started blocks stay in place.':'Suggestions will appear when there is enough comparable history and a safe place to move things.'}</p>`:view.proposals.map(c=>`<article class="ai-insight"><h4>${E(c.description)}</h4><div class="ai-comparison"><div><small>Before</small>${P.fmt(c.before.start)}–${P.fmt(c.before.start+c.before.duration)} · ${E(c.before.title)}<br/>${E(D.rhythm(c.before.rhythm).name)} · ${P.focusMinutes(c.before)} focus min</div><div><small>Try instead</small>${P.fmt(c.after.start)}–${P.fmt(c.after.start+c.after.duration)} · ${E(c.after.title)}<br/>${E(D.rhythm(c.after.rhythm).name)} · ${P.focusMinutes(c.after)} focus min</div></div><p>${E(c.caveat)}</p><div class="ai-actions"><button class="btn primary" data-apply-trial="${c.id}">Approve this one change</button></div></article>`).join('')}<div id="aiLearnError" class="ai-inline-error" role="alert"></div><h4>Trials you approved</h4>${a.experiments.length?a.experiments.slice().reverse().map(e=>{const report=P.experimentReport(e,a);return `<article class="ai-insight"><span class="ai-pill">${E(e.status==='active'?report.status:e.status==='kept'?'Marked worth keeping':'Trial stopped')}</span><h4>${E(e.title)}</h4><p>${e.assignments.length} approved day${e.assignments.length===1?'':'s'} · Baseline: ${report.before.n} ratings / ${report.before.days} days. Trial: ${report.after.n} ratings / ${report.after.days} days.</p>${report.ready?`<p>Weighted before/after change: ${report.delta>=0?'+':''}${report.delta.toFixed(2)} (−1 to +1 rating scale).</p>`:''}<p>${E(report.caveat)} Reapply the same suggestion on another day to extend the same active trial.</p>${e.status==='active'?`<div class="ai-actions"><button class="btn" data-trial-stop="${e.id}">Stop trial</button><button class="btn" data-trial-keep="${e.id}">Mark worth keeping</button></div><p class="ai-muted">Stopping a trial does not undo calendar changes already approved.</p>`:''}</article>`;}).join(''):'<p class="ai-muted">No trials yet. Positive feedback after one change is encouraging, not proof.</p>'}<div class="ai-method"><details><summary>How are patterns weighted?</summary><p>Recent feedback has more weight (28-day half-life). Ratings within one activity share one unit of evidence; all activity ratings in one category/day are capped at two units. Small groups shrink toward neutral. Time, weekday, focus-round length and confirmed preceding activities are analysed separately. Day reflections and notes are not copied onto blocks or analysed as text.</p><p>Patterns need observations on both sides, at least 3 separate days per side and adequate effective weight. This is a transparent heuristic, not a calibrated probability, significance test or causal model. Planner engine ${P.VERSION}.</p></details></div>`;
 }
 function tagName(key){return Object.values(P.TAGS).flat().find(x=>x[0]===key)?.[1]||key;}
 async function applyTrial(id){
  if(!guardProgramBreak(view?.date))return;
  const c=view?.proposals.find(x=>x.id===id);if(!c||ThesisCloud.locked)return;
  const error=s=>$('aiLearnError').textContent=s;
  if(view.learnOwner!==state||view.learnFingerprint!==fingerprint(view.date)){error('This calendar or its feedback has changed. Review the day again before applying a suggestion.');return;}
  if(view.date<dateKey()||c.after.start<targetNotBefore(view.date)){error('This time has passed. Review another day.');return;}
  const current=items(view.date).find(a=>a.id===c.before.id);if(!current||current.protected||current.fixed){error('This activity is now protected. It was not changed.');return;}
  const other=items(view.date).filter(a=>a.id!==current.id),issues=P.validatePlan([c.after],other,{dayStart:data().profile.dayStart,dayEnd:data().profile.dayEnd});if(issues.length){error(issues.join(' '));return;}
  const d=state.days[view.date],removed=new Set(current.blockIds),a=D.activity({...c.after,id:current.id,plannerSource:'assistant'}),newBlocks=D.segments(a).map(spec=>({...freshBlock(spec),activityId:a.id,startMinute:a.start+spec.offset}));
  if(d.blocks.length-removed.size+newBlocks.length>D.MAX_BLOCKS){error('This rhythm would exceed the daily interval limit.');return;}
  let trial=data().experiments.find(e=>e.status==='active'&&e.feature===c.feature);if(!trial){trial={id:uid(),feature:c.feature,title:c.description.slice(0,180),createdOn:dateKey(),status:'active',baselineIds:c.insight.baselineIds.slice(-500),assignments:[],note:c.caveat};data().experiments.push(trial);data().experiments=data().experiments.slice(-P.CFG.maxExperiments);}
  if(trial.assignments.length>=100&&!trial.assignments.some(x=>x.date===view.date&&x.targetId===c.targetId)){error('This trial has reached its 100-session limit. Stop it before starting a fresh comparison. No blocks were changed.');return;}
  a.experimentId=trial.id;
  d.blocks=d.blocks.filter(b=>!removed.has(b.id));d.blocks.push(...newBlocks);d.blocks.sort((x,y)=>(x.lockedSlot?.start??x.startMinute??0)-(y.lockedSlot?.start??y.startMinute??0));
  state.planner.days[view.date]=[...(state.planner.days[view.date]||[]).filter(x=>x.id!==current.id),a].sort((x,y)=>x.start-y.start);
  const target=c.targetId===current.id?a:state.planner.days[view.date].find(x=>x.id===c.targetId);if(target)target.experimentId=trial.id;
  if(!trial.assignments.some(x=>x.date===view.date&&x.targetId===c.targetId))trial.assignments.push({date:view.date,targetId:c.targetId});
  if(removed.has(d.selectedId))d.selectedId=newBlocks[0].id;
  save();Metron.refresh();msg('One change approved. Rate the next sessions to see how it feels.');renderLearn();
 }
 function feedbackBlock(date,id){const day=state.days[date];return [...(day?.blocks||[]),...(day?.replannedBlocks||[])].find(b=>b.id===id);}
 function completionNoteRows(includeMirrored=false){
  const mirrored=new Map(data().feedback.filter(r=>r.scope==='interval').map(r=>[`${r.date}/${r.targetId}`,feedbackNote(r.note)])),rows=[];
  for(const [date,day]of Object.entries(state.days))for(const block of [...day.blocks,...(day.replannedBlocks||[])]){
   const marker=block.completionFeedback,note=feedbackNote(marker?.note);
   if(!marker?.answeredAt||!note||!includeMirrored&&mirrored.get(`${date}/${block.id}`)===note)continue;
   rows.push({date,blockId:block.id,title:block.title,rating:marker.rating,note,answeredAt:marker.answeredAt,token:marker.token});
  }
  return rows.sort((a,b)=>b.answeredAt-a.answeredAt||b.date.localeCompare(a.date)||a.blockId.localeCompare(b.blockId));
 }
 function localNotesHTML(){
  const rows=completionNoteRows();if(!rows.length)return '';
  return `<section class="ai-local-notes"><h3>Block notes on this device</h3><p class="ai-muted">${rows.length} notes kept with completed blocks, including check-ins made while learning was off. Notes are not analysed.</p>${rows.slice(0,20).map(r=>`<div class="ai-history-row"><div><span class="ai-muted">${E(r.date)} · Work block</span><br/><b>${E(r.title)} · ${r.rating===1?'Great':r.rating===0?'OK':'Not good'}</b><p class="ai-saved-note">${E(r.note)}</p></div><button class="icon-btn" data-local-note-delete="${E(r.token)}" data-note-date="${E(r.date)}" data-note-block="${E(r.blockId)}" aria-label="Delete note for ${E(r.title)}">${icon('trash')}</button></div>`).join('')}${rows.length>20?'<p class="ai-muted">Showing the latest 20. Export planner data for all saved block notes.</p>':''}</section>`;
 }
 function breakHistoryHTML(){
  const rows=state.breakFlow?.history||[];
  if(!rows.length)return '';
  return `<section class="ai-break-history"><h3>Break check-ins</h3><p class="ai-muted">${rows.length} saved on this device · pauses never add focused minutes</p>${rows.slice(-10).reverse().map(r=>`<div class="ai-history-row"><div><span class="ai-muted">${E(r.date)} · ${E(duration(r.durationMs))} away from the timer</span><br/><b>${E(BREAK_REASONS[r.reason]||'Other')}</b>${r.note?`<p class="ai-saved-note">${E(r.note)}</p>`:''}</div><button class="icon-btn" data-break-delete="${E(r.token)}" aria-label="Delete this break check-in">${icon('trash')}</button></div>`).join('')}${rows.length>10?'<p class="ai-muted">Showing the latest 10. Export planner data for the complete saved history.</p>':''}<p class="ai-muted">These are your recorded reasons, separate from focus ratings and timing suggestions.</p></section>`;
 }
 function renderHistory(){
  const a=data();$('aiBody').innerHTML=`<h3>Your experience, not a scorecard.</h3><p class="ai-lead">Edit or remove feedback. One saved rating per interval/activity replaces an earlier rating; it does not add another observation. Day reflections stay separate from the trend model.</p><div class="ai-history-count">${a.feedback.length} saved entries · retained for up to 180 days · newest first</div>${a.feedback.length?a.feedback.slice().reverse().map(r=>`<div class="ai-history-row"><div><span class="ai-muted">${E(r.date)} · ${r.scope==='day'?'Day reflection':r.scope==='activity'?'Whole activity':'Interval'}</span><br/><b>${E(r.title||'Reflection')} · ${r.rating===1?'Great':r.rating===0?'OK':'Not good'}</b><p>${E(r.tags.map(tagName).join(' · '))}</p>${r.note?`<p class="ai-saved-note">${E(r.note)}</p>`:''}</div><div class="ai-nowrap"><button class="icon-btn" data-edit-feedback="${r.id}" aria-label="Edit feedback for ${E(r.title)}">${icon('edit')}</button><button class="icon-btn" data-delete-feedback="${r.id}" aria-label="Delete feedback for ${E(r.title)}">${icon('trash')}</button></div></div>`).join(''):'<div class="ai-empty">No learning feedback saved yet. After each work block, answer the quick check-in. Turn learning on in Privacy to use new answers for suggestions.</div>'}`;
  $('aiBody').insertAdjacentHTML('beforeend',localNotesHTML()+breakHistoryHTML());
 }
 function renderPrivacy(){
  const a=data();$('aiBody').innerHTML=`<h3>You decide what the planner learns.</h3><p class="ai-lead">The basic planner works without feedback learning. This permission is separate from sign-in and necessary saving; there are no advertising cookies or cross-site trackers in this feature.</p><div class="ai-toggle-line"><div><b>Use my feedback for learning</b><p>Ratings, reasons, notes, confirmed activity timing and approved trials are stored with this workspace. Notes are kept for you, but not interpreted by the algorithm. Each completed work block asks for a one-tap check-in, saved on this device. “Other / add a note…” is optional. Free text is not sent to an AI provider or shared with Friends. When learning is off, new answers stay only with their blocks; no new learning records or learning timestamps are collected, and existing learning history is not used for suggestions.</p></div><label class="ai-check"><input id="aiPrivacyConsent" type="checkbox" ${a.consent.enabled?'checked':''}/><span>${a.consent.enabled?'Enabled':'Off'}</span></label></div><div class="ai-note">${ThesisCloud.local?'Local edition: data stays in this browser’s workspace. Exported files are your responsibility.':'Account edition: this information syncs to your existing account backend and can appear in workspace restore points. No AI-provider requests are made.'} The same learning settings travel with the workspace.</div><h4>Retention and deletion</h4><p class="ai-muted">Feedback and trial records older than 180 days are removed from the active workspace on loading or saving feedback. There is also a limit of 2,000 feedback records. Recent feedback counts more than older feedback. Break feedback is a separate local history, available even when learning is off, kept for up to 180 days and 500 records. Recorded break time also belongs to your daily program and remains when this feedback is deleted or expires. Block ratings and their optional notes stay with the completed blocks until you remove them or erase planner data; the learning-history retention limit does not delete those block copies.</p><div class="ai-actions" style="justify-content:flex-start"><button class="btn" id="aiExportLearning">Export planner data</button><button class="btn ai-danger" id="aiEraseLearning">Erase planner data</button></div><p class="ai-muted">Erase removes the routine profile, check-in ratings, break reasons, notes, trial history and learning timestamps from the active workspace, and switches learning off. Your calendar, recorded work and break time, and other notes remain. Previously downloaded exports and copies on another device may still contain older data; erase those separately. Do not use a shared device for private notes.</p><h4>What “AI” means here</h4><p class="ai-muted">A versioned, deterministic scheduling and weighted-feedback engine (${P.VERSION}); not a language model. No diagnosis, no automatic decisions, no population-level training, no analytics SDK. A future LLM integration would need its own disclosure and opt-in.</p><div class="ai-note warning">This control is a product privacy choice, not a certification of legal compliance. If future versions add analytics or external AI services, they will need a separate disclosure and opt-in.</div>`;
 }
 function selectedTarget(scope){
  const b=getSelected(),parent=(state.planner?.days[currentDate]||[]).find(a=>a.id===b?.activityId);
  if(scope==='day')return {date:currentDate,scope:'day',targetId:'day',parentId:'day',title:'Day reflection',category:'other',start:0,duration:1,blockIds:[]};
  if(!b)return null;
  if(scope==='activity'&&parent){const a=items(currentDate).find(a=>a.id===parent.id);return {...a,date:currentDate,scope,targetId:a.id,parentId:a.id};}
  const slot=scheduleSlots(getDay()).find(s=>s.id===b.id),category=FOCUS_TYPES.has(b.type)?'work':b.type==='break'?'relax':D.CATEGORIES[b.type]?b.type:'other';
  return {date:currentDate,scope:'interval',targetId:b.id,parentId:parent?.id||b.id,title:b.title,category,kind:parent?.kind|| (category==='work'?'work':'other'),start:slot.start,duration:b.minutes,rhythm:parent?.rhythm||{id:'continuous'},blockIds:[b.id],experimentId:parent?.experimentId||''};
 }
 function actualTimes(target){
  const bs=(state.days[target.date]?.blocks||[]).filter(b=>target.blockIds?.includes(b.id)),starts=bs.map(b=>b.actualStartedAt).filter(t=>t>0&&dateKey(new Date(t))===target.date),stops=bs.map(b=>b.actualStoppedAt|| (b.actualStartedAt&&b.done?b.completedAt:0)).filter(t=>t>0);
  if(!starts.length)return null;const start=Math.min(...starts),stop=stops.length?Math.max(...stops):0;
  if(stop<start)return null;return {start:localMinute(start),duration:Math.max(1,Math.min(1440-localMinute(start),Math.round((stop-start)/60000))),basis:'timer'};
 }
 function previousChoices(target,start){
  return items(target.date).filter(a=>a.id!==target.parentId&&!a.blockIds?.includes(target.targetId)).map(a=>{const rated=data().feedback.filter(r=>r.date===target.date&&r.scope==='activity'&&r.targetId===a.id).sort((x,y)=>y.updatedAt-x.updatedAt)[0];const observed=actualTimes({...a,date:target.date})||rated?.context;
   return {...a,observed,actualStart:observed?.start??a.start,actualDuration:observed?.duration??a.duration};}).filter(a=>a.actualStart+a.actualDuration<=start&&start-a.actualStart-a.actualDuration<=P.CFG.sequenceWindow).sort((a,b)=>(b.actualStart+b.actualDuration)-(a.actualStart+a.actualDuration));
 }
 function openFeedback(rating=0,scope='interval',old=null){
  if(!data().consent.enabled){open('privacy');return;}
  let t;
  if(old){const a=items(old.date).find(a=>a.id===old.parentId||a.id===old.targetId);t={...a,...old.context,rhythm:a?.rhythm||P.normalRhythm({id:old.context?.rhythm}),date:old.date,scope:old.scope,targetId:old.targetId,parentId:old.parentId,title:old.title,blockIds:old.scope==='interval'?[old.targetId]:a?.blockIds||[]};}
  else t=selectedTarget(scope);
  if(!t){msg('Choose a calendar activity first.');return;}
  if(t.date>dateKey()){msg('Rate activities after they happen, not future plans.');return;}
  if(state.timer?.date===t.date&&(t.scope==='day'||t.blockIds?.includes(state.timer.blockId))){msg('Pause or finish the timer before reflecting.');return;}
  const actual=t.scope==='day'?null:old?old.context:actualTimes(t);
  feedbackView={owner:state,target:t,rating:old?.rating??rating,tags:old?.tags.slice()||[],note:old?.note||'',oldId:old?.id||'',originalContext:old?.context?structuredClone(old.context):null,start:actual?.start??t.start??0,duration:actual?.duration??t.duration??1,basis:actual?.basis||'confirmed',confirmed:!!actual,previous:old?.context?.previous||null,previousKnown:old?.context?.previousKnown||false};
  if(!old&&actual){const previous=previousChoices(t,actual.start).find(a=>a.observed);if(previous){feedbackView.previous={id:previous.id,category:previous.category,kind:previous.kind||'other',gap:actual.start-previous.actualStart-previous.actualDuration,basis:previous.observed.basis||'timer'};feedbackView.previousKnown=true;}}
  renderFeedback();if(!fd.open)fd.showModal();
 }
 function ratingButtons(selected,attribute){return [[1,'up','Great'],[0,'dash','OK'],[-1,'down','Not good']].map(([value,k,label])=>`<button type="button" class="ai-rating ${value===-1?'negative':''}" ${attribute}="${value}" aria-pressed="${value===selected}" aria-label="${label}">${glyph(k)}<span>${label}</span></button>`).join('');}
 function renderFeedback(){
  const f=feedbackView,t=f.target,type=f.rating===1?'positive':f.rating===0?'neutral':'negative',choices=previousChoices(t,f.start),existing=f.previous?.id;
  fd.innerHTML=`<div class="ai-shell"><header class="ai-head"><div><span class="ai-eyebrow">A QUICK CHECK-IN</span><h2 id="aiFeedbackTitle">How did that feel?</h2></div><button class="icon-btn" id="aiFeedbackClose" aria-label="Close feedback">${icon('x')}</button></header><div class="ai-body"><p class="ai-lead">${E(t.title)} · ${E(t.date)}</p>${!f.oldId&&getSelected()?.activityId?`<div class="ai-chips" style="margin-bottom:16px"><button class="ai-chip" data-feedback-scope="interval" aria-pressed="${t.scope==='interval'}">This interval</button><button class="ai-chip" data-feedback-scope="activity" aria-pressed="${t.scope==='activity'}">Whole activity</button><button class="ai-chip" data-feedback-scope="day" aria-pressed="${t.scope==='day'}">Day reflection</button></div>`:''}<div class="ai-ratings">${ratingButtons(f.rating,'data-feedback-rating')}</div><p class="ai-rating-heading">${f.rating<0?'What got in the way?':f.rating>0?'What helped?':'Anything worth noting?'} <span class="ai-muted">optional · choose up to 6</span></p><div class="ai-chips ai-reasons">${P.TAGS[type].map(([key,label])=>`<button type="button" class="ai-chip" data-feedback-tag="${key}" aria-pressed="${f.tags.includes(key)}">${E(label)}</button>`).join('')}</div><label class="ai-field">A note for future you · optional<textarea id="aiFeedbackNote" maxlength="1000" rows="2" placeholder="Anything useful to remember. The engine does not analyse this text.">${E(f.note)}</textarea></label>${t.scope==='day'?'<div class="ai-note">This is a day reflection. It is not copied onto individual activities or used to infer block relationships.</div>':`<details ${!f.confirmed?'open':''}><summary class="ai-muted" style="margin-top:16px;cursor:pointer">Timing & context · ${f.basis==='timer'?'from your timer':'confirm what happened'}</summary><div class="ai-fields two"><label class="ai-field">Actual start<input type="time" id="aiFeedbackStart" value="${timeInput(f.start)}"/></label><label class="ai-field">Activity minutes<input type="number" id="aiFeedbackDuration" min="1" max="720" value="${Math.round(f.duration)}"/></label></div><label class="ai-check"><input type="checkbox" id="aiFeedbackHappened" ${f.confirmed?'checked':''}/>I did this activity at the time shown. This does not add tracked minutes.</label><label class="ai-field" style="margin-top:15px">What actually preceded it? · within 2 hours<select id="aiFeedbackPrevious"><option value="unknown" ${!f.previousKnown?'selected':''}>Unknown / don’t use sequence context</option><option value="none" ${f.previousKnown&&!f.previous?'selected':''}>No preceding activity / gap longer than 2 hours</option>${existing&&!choices.some(a=>a.id===existing)?`<option value="${existing}" selected>Saved context: ${E(P.KINDS[f.previous.kind]||'activity')} · confirmed</option>`:''}${choices.map(a=>`<option value="${a.id}" ${existing===a.id?'selected':''}>${E(a.title)} · ${a.observed?'observed':'confirm it happened'} · ${Math.round(f.start-a.actualStart-a.actualDuration)} min gap</option>`).join('')}</select><small>Choosing an activity confirms that it really happened before this session. The planner never assumes a scheduled workout happened or caused tiredness.</small></label></details>`}<div id="aiFeedbackError" class="ai-inline-error" role="alert"></div></div><footer class="ai-foot"><span>Private feedback · learning is optional</span><button type="button" class="btn primary" id="aiFeedbackSave">Save check-in</button></footer></div>`;
 }
 function captureFeedback(){
  const f=feedbackView;if(!f)return;f.note=$('aiFeedbackNote')?.value||'';
  if($('aiFeedbackStart')){const start=parseTime($('aiFeedbackStart').value),duration=Number($('aiFeedbackDuration').value);if(f.start!==start||f.duration!==duration)f.basis='confirmed';f.start=start;f.duration=duration;f.confirmed=$('aiFeedbackHappened').checked;const value=$('aiFeedbackPrevious').value;if(value==='unknown'){f.previousKnown=false;f.previous=null;}else if(value==='none'){f.previousKnown=true;f.previous=null;}else{const a=previousChoices(f.target,start).find(a=>a.id===value);if(a){f.previousKnown=true;f.previous={id:a.id,category:a.category,kind:Object.hasOwn(P.KINDS,a.kind)?a.kind:'other',gap:start-a.actualStart-a.actualDuration,basis:a.observed?.basis||'confirmed'};}else if(f.previous?.id!==value){f.previousKnown=false;f.previous=null;}}}
 }
 function saveFeedback(){
  captureFeedback();const f=feedbackView,t=f.target,error=s=>$('aiFeedbackError').textContent=s;
  if(f.owner!==state||!data().consent.enabled||ThesisCloud.locked){error('This workspace or its learning permission changed. Close and try again.');return;}
  if(ThesisCloud.pending||saveBlocked){error('Resolve the local save notice before editing feedback.');return;}
  if(t.date>dateKey()||t.scope!=='day'&&(f.start>nowMinute()&&t.date===dateKey())){error('Feedback is for activity that already happened. Check its date and start.');return;}
  if(t.scope!=='day'&&(!f.confirmed||!Number.isInteger(f.start)||!Number.isInteger(f.duration)||f.duration<1||f.start+f.duration>1440)){error('Confirm the actual timing; the activity must fit within this date.');return;}
  if(t.scope!=='day'&&t.date===dateKey()&&f.start+f.duration>nowMinute()+1){error('The end time is still in the future. Enter the time you actually spent so far.');return;}
  const r=t.rhythm||{id:'continuous'},[work,rest]=P.rhythmTimes(r);
  const snapshot=t.scope==='day'?null:{category:t.category,kind:Object.hasOwn(P.KINDS,t.kind)?t.kind:t.category==='work'?'work':'other',start:f.start,duration:f.duration,focusLength:f.originalContext?Math.min(f.originalContext.focusLength,f.duration):t.scope==='interval'?Math.min(t.duration,f.duration):Math.min(work,f.duration),breakLength:f.originalContext?.breakLength??rest,rhythm:f.originalContext?.rhythm||(r.id==='custom'?`${r.work}/${r.rest}`:r.id),basis:f.basis,previous:f.previous,previousKnown:f.previousKnown,experimentId:t.experimentId||'',targetId:t.targetId};
  const old=data().feedback.find(x=>x.date===t.date&&x.scope===t.scope&&x.targetId===t.targetId);
  const entry={id:f.oldId||old?.id||uid(),date:t.date,scope:t.scope,targetId:t.targetId,parentId:t.parentId,title:t.title,rating:f.rating,tags:f.tags,note:feedbackNote(f.note),context:snapshot,updatedAt:Date.now()};
  const owner=state,oldAssistant=state.assistant,block=t.scope==='interval'?feedbackBlock(t.date,t.targetId):null,oldMarker=block?.completionFeedback;
  try{state.assistant=P.upsert(data(),entry);}catch(e){error(e.message);return;}
  if(oldMarker?.answeredAt)block.completionFeedback={...oldMarker,rating:f.rating,note:entry.note,answeredAt:Date.now()};
  save();if(owner!==state||!storageOK||ThesisCloud.pending||ThesisCloud.locked){if(owner===state){state.assistant=oldAssistant;if(block)block.completionFeedback=oldMarker;ThesisCloud.queue(state);}error('Your check-in was not saved. Review local saving, then try again.');return;}
  fd.close();feedbackView=null;signature='';changed();if(dialog.open&&view)render();msg('Check-in saved. No focused minutes were added.');
 }
 function renderDock(){
  if(!dock)return;dock.hidden=state.ui.mode!=='full';if(dock.hidden)return;
  const b=getSelected(),enabled=data().consent.enabled,old=b?data().feedback.find(r=>r.date===currentDate&&r.scope==='interval'&&r.targetId===b.id):null;
  const answer=old?.rating??(b?.completionFeedback?.answeredAt?b.completionFeedback.rating:null);
  const sig=JSON.stringify([b?.id,b?.title,b?.done,state.timer?.blockId,currentDate,enabled,answer,data().feedback.length]);if(sig===signature)return;signature=sig;
  dock.innerHTML=`<div class="ai-feedback-top"><b>Feedback</b><button class="ai-link" id="aiDockHistory">History</button></div><p class="ai-feedback-hint">${answer!==null?`Last check-in: <b>${answer===1?'Great':answer===0?'OK':'Not good'}</b>.`:'A quick check-in appears after each work block.'}</p>${enabled?`${b?'<button class="ai-link" id="aiReviewSelected">Review this block</button> · ':''}<button class="ai-link" id="aiDayReflection">Day reflection</button>`:'<p class="ai-muted">Your check-ins stay on this device. Learning is off.</p><button class="ai-link" id="aiEnableLearning">Learning settings</button>'}`;
 }
 function changed(){if(frame)return;frame=requestAnimationFrame(()=>{frame=0;renderDock();});}
 function lock(){dialog.close();fd.close();view=null;feedbackView=null;}
 function setTab(tab){if(view.tab==='setup')captureSetup();if(view.tab==='preview'&&tab!=='preview'&&view.dirty&&!confirm('Leave this unsaved plan preview?'))return;view.tab=tab;render();}
 $('dmAIPlanner').addEventListener('click',()=>open());settingsButton.addEventListener('click',()=>{$('workspaceSettings').close();open('privacy');});
 $('aiClose').addEventListener('click',close);$('aiDone').addEventListener('click',close);dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 dialog.addEventListener('input',e=>{if(view&&['setup','preview'].includes(view.tab))view.dirty=true;if(view?.tab==='preview'&&e.target.closest('#aiDraftRows')){capturePreview();view.preview.edited=true;updatePreviewSummary();}});
 dialog.addEventListener('change',e=>{
  if(view?.tab==='preview'&&e.target.closest('#aiDraftRows')){capturePreview();view.preview.edited=true;view.dirty=true;updatePreviewSummary();}
  if(e.target.id==='aiPreset'){captureSetup();const base=P.PRESETS[e.target.value];Object.assign(view.profile,base,{preset:e.target.value});view.dirty=true;renderSetup();}
  if(e.target.id==='aiPrivacyConsent'){data().consent={enabled:e.target.checked,updatedAt:Date.now(),noticeVersion:1};save();view.draftLearning=e.target.checked;renderPrivacy();signature='';changed();}
 });
 dialog.addEventListener('click',async e=>{
  const el=e.target.closest('button');if(!el)return;
  if(el.dataset.aiTab){setTab(el.dataset.aiTab);return;}if(el.dataset.go){setTab(el.dataset.go);return;}
  const a=el.dataset;
  if(a.catalog){captureSetup();const existing=view.profile.activities.find(x=>x.id===a.catalog);view.profile.activities=existing?view.profile.activities.filter(x=>x.id!==a.catalog):[...view.profile.activities,{...structuredClone(P.CATALOG.find(x=>x.kind===a.catalog)),id:a.catalog}];view.dirty=true;renderSetup();return;}
  if(a.workday!==undefined){captureSetup();const d=Number(a.workday),days=view.profile.workDays;view.profile.workDays=days.includes(d)?days.filter(x=>x!==d):[...days,d].sort();view.dirty=true;renderSetup();return;}
  if(a.prefDay){captureSetup();const target=view.profile.activities.find(x=>x.id===a.prefDay),d=Number(a.value);target.days=target.days.includes(d)?target.days.filter(x=>x!==d):[...target.days,d].sort();view.dirty=true;renderSetup();return;}
  if(a.prefRemove){captureSetup();view.profile.activities=view.profile.activities.filter(x=>x.id!==a.prefRemove);view.dirty=true;renderSetup();return;}
  if(a.draftRemove){capturePreview();view.preview.plan=view.preview.plan.filter(x=>x.id!==a.draftRemove);view.preview.edited=true;view.dirty=true;renderPreview();return;}
  if(a.applyTrial){applyTrial(a.applyTrial);return;}
  if(a.dismissInsight){data().dismissed.push(a.dismissInsight);data().dismissed=data().dismissed.slice(-100);save();renderLearn();return;}
  if(a.trialStop||a.trialKeep){const t=data().experiments.find(x=>x.id===(a.trialStop||a.trialKeep));if(t)t.status=a.trialStop?'stopped':'kept';save();renderLearn();return;}
  if(a.editFeedback){const r=data().feedback.find(x=>x.id===a.editFeedback);if(r)openFeedback(r.rating,r.scope,r);return;}
  if(a.localNoteDelete){
   const owner=state,token=a.localNoteDelete,date=a.noteDate,blockId=a.noteBlock;
   if(!await confirmAction('Delete this block note?','Remove the text from this block and its matching learning entry. Your rating and recorded time stay unchanged.','Delete note'))return;
   if(owner!==state)return;if(ThesisCloud.pending||ThesisCloud.locked||saveBlocked){msg('Resolve the local save notice before deleting a note.');return;}
   const block=feedbackBlock(date,blockId),marker=block?.completionFeedback;
   if(!marker?.answeredAt||marker.token!==token){renderHistory();return;}
   const oldAssistant=state.assistant;block.completionFeedback={...marker,note:''};
   state.assistant={...data(),feedback:data().feedback.map(r=>r.date===date&&r.scope==='interval'&&r.targetId===blockId?{...r,note:''}:r)};
   save();if(owner!==state||!storageOK||ThesisCloud.pending||ThesisCloud.locked){if(owner===state){block.completionFeedback=marker;state.assistant=oldAssistant;ThesisCloud.queue(state);}msg('The note was not removed. Review local saving, then try again.');return;}
   renderHistory();msg('Note removed. Your rating and recorded time are unchanged.');return;
  }
  if(a.breakDelete){const owner=state,token=a.breakDelete;if(!await confirmAction('Delete this break check-in?','Remove this feedback entry and its note. Its recorded break time stays in your program, just like recorded focus time.','Delete'))return;if(owner!==state)return;if(ThesisCloud.pending||ThesisCloud.locked||saveBlocked){msg('Resolve the local save notice before deleting feedback.');return;}const oldHistory=state.breakFlow?.history;if(state.breakFlow)state.breakFlow.history=state.breakFlow.history.filter(r=>r.token!==token);save();if(owner!==state||!storageOK||ThesisCloud.pending||ThesisCloud.locked){if(owner===state&&state.breakFlow){state.breakFlow.history=oldHistory;ThesisCloud.queue(state);}msg('The break check-in was not removed. Review local saving, then try again.');return;}renderHistory();return;}
  if(a.deleteFeedback){
   const owner=state,id=a.deleteFeedback;if(!await confirmAction('Delete this check-in?','Remove it from this workspace’s feedback and recompute trends. Other exported or backed-up copies are not changed.','Delete'))return;
   if(owner!==state)return;if(ThesisCloud.pending||ThesisCloud.locked||saveBlocked){msg('Resolve the local save notice before deleting feedback.');return;}
   const oldAssistant=data(),removed=oldAssistant.feedback.find(x=>x.id===id),block=removed?.scope==='interval'?feedbackBlock(removed.date,removed.targetId):null,oldMarker=block?.completionFeedback;
   state.assistant={...oldAssistant,feedback:oldAssistant.feedback.filter(x=>x.id!==id)};if(oldMarker?.answeredAt)delete block.completionFeedback;
   save();if(owner!==state||!storageOK||ThesisCloud.pending||ThesisCloud.locked){if(owner===state){state.assistant=oldAssistant;if(block)block.completionFeedback=oldMarker;ThesisCloud.queue(state);}msg('The check-in was not removed. Review local saving, then try again.');return;}
   renderHistory();return;
  }
  switch(el.id){
   case 'aiCustomAdd':{captureSetup();const title=$('aiCustomTitle').value.trim();if(!title){$('aiCustomTitle').focus();return;}view.profile.activities.push({id:uid(),kind:'other',title,category:$('aiCustomCategory').value,duration:45,preferred:1140,fixed:false,days:[0,1,2,3,4,5,6]});view.dirty=true;renderSetup();break;}
   case 'aiSaveRoutine':if(validSetup()){saveProfile();msg('Routine saved. Your calendar has not changed.');}break;
   case 'aiGenerate':generate();break;
   case 'aiRebuildPreview':generatePreview('replace');break;
   case 'aiBackSetup':capturePreview();view.tab='setup';render();break;
   case 'aiApplyPlan':commitPlan();break;
   case 'aiAddDraftWork':case 'aiAddDraftRest':{capturePreview();const rest=el.id==='aiAddDraftRest',busy=[...view.preview.occupied,...view.preview.plan].map(a=>({start:a.start,end:a.start+a.duration})),duration=rest?30:60,start=D.nextSpace(Math.max(view.profile.dayStart,targetNotBefore(view.date)),duration,busy);view.preview.plan.push({id:uid(),title:rest?'Take a break':'Focused work',category:rest?'relax':'work',kind:rest?'relax':'work',start:start??view.profile.dayStart,duration,rhythm:rest?{id:'continuous'}:view.profile.rhythm,fixed:false});view.preview.edited=true;view.dirty=true;renderPreview();break;}
   case 'aiReviewDay':{const date=$('aiImproveDate').value;if(!P.dayOK(date)||date<dateKey()){msg('Choose today or a future day.');break;}view.date=date;renderLearn();break;}
   case 'aiExportLearning':{const blob=new Blob([JSON.stringify({app:'metron-planner',version:1,exportedAt:new Date().toISOString(),data:data(),localCheckInNotes:completionNoteRows(true),breakHistory:state.breakFlow?.history||[]},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='metron-planner-data.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);break;}
   case 'aiEraseLearning':{
    const owner=state;if(!await confirmAction('Erase optional planner data?','Your routine profile, feedback, break reasons, notes, next steps and weekly experiments will be erased from the active workspace. Calendar and tracked time stay. Earlier exported backups and copies on other devices are not erased.','Erase planner data'))break;
    if(owner!==state)break;if(ThesisCloud.pending||ThesisCloud.locked||saveBlocked){msg('Resolve the local save notice before erasing planner data.');break;}
    const oldAssistant=state.assistant,oldHistory=state.breakFlow?.history,changed=[],fields=['actualStartedAt','actualStoppedAt','feedbackRun','completionFeedback'];
    const remember=(item,keys)=>changed.push({item,keys,before:Object.fromEntries(keys.filter(key=>Object.hasOwn(item,key)).map(key=>[key,item[key]]))});
    state.assistant=fresh();if(state.breakFlow)state.breakFlow.history=[];
    if(state.pace){remember(state.pace,['trials']);state.pace.trials={};}
    for(const day of Object.values(state.days))for(const session of day.goalSessions||[]){
     if(session.step){remember(session,['step']);delete session.step;}
    }
    for(const d of Object.values(state.days))for(const b of [...d.blocks,...(d.replannedBlocks||[])]){remember(b,fields);delete b.actualStartedAt;delete b.actualStoppedAt;delete b.feedbackRun;if(b.completionFeedback?.answeredAt)delete b.completionFeedback;else if(b.completionFeedback){b.completionFeedback={...b.completionFeedback};delete b.completionFeedback.timing;}}
    for(const as of Object.values(state.planner.days))for(const a of as){remember(a,['experimentId']);delete a.experimentId;}
    save();if(owner!==state||!storageOK||ThesisCloud.pending||ThesisCloud.locked){if(owner===state){state.assistant=oldAssistant;if(state.breakFlow)state.breakFlow.history=oldHistory;for(const {item,keys,before}of changed){for(const key of keys)delete item[key];Object.assign(item,before);}ThesisCloud.queue(state);}msg('Planner data was not erased. Review local saving, then try again.');break;}
    view.profile=structuredClone(data().profile);view.draftLearning=false;renderPrivacy();msg('Planner data erased. Your calendar and recorded time remain.');break;
   }
  }
 });
 dock.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.dockRating!==undefined)openFeedback(Number(b.dataset.dockRating));else if(b.id==='aiEnableLearning')open('privacy');else if(b.id==='aiReviewSelected'){const old=data().feedback.find(r=>r.date===currentDate&&r.scope==='interval'&&r.targetId===getSelected()?.id);openFeedback(old?.rating??0,'interval',old);}else if(b.id==='aiDayReflection')openFeedback(0,'day');else if(b.id==='aiDockHistory')open('history');});
 fd.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.id==='aiFeedbackClose'){fd.close();feedbackView=null;return;}if(b.id==='aiFeedbackSave'){saveFeedback();return;}if(b.dataset.feedbackRating!==undefined){captureFeedback();feedbackView.rating=Number(b.dataset.feedbackRating);feedbackView.tags=[];renderFeedback();return;}if(b.dataset.feedbackTag){captureFeedback();const key=b.dataset.feedbackTag,t=feedbackView.tags;if(t.includes(key))feedbackView.tags=t.filter(x=>x!==key);else if(t.length<6)t.push(key);renderFeedback();return;}if(b.dataset.feedbackScope){const rating=feedbackView.rating;openFeedback(rating,b.dataset.feedbackScope);}});
 fd.addEventListener('change',e=>{if(['aiFeedbackStart','aiFeedbackDuration'].includes(e.target.id)){captureFeedback();feedbackView.previous=null;feedbackView.previousKnown=false;renderFeedback();}});
 fd.addEventListener('cancel',()=>{feedbackView=null;});
 window.MetronAI={open,changed,lock,openFeedback,items};changed();
})();
