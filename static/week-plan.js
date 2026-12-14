/* A bounded, local batch of future dates. No background job or recurring timer. */
((root) => {
  'use strict';
  const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const offsets = [-120,-90,-60,-30,-15,15,30,60,90,120];
  const clockText = n => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  const name = goal => goal.text.trim().normalize('NFC').replace(/\s+/gu,' ').toLowerCase();
  const fail = message => { throw Error(message); };

  function createPlanner(env) {
    const {core, current, today, valid, next, slots, newDay, newBlock, id, writable, persist, recover} = env;
    let undo = null;
    const read = (owner, key) => ({day:owner.days[key], groups:owner.planner.days[key]});
    const stamp = (owner, keys) => JSON.stringify(keys.map(key => read(owner,key)));
    const write = (map, key, value) => { if (value === undefined) delete map[key]; else map[key] = value; };
    const locked = (owner, key) => [owner.timer, owner.entryTimer, owner.focusReturn,
      owner.breakFlow?.ready, owner.breakFlow?.active, owner.breakFlow?.active?.resume,
      owner.breakFlow?.active?.plan].some(x => x?.date === key);
    const recorded = day => day && (day.habit?.confirmedAt || day.habit?.entryTrackedMs ||
      ['manualSessions','goalSessions','workLog','breakLog','replannedBlocks'].some(k => day[k]?.length) ||
      day.blocks.some(b => b.done || b.trackedMs || b.lockedSlot || b.completionFeedback || b.actualStartedAt ||
        b.remainingMs !== b.minutes * 60000 || b.breakExtraMs || b.workExtraMs || b.breakBeforeMs));
    const weekday = key => new Date(key+'T12:00:00').getDay();
    function planned(owner,key) {
      const mode=owner.days[key]?.habit?.mode;
      if (mode==='rest' || mode==='work') return mode==='work';
      const schedule=owner.routine?.schedule;
      if (!schedule?.length) return true;
      // Revisions are sorted chronologically by normalizeRoutine.
      let i=schedule.length-1;
      while (i>0 && schedule[i].from>key) i--;
      return schedule[i].days.includes(weekday(key));
    }
    // The checkbox row shows the union. Preview still checks each date so
    // a one-off work Saturday cannot schedule all Saturdays in the range.
    function workdays(from,to) {
      const owner=current(), selected=new Set();
      if (!valid(from) || !valid(to)) return [];
      for (let key=from,i=0; key<=to && i<84; key=next(key,1),i++) {
        if (planned(owner,key)) selected.add(weekday(key));
      }
      return [...selected].sort((a,b)=>(a+6)%7-(b+6)%7);
    }

    // Rebuild the intended schedule, leaving actual duration, delays and prior runs behind.
    function schedule(day, groups, shift, key) {
      const blocks = day.blocks.map(b => ({...b, lockedSlot:null, breakExtraMs:0, workExtraMs:0}));
      // Reflow after a long break can move individual child starts without
      // moving the parent. Only a complete rhythm is safe to repeat.
      const planned = new Map(), groupIds = new Set(groups.map(a => a.id));
      const problem = 'Incomplete activity. Choose an intact day or repeat goals only.';
      if (groupIds.size !== groups.length || blocks.some(b => b.activityId && !groupIds.has(b.activityId))) fail(problem);
      for (const group of groups) {
        const parts = core.segments(group), children = blocks.filter(b => b.activityId === group.id);
        if (children.length !== parts.length) fail(problem);
        children.forEach((child,i) => {
          const part = parts[i];
          if (part.type !== child.type || part.minutes !== child.minutes) fail(problem);
          const start = group.start + part.offset;
          planned.set(child, start);
          if (shift === 0) child.startMinute = start;
        });
      }
      const spans = slots({...day, blocks}, key).map(s => ({start:s.start+shift,end:s.end+shift}));
      let end = 0;
      for (const [i,s] of spans.entries()) {
        if (s.start < 0 || s.end > 1440 || s.end <= s.start) fail('Outside one day');
        if (s.start < end) fail('Overlapping blocks');
        if (planned.has(blocks[i]) && s.start !== planned.get(blocks[i]) + shift) fail('Activity intervals moved independently');
        end = s.end;
      }
      const activities = groups.map(a => {
        const adjusted = core.activity({...a, start:a.start+shift});
        if (!adjusted) fail('Activity crosses midnight');
        return adjusted;
      });
      return {spans, activities, time:clockText(spans[0].start)+'–'+clockText(end)};
    }

    function preview(opts) {
      const owner = current(), {from, to, source, mode, shift, weekdays, withGoals} = opts;
      const move = mode === 'move', goalsOnly = mode === 'goals';
      if (!['copy','goals','move'].includes(mode)) fail('Choose an action.');
      if (!valid(from) || !valid(to) || from <= today() || to < from) fail('Choose a future date range.');
      if (!Array.isArray(weekdays) || !weekdays.some(n => Number.isInteger(n) && n>=0 && n<=6))
        fail(opts.respectRoutine?'No workdays in this range. Pick a weekday to customise it.':'Select at least one weekday.');
      if (move && !offsets.includes(shift)) fail('Choose how far to shift the schedule.');
      const src = !move && valid(source) ? owner.days[source] : null;
      if (!move && !src) fail('Choose a day you have already planned.');
      if (mode === 'copy' && !src.blocks.length) fail('That day has no blocks. Try repeating goals only.');
      if (goalsOnly && !src.priorities.length) fail('That day has no goals.');
      const template = mode === 'copy' ? schedule(src, owner.planner.days[source] || [], 0, source) : null;
      const rows = [], changed = [];
      let dayCount = Object.keys(owner.days).length, groupCount = Object.keys(owner.planner.days).length;
      for (let key = from, i=0; key <= to; key = next(key,1), i++) {
        if (i >= 84) fail('Choose a range of up to 12 weeks.');
        if (!weekdays.includes(weekday(key))) continue;
        const {day, groups = []} = read(owner, key);
        const row = {key};
        rows.push(row);
        if (!move && key === source) row.reason = 'Source day';
        else if (locked(owner,key) || recorded(day)) row.reason = 'Work already started';
        else if (day?.habit?.mode==='rest' || (opts.respectRoutine!==false && !planned(owner,key))) row.reason = 'Rest day';
        else if (mode === 'copy' && (day?.blocks.length || groups.length)) row.reason = 'Already planned';
        else if (move && !day?.blocks.length) row.reason = 'No blocks';
        else if (move && groups.some(a => a.fixed || a.experimentId)) row.reason = 'Fixed activity or experiment';
        if (row.reason) continue;
        if (move) {
          try { row.schedule = schedule(day,groups,shift,key); }
          catch (err) { row.reason = err.message; continue; }
        } else {
          row.schedule = template;
          const existing = new Set((day?.priorities || []).map(name));
          row.goals = [];
          if (goalsOnly || withGoals) for (const goal of src.priorities) {
            if (existing.has(name(goal))) continue;
            existing.add(name(goal));
            row.goals.push(goal);
          }
          if (goalsOnly && !row.goals.length) { row.reason = 'Goals already present'; continue; }
          if (row.goals.length + (day?.priorities.length || 0) > 50) { row.reason = 'Would exceed 50 goals'; continue; }
        }
        if (!day && ++dayCount > 2000) fail('This range exceeds the daily history limit.');
        if (!owner.planner.days[key] && row.schedule?.activities.length && ++groupCount > 2000) fail('This range exceeds the activity history limit.');
        changed.push(row);
      }
      const keys = changed.map(r => r.key);
      if (!move) keys.push(source);
      return {owner, rows, changed, signature:JSON.stringify([opts, stamp(owner,keys), rows.map(r => [r.key,r.reason])])};
    }

    // Only the selected dates change. Revert both maps if local storage rejects the write.
    function commit(owner, updates) {
      if (owner !== current() || !writable()) fail('Review local saving before changing the calendar.');
      const before = updates.map(({key}) => ({key,...read(owner,key)}));
      function put(list) {
        for (const {key,day,groups} of list) {
          write(owner.days,key,day);
          write(owner.planner.days,key,groups);
        }
      }
      let restoreView;
      put(updates);
      try {
        // Saving can synchronously render the active day. Move off a removed
        // date first so getDay() cannot recreate it from the starter template.
        const selected = env.viewDate?.();
        if (selected && !owner.days[selected]) {
          const fallback = [owner.timer?.date, owner.entryTimer?.date, today()].find(k => k && owner.days[k])
            || Object.keys(owner.days)[0];
          if (!fallback) fail('No day is available to display.');
          restoreView = env.showDate(fallback);
        }
        if (persist() && owner === current() && writable()) return before;
      } catch (_) {}
      if (owner === current()) {
        put(before);
        restoreView?.();
        try { recover(owner); } catch (_) {}
      }
      fail('Calendar changes could not be saved. Check local saving and try again.');
    }

    function apply(opts, seen) {
      const plan = preview(opts), {owner} = plan;
      if (seen?.owner !== owner || seen.signature !== plan.signature) fail('The calendar changed. Review the new preview.');
      if (!plan.changed.length) fail('No eligible days in this range.');
      const updates = plan.changed.map(({key, schedule:times, goals}) => {
        const old = read(owner,key), day = old.day ? {...old.day} : newDay(owner,[]);
        // The first wellness tick otherwise initialises this field on a view
        // alone and makes undo look unsafe for an untouched batch.
        if (!day.care) day.care = {anchorMs:0,breakId:null};
        let groups = old.groups;
        if (opts.mode === 'move') {
          day.blocks = day.blocks.map((b,i) => ({...b,startMinute:times.spans[i].start}));
          const [hour,min] = day.timelineStart.split(':').map(Number);
          day.timelineStart = clockText(Math.max(0,Math.min(1439,hour*60+min+opts.shift)));
          if (times.activities.length) groups = times.activities;
        } else {
          if (opts.mode === 'copy') {
            const src = owner.days[opts.source], groupIds = new Map();
            if (times.activities.length) groups = times.activities.map(a => {
              const fresh = {...a, id:id(), experimentId:''};
              groupIds.set(a.id,fresh.id);
              return fresh;
            });
            day.timelineStart = src.timelineStart;
            day.blocks = src.blocks.map((b,i) => ({...newBlock(b), startMinute:times.spans[i].start,
              activityId:groupIds.get(b.activityId) || null}));
            day.selectedId = day.blocks[0].id;
          }
          day.priorities = [...day.priorities, ...goals.map(g => ({id:id(), text:g.text, done:false,
            ...(g.pace ? {pace:{min:g.pace.min,target:g.pace.target,label:g.pace.label}} : {})}))];
        }
        return {key,day,groups};
      });
      const before = commit(owner,updates), keys = updates.map(u => u.key);
      undo = {owner,before,keys,signature:stamp(owner,keys)};
      return keys;
    }

    const canUndo = () => undo && undo.owner === current() && undo.keys.every(k => k > today() && !locked(undo.owner,k))
      && stamp(undo.owner,undo.keys) === undo.signature;
    function revert() {
      if (!canUndo()) fail('These dates changed or started. Undo is no longer available.');
      const keys = undo.keys;
      commit(undo.owner,undo.before);
      undo = null;
      return keys;
    }
    return {preview,apply,revert,workdays,canUndo:() => !!canUndo(),lock:()=>{undo=null;}};
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports=createPlanner; return; }
  const header = document.querySelector('#calendarView .tool-view-intro');
  if (!header || root.MetronWeekPlan) return;
  const planner = createPlanner({core:MetronCore,current:()=>state,today:dateKey,valid:validDate,next:shiftDate,
    slots:baseScheduleSlots,newDay:freshDay,newBlock:freshBlock,id:uid,
    viewDate:()=>currentDate,showDate:key=>{
      // setDate pauses a live session. Undo only changes the viewed date.
      const previous={currentDate,calendarMonth,weekStart};
      currentDate=key; calendarMonth=key.slice(0,7)+'-01'; weekStart=monday(key);
      return ()=>{({currentDate,calendarMonth,weekStart}=previous);};
    },
    writable:()=>!breakSaveBlocked(),persist:()=>{save();return storageOK;},recover:owner=>ThesisCloud.queue(owner)});
  const by = id => document.getElementById(id);
  const launch = document.createElement('button');
  launch.type='button'; launch.id='weekPlanLaunch'; launch.className='btn primary';
  launch.textContent='Plan ahead'; launch.setAttribute('aria-haspopup','dialog');
  header.append(launch);
  const dialog = document.createElement('dialog');
  dialog.id='weekPlanDialog'; dialog.setAttribute('aria-labelledby','weekPlanTitle');
  dialog.innerHTML = `
    <div class="dialog-header"><h2 id="weekPlanTitle">Plan ahead</h2><button type="button" class="icon-btn" id="wpClose" aria-label="Close">×</button></div>
    <div class="modal-body">
      <div class="week-plan-options">
        <label>Action<select id="wpMode">
          <option value="copy">Repeat a day</option><option value="goals">Repeat goals only</option><option value="move">Shift scheduled blocks</option>
        </select></label>
        <label id="wpSourceLabel">Copy from<input type="date" id="wpSource"></label>
        <label id="wpShiftLabel" hidden>Shift by<select id="wpShift">${offsets.map(n=>'<option value="'+n+'">'+Math.abs(n)+' min '+(n>0?'later':'earlier')+'</option>').join('')}</select></label>
      </div>
      <label id="wpIncludeLabel"><input type="checkbox" id="wpInclude"> Include goals and their targets</label>
      <div class="week-plan-options">
        <label>From<input type="date" id="wpFrom"></label>
        <label>Through<input type="date" id="wpTo"></label>
      </div>
      <div class="week-plan-options" role="group" aria-label="Set date range from the selected start">
        ${[2,4,8,12].map(n=>'<button type="button" class="text-btn" data-wp-weeks="'+n+'">'+n+' weeks</button>').join('')}
      </div>
      <label><input type="checkbox" id="wpRoutine"> Use my routine’s workdays</label>
      <div class="week-plan-weekdays" role="group" aria-label="Weekdays">${[1,2,3,4,5,6,0].map(n=>'<label><input type="checkbox" value="'+n+'">'+days[n]+'</label>').join('')}</div>
      <p class="form-note" id="wpNote"></p>
      <strong id="wpCount" role="status"></strong>
      <div class="week-plan-summary" id="wpDates" tabindex="0" role="region" aria-label="Dates in this plan"></div>
      <p id="wpResult" role="status"></p>
      <div class="dialog-actions modal-actions"><button type="button" class="btn" id="wpUndo" hidden>Undo last change</button>
        <button type="button" class="btn primary" id="wpApply">Apply</button></div>
    </div>`;
  document.body.append(dialog);
  const choices = [...dialog.querySelectorAll('.week-plan-weekdays input')];
  let shown = null;
  function options() {
    const from=by('wpFrom').value, to=by('wpTo').value, respectRoutine=by('wpRoutine').checked;
    if (respectRoutine) {
      const selected=planner.workdays(from,to);
      for (const c of choices) c.checked=selected.includes(Number(c.value));
    }
    return {mode:by('wpMode').value,from,to,respectRoutine,source:by('wpSource').value,
      shift:Number(by('wpShift').value),withGoals:by('wpInclude').checked,weekdays:choices.filter(c=>c.checked).map(c=>Number(c.value))};
  }
  function refresh(message='', applied=null) {
    const opts = options(), moving = opts.mode==='move', count = by('wpCount'), list = by('wpDates');
    by('wpSourceLabel').hidden=moving;
    by('wpIncludeLabel').hidden=opts.mode!=='copy';
    by('wpShiftLabel').hidden=!moving;
    by('wpNote').textContent = moving ? 'Only unstarted days will move. Fixed activities and active experiments stay in place.' :
      opts.mode==='goals' ? 'Add missing goals with fresh progress. Existing goals and schedules stay in place.' :
      'Copy blocks and breaks to unscheduled days. Recorded time and check-ins stay on the original day.';
    shown=null;
    list.replaceChildren();
    by('wpResult').textContent=message;
    by('wpUndo').hidden=!planner.canUndo();
    try {
      shown=applied || planner.preview(opts);
      if (shown.rows.some(r=>r.reason==='Already planned')) {
        by('wpNote').textContent+=' Use Repeat goals only to add goals to existing plans.';
      }
      const n=shown.changed.length;
      count.textContent=n+' day'+(n===1?'':'s')+(applied?' changed · ':' to change · ')+(shown.rows.length-n)+' skipped';
      for (const row of shown.rows) {
        const item=document.createElement('div'), label=document.createElement('span'), info=document.createElement('span');
        label.textContent=prettyDate(row.key,{weekday:'short',day:'numeric',month:'short'});
        const num=row.goals?.length;
        info.textContent=row.reason || [row.schedule?.time, num ? '+'+num+' goal'+(num===1?'':'s') : ''].filter(Boolean).join(' · ');
        if(row.reason) item.className='skipped';
        else if(row.schedule && state.pace?.configured) {
          const p=MetronPaceCore.profile(state.pace,row.key);
          const range=p[p.mode];
          if (p.mode!=='habit' && row.schedule.spans.some((slot,i) => {
            const b=(moving?state.days[row.key]:state.days[opts.source]).blocks[i];
            return (FOCUS_TYPES.has(b.type)||b.type==='admin') &&
              (slot.start<timeToMinutes(range.start)||slot.end>timeToMinutes(range.end));
          })) {
            info.textContent+=' · Outside '+MetronPaceCore.modes[p.mode][0]+' hours';
            item.className='outside-profile';
          }
        }
        item.append(label,info); list.append(item);
      }
    } catch (e) { count.textContent=e.message; }
    const num=shown?.changed.length || 0;
    by('wpApply').disabled=!num || !!applied;
    by('wpApply').textContent=applied?'Applied':num?'Apply to '+num+' day'+(num===1?'':'s'):'Apply';
  }
  function open(source=currentDate) {
    const tomorrow=shiftDate(dateKey(),1);
    by('wpMode').value='copy'; by('wpShift').value='30'; by('wpInclude').checked=false;
    by('wpSource').value=validDate(source)?source:currentDate;
    by('wpFrom').min=by('wpTo').min=tomorrow;
    by('wpFrom').value=tomorrow; by('wpTo').value=shiftDate(tomorrow,13);
    by('wpRoutine').checked=true;
    refresh();
    if (!dialog.open) dialog.showModal();
  }
  function submit(revert) {
    if (!dialog.open) return;
    try {
      const viewed=currentDate;
      const keys=revert?planner.revert():planner.apply(options(),shown);
      if (viewed!==currentDate && by('wpSource').value===viewed) by('wpSource').value=currentDate;
      if (keys.includes(viewed)) { renderDaily(); renderWorkspaceNotice(); }
      else { renderRhythm(); renderSegmentWeek(); }
      refresh((revert?'Restored ':'Updated ')+keys.length+' day'+(keys.length===1?'':'s')+'.',revert?null:shown);
      if (!revert) by('wpUndo').focus();
      else by('wpApply').focus();
    } catch(e) { refresh(e.message); }
  }
  function mark(el,key,day) {
    if (!day || key<=dateKey() || el.classList.contains('has-time') || !(day.blocks.length || day.priorities.length)) return;
    const work=day.blocks.filter(b=>FOCUS_TYPES.has(b.type)).reduce((n,b)=>n+b.minutes,0);
    const summary=work ? duration(work*60000)+' planned focus' : day.blocks.length?'Scheduled activities':day.priorities.length+' planned goals';
    el.classList.add('has-plan');
    el.querySelector('.day-time').textContent=work?calendarMinutes(work*60000):day.blocks.length?'Plan':'Goals';
    el.title+=' '+summary+'.'; el.setAttribute('aria-label',el.title);
  }
  launch.addEventListener('click',()=>open());
  by('wpClose').addEventListener('click',()=>dialog.close());
  by('wpApply').addEventListener('click',()=>submit(false));
  by('wpUndo').addEventListener('click',()=>submit(true));
  for (const button of dialog.querySelectorAll('[data-wp-weeks]')) button.addEventListener('click',()=>{
    const from = by('wpFrom').value;
    if (validDate(from)) by('wpTo').value = shiftDate(from,Number(button.dataset.wpWeeks)*7-1);
    refresh();
  });
  function clearPreview() {
    shown=null;
    by('wpDates').replaceChildren();
    by('wpCount').textContent=by('wpResult').textContent='';
    by('wpApply').disabled=true;
    by('wpUndo').hidden=true;
  }
  function lock() {
    planner.lock();
    clearPreview();
    if (dialog.open) dialog.close();
  }
  dialog.addEventListener('close',()=>{ if (!dialog.open) clearPreview(); });
  function onChange(event) {
    if (!dialog.open) return;
    if (choices.includes(event.target)) by('wpRoutine').checked=false;
    refresh();
  }
  dialog.addEventListener('input',onChange);
  dialog.addEventListener('change',onChange);
  root.MetronWeekPlan={open,mark,lock};
  updateCalendarCells();
})(typeof window==='undefined' ? globalThis : window);
