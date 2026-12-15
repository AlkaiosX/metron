/* Join Plan, Focus and Progress without adding another save step or a network dependency. */
(() => {
  'use strict';
  const P = window.MetronPaceCore, I = window.MetronWorkInsights, L = window.MetronGoalLabels;
  if (!P || !I || !L || window.MetronPace) return;
  const by = id => document.getElementById(id), E = escapeHtml;
  const labels = {deep:'Deep',shallow:'Shallow',unknown:'Unlabelled'};
  const mins = n => E(duration(n*60000));
  const short = d => prettyDate(d,{day:'numeric',month:'short'});
  const classification = g => g?.pace?.label && g.pace.label !== 'auto' ? g.pace.label : L.classify(g?.text).label;
  const labelFor = (day,g) => g.label || classification(day.priorities.find(x=>x.id===g.id) || g);
  const adminTime = (day,key) => day.blocks.reduce((a,b)=>a+(b.type==='admin'?blockTime(b,key):0),0)
    + (day.replannedBlocks||[]).reduce((a,b)=>a+(b.type==='admin'?b.trackedMs:0),0);
  const report = date => I.report(state,date,labelFor,focusTime,adminTime);
  const profile = () => P.profile(state.pace,dateKey());
  const modeName = p => P.modes[p.mode][0];
  const hours = p => p.mode === 'habit' ? mins(p.habit)+' daily' : p[p.mode].start+'–'+p[p.mode].end;
  const button = (action,text,cls='text-btn') => '<button type="button" class="'+cls+'" data-pace="'+action+'">'+text+'</button>';
  const last = new WeakMap();
  function paint(node,html) {
    if (last.get(node) === html) return;
    const dayOpen=node.querySelector('.pace-day-mix')?.open;
    const prior=node===progress && by('paceGoalDate');
    const focused=prior && document.activeElement===prior;
    node.innerHTML = html; last.set(node,html);
    if(dayOpen && node.querySelector('.pace-day-mix'))node.querySelector('.pace-day-mix').open=true;
    const picker=node===progress && by('paceGoalDate');
    if (picker) {
      if (prior && prior.dataset.anchor===picker.dataset.anchor) picker.value=prior.value;
      showGoalTimes(picker);
      if (focused) picker.focus({preventScroll:true});
    }
  }
  function mount(id,parent,after) {
    const node = document.createElement('section');
    node.id=id; node.className='pace-surface';
    parent.insertBefore(node, after ? after.nextSibling : parent.firstChild);
    return node;
  }
  const profiles = mount('paceProfiles',by('systemView'),by('systemView').querySelector('.page-intro'));
  const progress = mount('paceProgress',by('weeklyView'),by('weeklyView').querySelector('.page-intro'));
  const dialog = document.createElement('dialog');
  dialog.id='paceDialog'; dialog.setAttribute('aria-labelledby','paceDialogTitle');
  document.body.append(dialog);
  let frame=0, editor=null, lastMinute='';
  function changed() {
    if (frame) return;
    frame=requestAnimationFrame(()=>{frame=0; refresh();});
  }
  function tick() {
    const now = Math.floor(Date.now()/60000);
    if (now !== lastMinute) { lastMinute=now; changed(); }
  }
  function commit(p) {
    if (ThesisCloud.locked || ThesisCloud.pending || saveBlocked) return false;
    const owner=state, before=owner.pace;
    owner.pace=P.normalize(p);
    try {
      save();
      if (state===owner && storageOK && !ThesisCloud.pending && !ThesisCloud.locked && !saveBlocked) return true;
    } catch (_) { storageOK=false; }
    if (owner===state) {
      if (before===undefined) delete owner.pace; else owner.pace=before;
      try { ThesisCloud.queue(owner); } catch (_) {}
    }
    changed(); return false;
  }
  const failure='Could not save this change. Check local saving and try again.';
  function show(title,contents,submit) {
    dialog.innerHTML = `<form id="paceForm"><div class="modal-head"><h2 id="paceDialogTitle">${E(title)}</h2>
      <button class="icon-btn" type="button" aria-label="Close" data-pace="close">${icon('x')}</button></div>
      <div class="pace-body">${contents}<p id="paceError" role="alert"></p>
        <div class="pace-actions">${button('close','Cancel','btn')}<button class="btn primary" id="paceSave" type="submit">${submit}</button></div>
      </div></form>`;
    dialog.showModal();
  }
  function segments(mode,edit) {
    return `<div class="pace-modes" role="group" aria-label="Work profile">${Object.entries(P.modes).map(([k,[label,desc]])=>
      `<button type="button" data-pace="${edit?'select':'open'}-${k}" aria-pressed="${mode===k}" aria-description="${E(desc)}">${label}<span role="tooltip" aria-hidden="true">${E(desc)}</span></button>`).join('')}</div>`;
  }
  function openProfile(mode) {
    const p=profile();
    editor={owner:state,mode:mode||p.mode,kind:'profile',date:dateKey()};
    const fields = ['balanced','max'].map(k=>`<section class="pace-range" data-range="${k}">
      <div class="pace-fields"><label>Start work<input id="paceStart-${k}" type="time" required value="${p[k].start}"></label>
      <label>Finish by<input id="paceEnd-${k}" type="time" required value="${p[k].end}"></label></div>
      ${k==='max'?`<label>Last day of Max-out<input id="paceUntil" type="date" required min="${dateKey()}" max="2200-12-31" value="${p.until>=dateKey()?p.until:shiftDate(dateKey(),27)}"></label>`:''}</section>`).join('');
    show('Choose your pace',segments(editor.mode,true)+`<p id="paceExplain"></p>${fields}
      <section data-range="habit"><label>Daily minimum in minutes<input type="number" id="paceHabit" min="1" max="1440" step="1" required value="${p.habit}"></label></section>
      <p class="pace-muted">Your profile guides new plans and reminders. Timers, existing blocks and breaks stay as they are.</p>`,'Save profile');
    switchMode(editor.mode);
  }
  function switchMode(k) {
    editor.mode=k;
    dialog.querySelectorAll('.pace-modes button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.pace==='select-'+k)));
    dialog.querySelectorAll('[data-range]').forEach(n=>{
      n.hidden=n.dataset.range!==k;
      n.querySelectorAll('input').forEach(x=>x.disabled=n.hidden);
    });
    by('paceExplain').textContent=P.modes[k][1]; by('paceError').textContent='';
  }
  function badge(goal) {
    const label=classification(goal), p=goal.pace;
    const target=p?.target ? mins(p.target) : p?.min ? 'min '+mins(p.min) : '+ time';
    return `<button type="button" class="pace-badge" data-pace-goal="${E(goal.id)}" title="Change work type or time target" aria-label="Edit work type and time for ${E(goal.text)}"><span class="pace-${label}">${labels[label]}</span><span>${target}</span></button>`;
  }
  function openGoal(id) {
    const date=window.MetronGoals.selectedDate, goal=state.days[date]?.priorities.find(g=>g.id===id);
    if (!goal) return;
    const guess=L.classify(goal.text), prefs=goal.pace;
    editor={owner:state,date,goal,kind:'goal'};
    show('Goal settings',`<strong class="pace-goal-name">${E(goal.text)}</strong>
      <label>Work type<select id="paceType"><option value="auto">Automatic · ${labels[guess.label]}</option>
        <option value="deep">Deep work</option><option value="shallow">Shallow work</option><option value="unknown">Unlabelled</option></select></label>
      <p class="pace-muted">${guess.match ? 'Matched “'+E(guess.match)+'” in '+E(guess.domain)+'.' : guess.domain==='Mixed'?'This title includes both deep and shallow tasks.':'No single clear match.'} You can change the label for this goal.</p>
      <div class="pace-fields"><label>Minimum (min)<input type="number" id="paceMin" placeholder="Optional" min="1" max="1440" step="1" value="${prefs?.min||''}"></label>
      <label>Target (min)<input type="number" id="paceTarget" placeholder="Optional" min="1" max="1440" step="1" value="${prefs?.target||''}"></label></div>
      <div class="pace-presets" role="group" aria-label="Set target minutes">${[15,30,60,90,120,180].map(n=>button('preset-'+n,mins(n),'btn')).join('')}</div>
      <p class="pace-muted">Unchecked goals carry over to the next day. Tick a goal off when you finish it, even if you reached its time target earlier.</p>`,'Save goal');
    by('paceType').value=prefs?.label||'auto';
  }
  dialog.addEventListener('close',()=>{ if (!dialog.open) { editor=null; dialog.replaceChildren(); } });
  dialog.addEventListener('submit',e=>{
    e.preventDefault();
    const ctx=editor, err=s=>by('paceError').textContent=s;
    if (!ctx || ctx.owner!==state || ThesisCloud.pending || ThesisCloud.locked || saveBlocked) return err(failure);
    if (ctx.kind==='adjust') {
      const p=profile(), task=p.trials[ctx.key], title=by('paceTrialText').value.trim().slice(0,180);
      if (!task || task.status!=='active' || !title) return err('Enter a change for an active experiment.');
      task.title=title; task.status='adjust';
      const start=monday(dateKey());
      if (ctx.key===shiftDate(start,-7) && !p.trials[start]) p.trials[start]={title,status:'active'};
      if (!commit(p)) return err(failure);
    } else if (ctx.kind==='goal') {
      const min=Number(by('paceMin').value), target=Number(by('paceTarget').value), day=state.days[ctx.date];
      if (!day?.priorities.includes(ctx.goal)) return err('This goal changed. Reopen its settings.');
      if ([min,target].some(n=>!Number.isInteger(n)||n<0||n>1440) || (min && target && min>target))
        return err('Use whole minutes and a minimum no greater than the target.');
      const {pace:old,...base}=ctx.goal;
      const updated={...base,...P.goalPrefs({min,target,label:by('paceType').value})};
      const result=commitGoalList(ctx.date,day.priorities.map(g=>g===ctx.goal?updated:g),'Goal updated.',ctx.goal.id);
      if (!result.ok) return err(result.message);
      window.MetronGoals.render(true);
    } else {
      if (ctx.date!==dateKey()) return err('The date changed. Reopen profiles.');
      const p=profile(), k=ctx.mode;
      p.mode=k; p.configured=true;
      if (k==='habit') {
        p.habit=Number(by('paceHabit').value);
        if (!Number.isInteger(p.habit)||p.habit<1||p.habit>1440) return err('Use a minimum of 1–1,440 minutes.');
      } else {
        const start=by('paceStart-'+k).value, end=by('paceEnd-'+k).value;
        if (!validTime(start)||!validTime(end)||start>=end) return err('Choose a finish later on the same day.');
        p[k]={start,end};
        if (k==='max') {
          p.until=by('paceUntil').value;
          if (!validDate(p.until)||p.until<dateKey()) return err('Choose today or a later date.');
        }
      }
      if (!commit(p)) return err(failure);
    }
    dialog.close(); refresh();
  });
  function resume(selected) {
    const node=by('paceResume'), goal=selected && state.days[currentDate]?.priorities.find(g=>g.id===selected.id);
    node.hidden=!goal;
    if (!goal) {paint(node,'');return;}
    const g=goalChoices(currentDate).find(x=>x.id===goal.id);
    const info=P.stepInfo(state.days,currentDate,g), step=info?.text;
    const stepLabel=info && info.date!==currentDate ? (info.finished?'From completed goal · ':'From ')+short(info.date) : 'Next';
    const tip=I.obstacle(state,currentDate,(d,s,k)=>P.matches(d,s,k,currentDate,g,state.days[currentDate]));
    const remaining=g.pace?.target ? Math.max(0,g.pace.target*60000-g.trackedMs) : null;
    const time=remaining===0?'Target reached':remaining ? E(duration(remaining))+' left' : g.trackedMs ? E(duration(g.trackedMs))+' recorded':'';
    const label=classification(g);
    paint(node,`<span class="pace-${label}">${labels[label]} work</span>${time?' · '+time:''}
      ${step?'<div class="pace-next"><b>'+E(stepLabel)+'</b> '+E(step)+'</div>':''}
      ${tip?'<div class="pace-nudge" title="'+E(tip.reason)+'">'+E(tip.action)+'</div>':''}`);
  }
  function mix(period,compact=false) {
    const {totalMs,deepMs,shallowMs,unknownMs,deepPct}=period;
    if (!totalMs) return '<p class="pace-muted">Your work mix will appear as you log time.</p>';
    const pct=ms=>(100*ms/totalMs).toFixed(3);
    return `<div class="pace-mix"><div class="pace-line"><strong>${deepPct}% deep</strong><span>${E(duration(totalMs))} work</span></div>
      <div class="pace-bar" aria-hidden="true"><i style="width:${pct(deepMs)}%"></i><i style="width:${pct(shallowMs)}%"></i></div>
      ${compact?'':`<div class="pace-legend"><span>Deep ${E(duration(deepMs))}</span><span>Shallow ${E(duration(shallowMs))}</span><span>Unlabelled ${E(duration(unknownMs))}</span></div>`}</div>`;
  }
  function status(p,day) {
    if (p.mode==='habit') return day.totalMs>=p.habit*60000?'Daily minimum reached.':E(duration(p.habit*60000-day.totalMs))+' to your minimum.';
    if (!p.configured) return 'Set your work hours.';
    const current=wallMinute(dateKey()), r=p[p.mode];
    if (current>=timeToMinutes(r.end)) return 'Your workday is over. Enjoy your time off.';
    if (current<timeToMinutes(r.start)) return 'Your workday starts at '+r.start+'.';
    return p.mode==='max'?'Through '+short(p.until)+', then Balanced.':'Time off starts at '+r.end+'.';
  }
  function profileLink(p) {
    return button('profile','<strong>'+modeName(p)+'</strong><span>'+hours(p)+'</span>'+icon('chevron-right'),'pace-link');
  }
  function experiment(r,anchor) {
    const start=monday(anchor), prev=shiftDate(start,-7), p=profile(), task=p.trials[start], prior=p.trials[prev];
    const current=start===monday(dateKey()), past=start<monday(dateKey());
    const suggested=prior?.status==='keep'||prior?.status==='adjust'
      ? {title:prior.title,reason:'Continue the experiment you chose to keep or adjust.'}
      : r.experiment;
    const summary=q=>q.days?`${q.days}d · ${E(duration(q.deepMs))} deep · ${q.done}/${q.goals} goals · ${q.rated?q.great+'/'+q.rated+' great':'no ratings'}`:'No logged work';
    const review=(x,k)=>`<div class="pace-line pace-review"><strong>${E(x.title)}</strong>
      ${x.status==='active'?`<div>${button('keep-'+k,'Keep')}${button('adjust-'+k,'Adjust')}${button('drop-'+k,'Drop')}</div>`:'<small>'+E(({keep:'Kept',adjust:'Adjusted',drop:'Dropped'})[x.status])+'</small>'}</div>`;
    if (!current && !task) return '';
    return `<section class="pace-trial"><h3>Weekly experiment</h3>
      ${current && prior?.status==='active'?'<p>Review last week’s trial</p>'+review(prior,prev):''}
      ${task?review(task,start):`<div class="pace-line"><strong>${E(suggested.title)}</strong>${button('trial','Try this week','btn')}</div><p>${E(suggested.reason)}</p>`}
      <div class="pace-compare"><span>${past?'Week':'So far'}</span><b>${summary(r.week)}</b><span>Prior week</span><b>${summary(r.previous)}</b></div>
      <small>Same weekdays · active days, deep time, completed goals and eligible deep-work ratings. Other factors can affect the comparison.</small></section>`;
  }
  // The day picker only changes the readout. Grid buttons still open that day's Plan.
  function showGoalTimes(picker) {
    const day=picker.value;
    if (!validDate(day)) return;
    const label=day===dateKey()?'Today':short(day);
    for (const card of progress.querySelectorAll('.pace-goal-card')) {
      const cell=card.querySelector(`[data-pace-date="${day}"]`);
      card.querySelector('dt').textContent=label;
      card.querySelector('dd').textContent=cell?.dataset.goalTime||'0m';
    }
    for (const header of progress.querySelectorAll('[data-goal-column]'))
      header.classList.toggle('is-selected',header.dataset.goalColumn===day);
  }
  progress.addEventListener('change',event=>{
    if (event.target.id==='paceGoalDate') showGoalTimes(event.target);
  });
  let goalPage=0, goalAnchor='';
  function consistency(start,limit,anchor) {
    const keys=Array.from({length:7},(_,i)=>shiftDate(start,i)), rows=P.consistency(state.days,keys,dateKey());
    const marks={rest:'–',target:'✓',minimum:'◐',worked:'•',done:'✓',missed:'×',planned:'○'};
    const dates=keys.map(short), days=keys.map(k=>prettyDate(k,{weekday:'narrow'}));
    if (anchor) {
      if (goalAnchor!==anchor) {goalAnchor=anchor;goalPage=0;}
      goalPage=Math.max(0,Math.min(goalPage,Math.ceil(rows.length/limit)-1));
    }
    const from=anchor?goalPage*limit:0, end=Math.min(from+limit,rows.length);
    const heading=anchor?`<header class="pace-goal-header">
      <label>Time for <select id="paceGoalDate" data-anchor="${anchor}">${keys.map(k=>
        `<option value="${k}"${k===anchor?' selected':''}>${k===dateKey()?'Today · ':''}${prettyDate(k,{weekday:'short',day:'numeric',month:'short'})}</option>`).join('')}</select></label>
      <div class="pace-goal-week" aria-hidden="true">${keys.map((k,i)=>`<span data-goal-column="${k}">${days[i]} ${dateObj(k).getDate()}</span>`).join('')}</div>
      </header>`:`<div>Week of ${short(start)}</div>${days.map(d=>'<div>'+d+'</div>').join('')}`;
    const records=rows.slice(from,end).map(row=>{
      const title=E(row.title);
      const cells=row.cells.map((c,i)=>{
        const time=window.MetronGoals.timeLabel(c?.ms||0);
        const desc=dates[i]+' · '+row.title+' · '+(c?c.status+' · '+time+(c.done?' · complete':''):'not scheduled')+' · Open in Plan';
        return `<button class="pace-day is-${c?.status||'off'}" type="button" title="${E(desc)}" aria-label="${E(desc)}" data-pace-date="${keys[i]}" data-goal-time="${E(time)}">${c?marks[c.status]:'–'}</button>`;
      }).join('');
      if (!anchor) return `<b title="${title}">${title}</b>${cells}`;
      return `<article class="pace-goal-card"><div><h4>${title}</h4>
        <dl><div><dt></dt><dd></dd></div><div><dt>All time</dt><dd>${E(window.MetronGoals.timeLabel(row.totalMs))}</dd></div></dl></div>
        <div class="pace-goal-week">${cells}</div></article>`;
    }).join('');
    const pages=rows.length<=limit?'':!anchor?button('progress','All '+rows.length+' goals'):
      `<div class="pace-line"><button type="button" class="text-btn" data-pace="goals-prev" ${from?'':'disabled'}>Previous</button>
       <span>${from+1}–${end} of ${rows.length} goals</span>
       <button type="button" class="text-btn" data-pace="goals-next" ${end===rows.length?'disabled':''}>Next</button></div>`;
    return `<section class="pace-consistency"><div class="pace-line"><h3>Goal consistency</h3>${button('ahead','Plan ahead')}</div>
      ${!rows.length?'<p>Add a goal in Plan to see its progress here.</p>':
       `<div class="pace-matrix${anchor?' pace-goal-history':''}">${heading}${records}</div>${pages}
       <p>✓ Target or done · ◐ Minimum · • Worked · × Missed · ○ Planned · – Off</p>
       <small>${anchor?'All time includes confirmed goal time across weeks. ':''}Select a day’s mark to open its goals in Plan.</small>`}</section>`;
  }
  function refresh() {
    if (ThesisCloud.locked) return;
    const today=dateKey(), p=profile(), date=window.MetronGoals?.selectedDate||currentDate;
    const selectedProfile=P.profile(state.pace,date);
    const action=button('profile',modeName(selectedProfile)+' · '+hours(selectedProfile),'pace-profile-btn');
    if (currentView==='daily') {
      const r=report(currentDate);
      const off=currentDate===today && p.configured && p.mode==='balanced' && wallMinute(today)>=timeToMinutes(p.balanced.end);
      by('paceFocus').closest('.focus-totals').classList.toggle('pace-finished',off);
      paint(by('paceFocus'),`${profileLink(p)}${currentDate===today?'<p>'+status(p,r.today)+'</p>':''}
       <button class="pace-to-review" data-pace="progress" type="button" aria-label="View progress and work mix">${mix(r.today,true)}<span>View progress ${icon('chevron-right')}</span></button>`);
    }
    const goals=state.days[date]?.priorities||[], target=goals.reduce((sum,g)=>sum+(g.pace?.target||0),0);
    const cap=selectedProfile.mode==='habit'?null:timeToMinutes(selectedProfile[selectedProfile.mode].end)-timeToMinutes(selectedProfile[selectedProfile.mode].start);
    const planTitle=target ? mins(target)+' in targets'+(cap && target>cap?' · More than your work window':'') : 'Select a label to set time or change work type.';
    const planDay=state.days[date], hoursWindow=selectedProfile[selectedProfile.mode];
    let outside=0;
    if (planDay && date>=today && selectedProfile.configured && selectedProfile.mode!=='habit') {
      const open=timeToMinutes(hoursWindow.start), close=timeToMinutes(hoursWindow.end);
      const schedule=scheduleSlots(planDay,date);
      outside=schedule.filter(slot=>{
        const b=planDay.blocks.find(x=>x.id===slot.id);
        return b && !b.done && (FOCUS_TYPES.has(b.type)||b.type==='admin') && (slot.start<open||slot.end>close);
      }).length;
    }
    const hoursNotice=outside ? '<p id="paceHoursNotice">'+outside+' work block'+(outside===1?' is':'s are')+
      ' outside '+modeName(selectedProfile)+' hours. '+(date===currentDate ? button('review','Review schedule') : 'Check this date in Calendar.')+'</p>' : '';
    const intent=selectedProfile.trials[monday(date)];
    const reminder=intent && intent.status!=='drop' ? '<p class="pace-trial-reminder"><b>This week</b> '+E(intent.title)+'</p>' : '';
    paint(by('pacePlan'),`<div class="pace-tools">${action}
     ${currentDate===date && date>=today?button('quick','Suggest blocks'):''}${button('ahead','Plan ahead')}${button('notes','Notes')}</div><small>${planTitle}</small>${hoursNotice}${reminder}`);
    if (currentView==='system') {
      const r=report(today), tip=r.obstacle;
      paint(profiles,`<div class="pace-setup">${segments(p.mode,false)}
       <div class="pace-line"><h2>${modeName(p)} · ${hours(p)}</h2>${button('profile','Edit profile')}</div>
       <p>${status(p,r.today)}</p>
       ${tip?'<div class="pace-tip"><strong>'+E(tip.action)+'</strong><small>'+E(tip.reason)+'</small></div>':''}
       <div class="pace-tools">${button('focus','Back to focus','btn primary')}${button('plan','Plan work','btn')}${button('progress','Weekly experiment')}</div></div>
       ${consistency(monday(today),5)}`);
      const details=by('systemView').querySelector('.pace-routine');
      if (details && p.mode==='habit' && !details.dataset.opened) { details.open=true; details.dataset.opened='1'; }
    }
    if (currentView==='weekly') {
      const anchor=weekStart===monday(today)?today:shiftDate(weekStart,6);
      if (!validDate(anchor)) return;
      const r=report(anchor);
      const reviewDate=monday(currentDate)===weekStart && currentDate<=anchor ? currentDate : anchor;
      const single=reviewDate===anchor?r.today:report(reviewDate).today;
      paint(progress,`<div class="pace-report"><div><h3>${weekStart===monday(today)?'Work this week':'Work mix'}</h3>
       ${mix(r.week)}<small>Only confirmed goal time is labelled. Admin blocks count as shallow.</small>
       ${single.totalMs>0 && weekStart!==anchor?'<details class="pace-day-mix"><summary>'+short(reviewDate)+' breakdown</summary>'+mix(single)+'</details>':''}</div>
       <div class="pace-window"><h3>Best-rated hours</h3><p>${E(r.peakNote)}</p>${state.assistant?.consent?.enabled ? button('plan','Open plan') : button('privacy','Planner learning settings')}</div></div>
       ${consistency(weekStart,50,reviewDate)}${weekStart<=today?experiment(r,anchor):''}`);
    }
  }
  // Preview only. Use the existing collision-aware editor and its explicit Apply.
  function suggest() {
    const p=P.profile(state.pace,currentDate);
    const now=currentDate===dateKey()?Math.ceil(wallMinute(currentDate)):0;
    const start=Math.max(now,p.mode==='habit'?0:timeToMinutes(p[p.mode].start));
    const end=p.mode==='habit'?1440:timeToMinutes(p[p.mode].end);
    const slots=scheduleSlots(getDay(),currentDate);
    const lengths=p.mode==='max'?[180,120,50,25,15]:p.mode==='habit'?[Math.min(25,p.habit),Math.min(5,p.habit)]:[120,50,25,15];
    for (const n of lengths) {
      let cursor=start;
      for (const s of [...slots].sort((a,b)=>a.start-b.start)) {
        if (cursor+n<=s.start) break;
        cursor=Math.max(cursor,s.end);
      }
      if (cursor+n>end) continue;
      const options=n>=120?{preset:'balanced',minutes:n}:{mode:'block',blockMinutes:n};
      window.MetronQuickPlan.open({...options,start:cursor}); return;
    }
    toast('No room left inside this work window. Plan ahead or adjust the profile.');
  }
  function trial(action) {
    const p=profile(), today=dateKey(), start=monday(today);
    if (action==='trial') {
      if (p.trials[start]) return;
      const prior=p.trials[shiftDate(start,-7)];
      const title=prior?.status==='keep'||prior?.status==='adjust' ? prior.title : report(today).experiment.title;
      p.trials[start]={title,status:'active'};
    } else {
      const status=action.split('-')[0], key=action.slice(status.length+1), task=p.trials[key];
      if (!task || !['keep','adjust','drop'].includes(status) || task.status!=='active') return;
      if (status==='adjust') {
        editor={owner:state, date:today, kind:'adjust', key};
        show('Adjust your experiment','<label>What will you try?<input id="paceTrialText" maxlength="180" required value="'+E(task.title)+'"></label>','Save change');
        return;
      }
      task.status=status;
      // Keeping a trial carries its reminder into this week only if no trial is running.
      if (key===shiftDate(start,-7) && status==='keep' && !p.trials[start])
        p.trials[start]={title:task.title,status:'active'};
    }
    if (!commit(p)) toast(failure); else refresh();
  }
  document.addEventListener('click',event=>{
    const el=event.target.closest?.('[data-pace],[data-pace-goal],[data-pace-date]');
    if (!el || el.disabled || ThesisCloud.locked) return;
    if (el.dataset.paceGoal) return openGoal(el.dataset.paceGoal);
    if (el.dataset.paceDate) {
      window.MetronGoals.selectDate(el.dataset.paceDate); setView('plan'); return;
    }
    const a=el.dataset.pace;
    if (a==='profile') openProfile();
    else if (a.startsWith('open-')) openProfile(a.slice(5));
    else if (a.startsWith('select-')) switchMode(a.slice(7));
    else if (a.startsWith('preset-')) by('paceTarget').value=a.slice(7);
    else if (a==='close') dialog.close();
    else if (a==='progress') {weekStart=monday(currentView==='system'?dateKey():currentDate);setView('weekly');}
    else if (a==='goals-prev' || a==='goals-next') {
      goalPage+=a==='goals-next'?1:-1;
      refresh();
      by('paceGoalDate')?.focus();
    }
    else if (a==='privacy') window.MetronAI.open('privacy');
    else if (a==='review') {
      const schedule=by('goalSchedule');
      if (schedule) {schedule.open=true;schedule.querySelector('summary')?.focus();schedule.scrollIntoView({block:'start'});}
      else setView('calendar');
    }
    else if (a==='notes') setView('notes');
    else if (a==='focus') setView('daily');
    else if (a==='plan') {
      window.MetronGoals.selectDate(currentView==='system'?dateKey():currentDate);
      setView('plan');
    }
    else if (a==='ahead') window.MetronWeekPlan.open(currentView==='plan'?window.MetronGoals.selectedDate:currentDate);
    else if (a==='quick') suggest();
    else trial(a);
  });
  function lock() {
    if (dialog.open) dialog.close();
    editor=null; goalPage=0; goalAnchor=''; dialog.replaceChildren();
    for (const el of [by('paceResume'),by('pacePlan'),by('paceFocus'),profiles,progress]) paint(el,'');
  }
  window.MetronPace={changed,refresh,badge,resume,tick,lock};
  by('handoverShortcut').hidden=currentView!=='notes';
  window.MetronGoals.render(true);
  refresh();
})();
