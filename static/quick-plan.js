/* Short plans with an explicit choice to start over now or keep the calendar. */
(() => {
  'use strict';
  const Q = window.MetronQuickPlanCore, D = window.MetronCore;
  if (!Q || !D || window.MetronQuickPlan) return;
  const $q = id => document.getElementById(id), E = escapeHtml;
  const mins = n => duration(n * 60000);
  const time = n => n === 1440 ? '24:00' : `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  const nowMinute = () => new Date().getHours() * 60 + new Date().getMinutes();
  const slowFields = [['IntroBreak','introBreak'],['Work','work'],['Step','step'],['Max','max'],['Rest','rest'],['Long','long'],['Every','every']];
  const settings = () => Q.normalizeSettings(state.ui?.quickPlan);
  let context = null, frame = 0, errorText = '';
  const hub = document.createElement('section');
  hub.id = 'qpHub'; hub.className = 'qp-hub'; hub.setAttribute('aria-label', 'Plan the next few hours');
  hub.innerHTML = `<div class="qp-hub-top"><div><span class="qp-eyebrow">A LITTLE PLAN. ROOM TO ADAPT.</span><h2>What’s next?</h2><p>Pick the next few hours. Decide the rest later.</p></div><span class="qp-date" id="qpHubDate"></span></div>
    <div class="qp-choices">
      <button type="button" id="qpTwoHours" class="qp-choice"><span class="qp-card-icon">${icon('clock')}</span><strong>Next 2 hours</strong><span>Work and breaks, ready to add.</span><small>Choose a rhythm →</small></button>
      <button type="button" id="qpThreeHours" class="qp-choice"><span class="qp-card-icon">${icon('calendar')}</span><strong>Next 3 hours</strong><span>A little more room to focus.</span><small>Choose a rhythm →</small></button>
      <button type="button" id="qpSlow" class="qp-choice qp-gentle"><span class="qp-card-icon">${icon('sun')}</span><strong>Start slow</strong><span>Write one goal, then warm up.</span><small id="qpSlowHint">2 → 5 → 10 → 15 min</small></button>
    </div><div class="qp-hub-actions"><button type="button" class="qp-action primary" id="qpAddBlock">${icon('plus')} Add a block</button><button type="button" class="qp-action" id="qpRepeat" hidden>${icon('copy')} Same plan again</button><span class="qp-muted" id="qpHubHint">Fits around your existing blocks.</span></div>`;
  $q('planView').prepend(hub);
  const bar = document.createElement('section');
  bar.id = 'qpFocusBar'; bar.className = 'qp-focus-bar'; bar.setAttribute('aria-label', 'Quick planning');
  bar.innerHTML = `<div><strong>What’s next?</strong><span>Plan just a little ahead.</span></div><div class="qp-focus-actions"><button type="button" id="qpFocusPlan" class="qp-action">${icon('calendar')} Plan 2–3 hours</button><button type="button" id="qpFocusSlow" class="qp-action">${icon('sun')} Start slow</button><button type="button" id="qpFocusRepeat" class="qp-action" hidden>${icon('copy')} Same again</button><button type="button" id="qpFocusAdd" class="qp-action primary">${icon('plus')} Add block</button></div>`;
  $q('dailyView').prepend(bar);
  const dialog = document.createElement('dialog');
  dialog.id = 'qpDialog'; dialog.className = 'qp-dialog'; dialog.setAttribute('aria-labelledby', 'qpTitle');
  dialog.innerHTML = `<form id="qpForm"><header class="qp-dialog-head"><div><span class="qp-eyebrow" id="qpDate"></span><h2 id="qpTitle">Your next two hours</h2></div><button type="button" id="qpClose" class="icon-btn" aria-label="Close quick plan">${icon('x')}</button></header>
    <div class="qp-body"><div id="qpPlacementChoices" class="qp-placement" role="group" aria-label="When should this plan start?">
    <button type="button" id="qpPlacementNow" class="qp-placement-choice" data-qp-placement="now" aria-pressed="true"><span>Start now</span><strong id="qpNowTime"></strong><small>Replace remaining work</small></button>
    <button type="button" id="qpPlacementAfter" class="qp-placement-choice" data-qp-placement="after" aria-pressed="false"><span>After my plan</span><strong id="qpAfterTime"></strong><small>Keep existing blocks</small></button></div>
    <div class="qp-fields" id="qpPlanFields"><label>How long?<select id="qpLength"><option value="120">Next 2 hours</option><option value="180">Next 3 hours</option></select></label><label>Rhythm<select id="qpPreset"><option value="balanced">Steady · 50 / 10</option><option value="pomodoro">Short rounds · 25 / 5</option><option value="slow">Start slow · build up gradually</option></select></label></div>
    <div class="qp-fields" id="qpBlockFields" hidden><label>Kind<select id="qpBlockCategory"><option value="work">Work</option><option value="relax">Break</option><option value="life">Something else</option></select></label><label>Minutes<input id="qpBlockMinutes" type="number" min="1" max="720" step="1" value="25" required></label></div>
    <div class="qp-block-shortcuts" id="qpBlockShortcuts" hidden>${[15,25,30,50,60].map(n=>`<button type="button" data-qp-minutes="${n}">${n} min</button>`).join('')}</div>
    <div id="qpPreview" class="qp-preview" aria-live="polite"></div><p id="qpNotice" class="qp-notice" role="status"></p>
    <button type="button" id="qpShortBlock" class="qp-link" hidden>Add a shorter block instead</button>
    <details id="qpOptions" class="qp-options"><summary>Change name or start time</summary><div class="qp-options-body"><label>Name <span class="qp-muted">optional</span><input id="qpName" maxlength="120" placeholder="What are you working on?"></label><div class="qp-fields"><label>Start<select id="qpStartMode"><option value="now">Start now · replace remaining work</option><option value="after">After my plan · keep existing blocks</option><option value="custom">Choose a time · keep existing blocks</option></select></label><label id="qpStartLabel" hidden>At<input id="qpStartTime" type="time"></label></div></div></details>
    <details id="qpSlowOptions" class="qp-options" hidden><summary>Adjust Start slow</summary><div class="qp-options-body qp-slow-fields"><label>Break after goal<select id="qpSlowIntroBreak"><option value="2">2 min</option><option value="3">3 min</option><option value="4">4 min</option><option value="5">5 min</option></select></label><label>First round · min<input id="qpSlowWork" type="number" min="1" max="60" step="1"></label><label>Increase each time · min<input id="qpSlowStep" type="number" min="1" max="30" step="1"></label><label>Maximum work block · min<input id="qpSlowMax" type="number" min="1" max="180" step="1"></label><label>Short break · min<input id="qpSlowRest" type="number" min="1" max="30" step="1"></label><label>Long break · min<input id="qpSlowLong" type="number" min="2" max="60" step="1"></label><label>Long break after<select id="qpSlowEvery"><option value="3">3 work blocks</option><option value="4">4 work blocks</option><option value="5">5 work blocks</option></select></label></div></details>
    <details id="qpIntervals" class="qp-options"><summary>See every work block and break</summary><ol id="qpIntervalList" class="qp-interval-list"></ol></details>
    <p id="qpError" class="qp-error" role="alert"></p></div>
    <footer class="qp-dialog-foot"><span id="qpFootnote">Your existing blocks stay in place.</span><div><button type="button" class="qp-action" id="qpApplyStart" hidden>Add &amp; start</button><button type="submit" class="qp-action primary" id="qpApply">Add plan</button></div></footer></form>`;
  document.body.append(dialog);

  function blocked() { return ThesisCloud.locked || saveBlocked || ThesisCloud.pending; }
  function fingerprint(date = currentDate) {
    const day = state.days[date];
    return JSON.stringify([day?.blocks || [], day?.replannedBlocks || [], day?.timelineStart, day?.habit?.entryMinutes,
      state.planner?.days[date] || [], state.routine.time, state.assistant?.profile?.workStart,
      state.assistant?.feedback, state.timer, state.entryTimer, state.breakFlow?.active, state.breakFlow?.ready]);
  }
  function baseMinute(date = currentDate) {
    const preferred = state.assistant?.profile?.configured ? state.assistant.profile.workStart
      : validTime(state.routine.time) ? timeToMinutes(state.routine.time) : 540;
    return date === dateKey() ? nowMinute() : preferred;
  }
  function busySlots(date = currentDate) {
    const day = state.days[date];
    const slots = day ? scheduleSlots(day, date).map(s => ({id:s.id, start:s.start, end:s.end})) : [];
    if (date === dateKey()) for (const timer of [state.timer, state.entryTimer]) {
      if (timer?.date !== date || timer.deadline <= Date.now()) continue;
      const deadline = new Date(timer.deadline);
      const end = Math.min(1440, wallMinute(date,deadline) + (deadline.getSeconds() || deadline.getMilliseconds() ? 1 : 0));
      if (end > nowMinute()) slots.push({id:'live-timer', start:nowMinute(), end});
    }
    return slots;
  }
  function afterMinute(slots = busySlots()) { return Math.max(baseMinute(), ...slots.map(slot => slot.end)); }
  function startMode() { return $q('qpStartMode').value; }
  function startsBlocked() { return !!(state.breakFlow?.active || state.breakFlow?.ready || pendingBlockFeedback()); }
  function impactSignature(impact) {
    return JSON.stringify(impact ? [impact.removeIds,impact.archiveIds,impact.keepIds].map(ids=>[...ids].sort()) : null);
  }
  function message(text) { errorText = text; $q('qpError').textContent = text; }
  function fill() {
    const s = context.settings;
    $q('qpLength').value = s.minutes; $q('qpPreset').value = s.preset;
    for (const [suffix,key] of slowFields) $q('qpSlow' + suffix).value = s.slow[key];
    $q('qpName').value = ''; $q('qpStartMode').value = context.placement;
    $q('qpStartMode').querySelector('[value="now"]').disabled = context.mode === 'block' || context.date !== dateKey();
    $q('qpStartTime').value = time(context.customStart ?? baseMinute());
    $q('qpBlockCategory').value = 'work'; $q('qpBlockMinutes').value = String(context.blockMinutes);
    $q('qpOptions').open = context.customStart !== null;
    $q('qpSlowOptions').open = false; $q('qpIntervals').open = false;
  }
  function open(options = {}) {
    if (blocked()) { toast('Resolve the local save notice before changing your plan.'); return; }
    if (currentDate < dateKey()) { toast('Choose today or a future day to add a plan.'); return; }
    context = {owner:state, date:currentDate, mode:options.mode === 'block' ? 'block' : 'plan',
      blockMinutes:Number.isInteger(options.blockMinutes) && options.blockMinutes>0 && options.blockMinutes<=720 ? options.blockMinutes : 25,
      settings:Q.normalizeSettings({...settings(), ...options}), fingerprint:fingerprint(),
      customStart:Number.isInteger(options.start) ? options.start : null, preview:null, shortPlan:false,
      placement:Number.isInteger(options.start) ? 'custom' : options.placement === 'after' || options.mode === 'block' || currentDate !== dateKey() ? 'after' : 'now',
      trigger:document.activeElement};
    fill(); renderPreview();
    if (!dialog.open) dialog.showModal();
    $q(context.mode === 'block' ? 'qpBlockMinutes' : 'qpApply').focus();
  }
  function openBlock(start = null) { open({mode:'block', start}); }
  function repeat() { open(settings()); }
  function close() { dialog.close(); }

  function readSettings() {
    const activeSlow = context.mode !== 'block' && !context.shortPlan && $q('qpPreset').value === 'slow';
    const slow = {...context.settings.slow};
    if (activeSlow) {
      for (const [suffix,key] of slowFields) slow[key] = Number($q('qpSlow' + suffix).value);
      const good = (n,min,max) => Number.isInteger(n) && n >= min && n <= max;
      if (!good(slow.introBreak,2,5) || !good(slow.work,1,60) || !good(slow.step,1,30) || !good(slow.max,slow.work,180) ||
          !good(slow.rest,1,30) || !good(slow.long,slow.rest + 1,60) || ![3,4,5].includes(slow.every)) {
        throw Error('Check Start slow: use whole minutes, a maximum at least as long as the first block, and a long break longer than the short break.');
      }
    }
    return Q.normalizeSettings({preset:$q('qpPreset').value, minutes:Number($q('qpLength').value), slow, used:context.settings.used});
  }
  function buildPreview() {
    if (!context || context.owner !== state || context.date !== currentDate) throw Error('The day or workspace changed. Close this preview and open it again.');
    if (currentDate < dateKey()) throw Error('Choose today or a future day to add a plan.');
    const s = readSettings(); context.settings = s;
    const mode = startMode(), single = context.mode === 'block' || context.shortPlan;
    if (!['now','after','custom'].includes(mode) || mode === 'now' && (context.mode === 'block' || currentDate !== dateKey())) throw Error('Choose a valid start option for this plan.');
    let session;
    if (single) {
      const n = Number($q('qpBlockMinutes').value), category = context.shortPlan ? 'work' : $q('qpBlockCategory').value;
      if (!Number.isInteger(n) || n < 1 || n > 720) throw Error('Choose a block from 1 to 720 whole minutes.');
      if (!['work','relax','life'].includes(category)) throw Error('Choose a block kind.');
      session = {title:category === 'work' ? 'Focused work' : category === 'relax' ? 'Break' : 'Personal time',
        duration:n, requestedMinutes:n, freeMinutes:0, rhythm:D.rhythm({id:'continuous'}),
        focusMinutes:category === 'work' ? n : 0, breakMinutes:category === 'relax' ? n : 0, category};
    } else session = {...Q.makeSession(s), category:'work'};
    const slots = busySlots(); let placement, impact = null;
    if (mode === 'now') {
      const start = nowMinute(), end = start + session.duration;
      if (end > 1440) return {activity:null,segments:[],session,placement:{start:null,end:null,reason:'midnight',largestGapMinutes:1440-start},impact:null};
      impact = quickReplanImpact(currentDate,start,session.duration);
      if (impact.conflict) {
        const gap = Math.max(0,impact.conflict.start-start);
        return {activity:null,segments:[],session,placement:{start:null,end:null,reason:'protected-conflict',conflict:impact.conflict,largestGapMinutes:gap},impact};
      }
      placement = {start,end,reason:null};
    } else if (mode === 'custom') {
      const value = $q('qpStartTime').value;
      if (!validTime(value)) throw Error('Choose a valid start time.');
      const start = timeToMinutes(value), end = start + session.duration;
      if (currentDate === dateKey() && start < nowMinute()) throw Error('That time has passed. Choose Start now or a later time.');
      if (end > 1440) throw Error('This plan would cross midnight. Choose an earlier time or a shorter plan.');
      const conflict = D.overlap(start, end, slots);
      if (conflict) {
        const title = state.days[currentDate]?.blocks.find(b=>b.id === conflict.id)?.title || 'a running timer';
        throw Error(`That time overlaps “${title}”. ${context.mode === 'plan' && currentDate === dateKey() ? 'Choose Start now to replace remaining work, or choose a different time.' : 'Choose After my plan or a different start time.'}`);
      }
      placement = {start,end,reason:null};
    } else placement = Q.nextPlacement({start:Math.min(1440,afterMinute(slots)), duration:session.duration, slots, dayEnd:1440});
    if (placement.start === null) return {activity:null,segments:[],session,placement,impact};
    const activity = D.activity({id:'quick-preview', title:$q('qpName').value.trim() || session.title,
      category:session.category, start:placement.start, duration:session.duration, rhythm:session.rhythm,
      workType:'writing', kind:session.category === 'work' ? 'work' : session.category === 'relax' ? 'relax' : 'other', plannerSource:'quick'});
    if (!activity) throw Error('Choose a valid plan within one calendar day.');
    const segments = D.segments(activity);
    const activityCount = impact ? impact.activeActivityCount : (state.planner.days[currentDate]?.length || 0);
    const blockCount = impact ? impact.activeBlockCount : (state.days[currentDate]?.blocks.length || 0);
    if (activityCount >= D.MAX_ACTIVITIES) throw Error('This day already has 40 activities. Remove an unused activity first.');
    if (blockCount + segments.length > D.MAX_BLOCKS) throw Error('This day would exceed 160 intervals. Choose a shorter plan or fewer breaks.');
    return {activity,segments,session,placement,impact};
  }
  function renderPreview() {
    if (!context) return;
    context.savingBlocked = !!blocked();
    message('');
    const block = context.mode === 'block', single = block || context.shortPlan, mode = startMode(), now = mode === 'now';
    const slow = !single && $q('qpPreset').value === 'slow';
    $q('qpTitle').textContent = context.shortPlan ? 'Start with one work block.' : block ? 'Add one block.' : slow ? 'Start with one small goal.' : 'Your next few hours, sorted.';
    $q('qpDate').textContent = prettyDate(context.date, {weekday:'long', day:'numeric', month:'short'});
    $q('qpPlacementChoices').hidden = block || context.date !== dateKey();
    $q('qpNowTime').textContent = time(nowMinute());
    const after = afterMinute(); $q('qpAfterTime').textContent = after >= 1440 ? 'Day is full' : time(after);
    for (const button of $q('qpPlacementChoices').querySelectorAll('[data-qp-placement]')) button.setAttribute('aria-pressed',String(button.dataset.qpPlacement === mode));
    $q('qpPlanFields').hidden = single; $q('qpBlockFields').hidden = !single; $q('qpBlockShortcuts').hidden = !single;
    $q('qpBlockFields').classList.toggle('qp-single-field',context.shortPlan);
    $q('qpBlockCategory').closest('label').hidden = context.shortPlan;
    $q('qpBlockMinutes').disabled = !single; $q('qpBlockCategory').disabled = !block;
    for (const [suffix] of slowFields) $q('qpSlow' + suffix).disabled = !slow;
    $q('qpSlowOptions').hidden = !slow; $q('qpStartLabel').hidden = $q('qpStartMode').value !== 'custom';
    $q('qpStartTime').disabled = $q('qpStartMode').value !== 'custom'; $q('qpIntervals').hidden = true;
    $q('qpApply').textContent = now ? 'Start now' : single ? 'Add block' : 'Add plan'; $q('qpApply').disabled = true;
    $q('qpApplyStart').textContent = now ? 'Save plan' : 'Add & start'; $q('qpApplyStart').disabled = false;
    $q('qpApplyStart').hidden = true; $q('qpShortBlock').hidden = true; $q('qpNotice').textContent = '';
    $q('qpFootnote').textContent = now ? 'Logged time stays saved.' : 'Your existing blocks stay in place.';
    $q('qpIntervalList').replaceChildren(); context.preview = null;
    try {
      if (blocked()) throw Error('Resolve the local save notice before adding this plan.');
      const p = buildPreview(); context.preview = p;
      if (!p.activity) {
        const gap = p.placement.largestGapMinutes || 0;
        if (p.placement.reason === 'protected-conflict') {
          const conflict = p.placement.conflict, title = conflict.title || state.days[currentDate]?.blocks.find(b=>b.id === conflict.id)?.title || 'a fixed commitment';
          $q('qpPreview').innerHTML = `<strong>${E(title)} stays at ${time(conflict.start)}.</strong><p>${gap ? `There are ${E(mins(gap))} before it. Choose a shorter work block to start now.` : 'This commitment is already in progress. Choose After my plan, or edit its time in the calendar.'}</p>`;
        } else if (p.placement.reason === 'midnight') {
          $q('qpPreview').innerHTML = `<strong>${E(mins(gap))} left before midnight.</strong><p>Start with a shorter work block, or plan another day.</p>`;
        } else {
          const today = context.date === dateKey();
          const tooLate = today && nowMinute() + p.session.duration > 1440;
          const headline = tooLate
            ? `This ${E(mins(p.session.duration))} plan would run past midnight.`
            : `No ${E(mins(p.session.duration))} slot after your plan on this day.`;
          const remaining = gap ? `${E(mins(gap))} available after your plan. ` : '';
          const advice = today && !tooLate && !block
            ? 'Review Start now to replace unfinished work, or choose another day.'
            : gap ? 'Choose a shorter block or plan another day.' : 'Choose another day.';
          $q('qpPreview').innerHTML = `<strong>${headline}</strong><p>${remaining}${advice}</p>`;
        }
        $q('qpShortBlock').hidden = block || !gap;
        $q('qpShortBlock').textContent = now ? `Use ${Math.min(25,gap)} min of work instead` : `Preview a ${Math.min(25,gap)} min block`;
        if (context.shortPlan) { $q('qpShortBlock').hidden = false; $q('qpShortBlock').textContent = 'Back to the full plan'; }
        return;
      }
      const {activity:a,segments,session,placement} = p;
      const rounds = slow ? segments.slice(4).filter(x=>FOCUS_TYPES.has(x.type)) : [];
      const details = a.category === 'work' ? `${mins(session.focusMinutes)} work · ${mins(session.breakMinutes)} breaks`
        : `${mins(a.duration)} ${a.category === 'relax' ? 'break' : 'personal time'}`;
      const progression = slow ? `
        <div class="qp-intro">${[0,2].map(i=>`<strong>${segments[i].minutes} min</strong><span>${E(segments[i].title)}</span><span>${segments[i+1].minutes} min break</span>`).join('')}</div>
        <p class="qp-progression">${rounds.map(x=>x.minutes).join(' → ')} <span>min focus</span></p>
        <p class="qp-muted">${session.rhythm.rest} min between rounds · ${session.rhythm.long} min after every ${session.rhythm.every} rounds.</p>` : '';
      $q('qpPreview').innerHTML = `<div class="qp-preview-heading"><strong>${time(a.start)}–${time(placement.end)}</strong><span>${E(mins(a.duration))} planned</span></div><p>${E(details)}</p>${progression}<div class="qp-strip" aria-label="${E(details)}">${segments.map(x=>`<span class="${FOCUS_TYPES.has(x.type)?'work':'rest'}" style="flex:${x.minutes}" title="${E(x.title)} · ${x.minutes} min"></span>`).join('')}</div>`;
      const notices = [];
      if (now) {
        const count = p.impact.removeIds.length + p.impact.archiveIds.length;
        notices.push(count ? `Replaces ${count} unfinished block${count===1?'':'s'}.` : 'Adds a fresh plan from now.');
        notices.push(p.impact.currentLoggedFocusMs > 0 ? `${duration(p.impact.currentLoggedFocusMs)} of logged focus stays saved.` : 'Completed work and personal commitments stay.');
      } else if (mode === 'after') notices.push(`Starts at ${time(a.start)}, after your existing blocks. Nothing is replaced.`);
      else notices.push(`Starts at your chosen time, ${time(a.start)}. Existing blocks stay.`);
      if (session.freeMinutes) notices.push(`${mins(session.freeMinutes)} of your ${mins(session.requestedMinutes)} window stays free so work rounds and breaks remain complete.`);
      $q('qpNotice').textContent = notices.join(' ');
      for (const [index,x] of segments.entries()) {
        const li = document.createElement('li');
        li.className = FOCUS_TYPES.has(x.type) ? 'work' : 'rest';
        const stamp = document.createElement('time'); stamp.textContent = time(a.start + x.offset);
        const name = document.createElement('span');
        if (x.type === 'break') name.textContent = x.title.split(' · ')[0];
        else if (slow && index < 4 || a.category !== 'work') name.textContent = x.title;
        else name.textContent = `Work · ${x.minutes} min`;
        const length = document.createElement('small'); length.textContent = `${x.minutes} min`;
        li.append(stamp,name,length); $q('qpIntervalList').append(li);
      }
      $q('qpIntervals').hidden = segments.length < 2;
      if (now) {
        $q('qpApply').textContent = p.impact.removeIds.length + p.impact.archiveIds.length ? 'Replace & start' : 'Start now';
        $q('qpApply').disabled = startsBlocked(); $q('qpApplyStart').hidden = false;
        $q('qpFootnote').textContent = startsBlocked() ? 'Save your plan now. Finish your check-in before starting.' : 'Start the new plan, or save it with timers paused.';
      } else {
        $q('qpApply').disabled = false;
        $q('qpApplyStart').hidden = currentDate !== dateKey() || a.start !== nowMinute() || !!state.timer || !!state.entryTimer || startsBlocked();
        $q('qpFootnote').textContent = state.breakFlow?.active ? 'You are on a break. Adding a plan keeps your timer paused.' : state.timer || state.entryTimer ? 'Your running timer will continue.' : 'Add now. Start the timer when you’re ready.';
      }
      if (context.shortPlan) { $q('qpShortBlock').hidden = false; $q('qpShortBlock').textContent = 'Back to the full plan'; }
    } catch (error) { $q('qpPreview').innerHTML = '<p>Adjust the options to see your plan.</p>'; message(error.message || 'This plan could not be prepared.'); }
  }
  function apply(startNow = false) {
    if (!context) return;
    if (context.owner !== state || context.date !== currentDate) { message('The day or workspace changed. Close this preview and open it again.'); return; }
    if (blocked()) { message('Resolve the local save notice before adding this plan.'); return; }
    if (!guardProgramBreak()) { message('Continue your break before changing the program. Your draft is kept.'); return; }
    const previous = context.preview, replacing = startMode() === 'now';
    if (fingerprint() !== context.fingerprint) {
      context.fingerprint = fingerprint(); renderPreview(); message('Your calendar changed. Review the updated preview, then add it.'); return;
    }
    let p;
    try { p = buildPreview(); } catch (error) { renderPreview(); message(error.message); return; }
    if (!p.activity) { renderPreview(); return; }
    if (!previous?.activity || p.activity.duration !== previous.activity.duration ||
        (replacing ? impactSignature(p.impact) !== impactSignature(previous.impact) : p.activity.start !== previous.activity.start)) {
      renderPreview(); message('The available time changed. Review the updated start, then add it.'); return;
    }
    if (startNow && startsBlocked()) {
      renderPreview(); message('Finish your check-in before starting a timer. You can still add the plan.'); return;
    }
    if (replacing) {
      const result = commitQuickReplan({date:currentDate,activity:p.activity,segments:p.segments,settings:context.settings,remember:!context.shortPlan,startNow});
      if (!result.ok) { context.fingerprint=fingerprint(); renderPreview(); message(result.message || 'The plan could not be saved.'); return; }
      dialog.close(); renderDaily(); renderTimer(); window.Metron?.refresh(); window.MetronUX?.refresh(); refresh();
      if (result.started) setView('daily');
      toast(result.message || (result.started ? 'Your new plan is running.' : 'New plan saved. Start when you are ready.'));
      return;
    }
    if (startNow && (currentDate !== dateKey() || p.activity.start !== nowMinute() || state.timer || state.entryTimer)) {
      renderPreview(); message('Add the plan without starting it, or wait until its start time.'); return;
    }
    // Build every record before changing the workspace. Freeze floating legacy
    // starts before sorting so an insertion never shifts old calendar entries.
    const a = {...p.activity, id:uid()}, added = p.segments.map(s=>({...freshBlock(s), activityId:a.id, startMinute:a.start+s.offset}));
    const old = state.days[currentDate], slots = old ? scheduleSlots(old,currentDate) : [];
    const anchors = new Map(slots.map(s=>[s.id,s.start]));
    const preserved = (old?.blocks || []).map(b=>b.lockedSlot || b.startMinute !== null && b.startMinute !== undefined ? b : {...b,startMinute:anchors.get(b.id)});
    const day = old || {...getDay(currentDate), blocks:[]};
    day.blocks = [...preserved,...added].sort((x,y)=>(x.lockedSlot?.start ?? x.startMinute)-(y.lockedSlot?.start ?? y.startMinute));
    state.days[currentDate] = day;
    state.planner.days[currentDate] = [...(state.planner.days[currentDate] || []),a].sort((x,y)=>x.start-y.start);
    if (!state.timer && !state.entryTimer && (startNow || !preserved.some(b=>b.id === day.selectedId && !b.done))) day.selectedId = added[0].id;
    if (context.mode === 'plan' && !context.shortPlan) state.ui.quickPlan = {...context.settings, used:true};
    const isBlock = context.mode === 'block' || context.shortPlan; save(); dialog.close(); renderDaily(); renderTimer(); window.Metron?.refresh(); window.MetronUX?.refresh(); refresh();
    if (startNow) { setView('daily'); toggleTimer(); }
    toast(storageOK ? (isBlock ? 'Block added.' : 'Plan added. Use Same again whenever you want to continue.') : 'Plan added on screen. Local saving needs attention; check the save notice.');
  }
  function refresh() {
    const s = settings(), past = currentDate < dateKey(), locked = blocked();
    $q('qpHubDate').textContent = prettyDate(currentDate, {weekday:'short', day:'numeric', month:'short'});
    $q('qpSlowHint').textContent = [2,5,s.slow.work,Math.min(s.slow.max,s.slow.work+s.slow.step)].join(' → ') + ' min';
    for (const id of ['qpRepeat','qpFocusRepeat']) $q(id).hidden = !s.used;
    for (const b of [...hub.querySelectorAll('button'),...bar.querySelectorAll('button')]) b.disabled = past || locked;
    $q('qpHubHint').textContent = past ? 'Choose today or a future day to add a plan.' : currentDate === dateKey() ? 'Start fresh now, or continue after your plan.' : 'Choose when your next plan should start.';
  }
  function refreshAfterRecovery() {
    refresh();
    if (context?.savingBlocked && !blocked() && context.owner === state && context.date === currentDate && dialog.open) renderPreview();
  }
  function changed() { if (frame) return; frame = requestAnimationFrame(()=>{frame=0;refreshAfterRecovery();}); }
  function mount(parent) { if (parent) parent.append(hub); refresh(); }
  function lock() { if (dialog.open) dialog.close(); context = null; changed(); }
  $q('qpTwoHours').onclick = () => open({preset:settings().preset === 'slow' ? 'balanced' : settings().preset,minutes:120});
  $q('qpThreeHours').onclick = () => open({preset:settings().preset === 'slow' ? 'balanced' : settings().preset,minutes:180});
  for (const id of ['qpSlow','qpFocusSlow']) $q(id).onclick = () => open({preset:'slow'});
  for (const id of ['qpRepeat','qpFocusRepeat']) $q(id).onclick = repeat;
  for (const id of ['qpAddBlock','qpFocusAdd']) $q(id).onclick = () => openBlock();
  $q('qpFocusPlan').onclick = () => open();
  $q('qpClose').onclick = close;
  $q('cloudRetry')?.addEventListener('click',refreshAfterRecovery);
  $q('cloudDialog')?.addEventListener('close',refreshAfterRecovery);
  $q('qpForm').onsubmit = event => {event.preventDefault();apply(startMode() === 'now');};
  $q('qpApplyStart').onclick = () => apply(startMode() !== 'now');
  $q('qpShortBlock').onclick = () => {
    if (context.shortPlan) { context.shortPlan=false; renderPreview(); return; }
    const n=Math.min(25,context.preview?.placement.largestGapMinutes || 25);
    if (startMode() === 'now') context.shortPlan=true;
    else { context.mode='block'; $q('qpStartMode').querySelector('[value="now"]').disabled=true; }
    $q('qpBlockMinutes').value=n; $q('qpBlockCategory').value='work'; renderPreview();
  };
  dialog.addEventListener('input', renderPreview); dialog.addEventListener('change', renderPreview);
  dialog.addEventListener('click', event => {
    const placement=event.target.closest('[data-qp-placement]');
    if(placement){$q('qpStartMode').value=placement.dataset.qpPlacement;renderPreview();return;}
    const b=event.target.closest('[data-qp-minutes]');if(b){$q('qpBlockMinutes').value=b.dataset.qpMinutes;renderPreview();}
  });
  dialog.addEventListener('close',()=>{const trigger=context?.trigger;context=null;errorText='';trigger?.isConnected && trigger.focus();});
  // The main controls use the same compact add flow; detailed editors remain
  // available on the calendar and in More planning tools.
  for (const id of ['minimalAdd','minimalLibrary']) $q(id)?.addEventListener('click',event=>{event.preventDefault();event.stopImmediatePropagation();id==='minimalAdd'?openBlock():open();},true);
  const originalSave=save; save=function(){originalSave();changed();};
  const originalDaily=renderDaily; renderDaily=function(){originalDaily();changed();};
  window.MetronQuickPlan={open,openBlock,repeat,mount,changed,lock,
    snapshot:()=>context ? {mode:context.mode,placement:startMode(),shortPlan:context.shortPlan,date:context.date,settings:structuredClone(context.settings),preview:context.preview?structuredClone(context.preview):null,error:errorText}:null};
  refresh();
})();
