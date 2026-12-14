/* Metron Clarity: daily goals and optional scheduling and a short, optional starting routine.
   Presentation only: reuses the existing workspace, timer, editors and local store. */
(() => {
  'use strict';
  if (window.MetronUX || !window.Metron) return;
  const VERSION = '2026.12.10-return-work.2';
  const byId = id => document.getElementById(id);
  const E = escapeHtml;
  let frame = 0, signature = '', scrollDay = '', inspected = null, routineContext = null;
  const move = (id, parent) => { const node = byId(id); if (node) parent.append(node); return node; };
  const make = (tag, className, html = '') => { const n = document.createElement(tag); n.className = className; n.innerHTML = html; return n; };
  const dayLabel = () => prettyDate(currentDate, { weekday: 'long', day: 'numeric', month: 'long' });
  const go = view => { setView(view); window.scrollTo({ top: 0, behavior: 'auto' }); };
  const button = (id, text, cls = 'btn') => `<button type="button" class="${cls}" id="${id}">${text}</button>`;
  const modal = (id, title, body) => {
    const d = make('dialog', 'ux-dialog'); d.id = id; d.setAttribute('aria-labelledby', id + 'Title');
    d.innerHTML = `<div class="ux-dialog-head"><h2 id="${id}Title">${title}</h2><button type="button" class="icon-btn" data-ux-close="${id}" aria-label="Close">${icon('x')}</button></div>${body}`;
    document.body.append(d); return d;
  };

  // Keep the mature editors, not the wall of duplicate dashboard panels.
  const plan = byId('planView');
  const legacy = make('div', 'ux-legacy'); legacy.hidden = true;
  while (plan.firstChild) legacy.append(plan.firstChild);
  plan.append(legacy);
  const home = make('div', 'ux-plan');
  home.innerHTML = `<header class="ux-heading"><div><p class="ux-eyebrow">PLAN</p><h1>Plan your day</h1><p>Pick a goal, set its time or repeat a plan across weeks.</p></div></header>
    <div id="uxGoalsMount"></div>
    <details class="goal-schedule" id="goalSchedule"><summary><span>Focus schedule</span><span class="goal-schedule-date" id="goalScheduleDate"></span><span class="goal-schedule-toggle">Work blocks &amp; breaks</span></summary><div class="goal-schedule-body">
    <div id="uxQuickPlanMount"></div>
    <section class="ux-calendar" aria-labelledby="uxCalendarDate">
      <div class="ux-calendar-head"><div><h2 id="uxCalendarDate"></h2><span id="uxCalendarSummary" class="ux-muted"></span></div>
        <div class="ux-date-tools">${button('uxPrevDay', icon('chevron-left'), 'icon-btn')}${button('uxToday', 'Today')}${button('uxNextDay', icon('chevron-right'), 'icon-btn')}<label class="ux-date-pick">${icon('calendar')}<input type="date" id="uxDate" min="1900-01-01" max="2200-12-31" aria-label="Calendar date"></label></div></div>
      <div class="ux-calendar-actions"><span class="ux-calendar-hint">Click a free time, or add a block whenever your day changes.</span><div>${button('uxAddActivity', icon('plus') + ' Add block', 'btn primary')}</div></div>
      <div id="uxEmptyPlan" class="ux-empty" hidden><b>A little space to begin.</b><p>Add a block for work, a break, or anything else.</p>${button('uxEmptyAdd', 'Add your first block', 'btn primary')}</div>
      <div class="ux-calendar-scroll" id="uxCalendarScroll" tabindex="0" aria-label="Day schedule; scroll to see other hours">
        <div class="ux-calendar-canvas" id="uxCalendarCanvas"><div id="uxGrid"></div><div id="uxEvents" role="list" aria-label="Scheduled blocks"></div><div id="uxNowLine" class="ux-now" aria-hidden="true"><span>now</span></div></div>
      </div>
      <div class="ux-calendar-bottom"><span class="ux-legend"><i class="work"></i> Work <i class="rest"></i> Break <i class="life"></i> Life</span>${button('uxNow', 'Go to now', 'text-btn')}<span class="ux-muted">Planned time · timers start only when you choose.</span></div>
    </section>
    <details class="ux-more"><summary>More planning tools</summary><div class="ux-tool-row">${button('uxAI', 'Full-day planner')}${button('uxRhythm', 'All rhythms & templates')}${button('uxDetailed', 'Edit individual intervals')}${button('uxTimeGuide', 'Daily time guide')}${button('uxSaveDefault', 'Save as default plan')}${button('uxManualLog', 'Log untimed work')}${button('uxHabitsRoute', 'Starting routine')}${button('uxNotesRoute', 'Notes & next steps')}</div></details></div></details>`;
  plan.prepend(home);
  move('dailyGoalsPanel', byId('uxGoalsMount'));
  window.MetronGoals?.changed();
  window.MetronQuickPlan?.mount(byId('uxQuickPlanMount'));
  byId('uxPrevDay').setAttribute('aria-label', 'Previous day'); byId('uxNextDay').setAttribute('aria-label', 'Next day');
  const detailed = modal('uxDetailedDialog', 'Individual intervals', '<div class="ux-dialog-body" id="uxDetailedMount"></div>');
  move('focusBlocksPanel', byId('uxDetailedMount'));
  const inspector = modal('uxBlockDialog', 'Block details', '<div class="ux-dialog-body" id="uxBlockDetails"></div>');

  const habits = byId('systemView');
  const oldIntro = habits.querySelector('.page-intro');
  const form = byId('systemForm');
  const cards = [...form.querySelectorAll('.law-card')];
  const identity = form.querySelector('.identity-editor');
  const starters = form.querySelector('.routine-starters');
  const saveBar = form.querySelector('.system-save');
  const err = byId('systemError');
  const routine = modal('uxRoutineDialog', 'Your starting routine', '');
  const stepNav = make('div', 'ux-step-nav', ['When', 'First step', 'Enjoy'].map((label, i) => `<button type="button" data-ux-step="${i}" aria-controls="uxRoutineStep${i}" aria-pressed="${i === 0}">${i + 1}. ${label}</button>`).join(''));
  form.classList.add('ux-routine-form'); form.noValidate = true;
  routine.append(form);
  const starterDetails = make('details', 'ux-preset-options', '<summary>Start from a preset</summary>'); starterDetails.append(starters);
  const panes = [cards[0], cards[2], cards[1]].map((card, i) => {
    const pane = make('section', 'ux-routine-pane'); pane.id = 'uxRoutineStep' + i; pane.hidden = i !== 0; pane.append(card); return pane;
  });
  const extras = make('details', 'ux-routine-extras', '<summary>More options: personal reminder &amp; daily time guide</summary>');
  extras.append(identity, cards[3]);
  form.replaceChildren(stepNav, starterDetails, ...panes, extras, err, saveBar);
  byId('cancelSystem').textContent = 'Discard changes';
  saveBar.querySelector('[type="submit"]').textContent = 'Save routine';
  cards[0].querySelector('h2').textContent = 'When will you start?';
  cards[2].querySelector('h2').textContent = 'Make the first step easy.';
  cards[1].querySelector('h2').textContent = 'Add something you enjoy.';
  const relabel = (id, label) => {
    const node = form.querySelector(`label[for="${id}"]`); if (node) node.textContent = label;
    byId(id)?.setAttribute('aria-label', label);
  };
  relabel('habitCueChoice', 'After I…'); relabel('habitActionChoice', 'My first small action');
  relabel('habitMinutes', 'Warm-up timer'); relabel('habitPrep1Choice', 'Have this ready');
  relabel('habitPrep2Choice', 'Remove a distraction'); relabel('habitRewardChoice', 'After a work block');
  relabel('habitIdentityChoice', 'A reminder to yourself');
  const notes = cards[0].querySelector('.form-note'); if (notes) notes.textContent = 'A cue to remember, not a scheduled alarm. Workday changes start today.';
  const phoneNote = cards[2].querySelector('.system-phone span:last-child'); if (phoneNote) phoneNote.textContent = 'Put it out of reach. Metron does not block your phone.';
  const method = byId('methodButton');
  oldIntro?.remove();
  const overview = make('div', 'ux-habits');
  overview.innerHTML = `<header class="ux-heading"><div><p class="ux-eyebrow">PROFILES &amp; HABITS</p><h1>Set your pace</h1><p>Choose how you want to work. Change it whenever you need.</p></div>${button('uxEditRoutine', 'Edit routine')}</header>
    <section class="ux-start-card" aria-labelledby="uxStartHeading"><div class="ux-start-main"><span class="ux-soft-label" id="uxHabitDate"></span><h2 id="uxStartHeading">Before you begin</h2><p id="uxStartCue"></p><p class="ux-first-action" id="uxFirstAction"></p><div id="uxStartActions" class="ux-start-actions"></div><p id="uxCheckinState" class="ux-muted" role="status"></p></div>
    <div class="ux-start-checks"><h3>Clear the distractions</h3><div id="uxPrepMount"></div><details class="ux-extra-checks"><summary id="uxExtraLabel">More checks</summary><div id="uxExtraMount"></div></details><div class="ux-phone">${icon('phone-off')}<strong>Do not check your phone!</strong></div>${button('uxManageChecks', 'Add or remove a check', 'text-btn')}</div></section>
    <div class="ux-routine-cards">
      <button class="ux-routine-card" type="button" data-ux-edit="0"><span class="ux-soft-label">01 · WHEN</span><span class="ux-card-title">Choose your cue</span><span class="ux-card-summary" id="uxCueCard"></span><span class="ux-card-link">Change cue ${icon('chevron-right')}</span></button>
      <button class="ux-routine-card" type="button" data-ux-edit="1"><span class="ux-soft-label">02 · START SMALL</span><span class="ux-card-title">Take a tiny first step</span><span class="ux-card-summary" id="uxActionCard"></span><span class="ux-card-link">Change first step ${icon('chevron-right')}</span></button>
      <button class="ux-routine-card" type="button" data-ux-edit="2"><span class="ux-soft-label">03 · ENJOY</span><span class="ux-card-title">Give yourself a reason to return</span><span class="ux-card-summary" id="uxRewardCard"></span><span class="ux-card-link">Change enjoyment &amp; reward ${icon('chevron-right')}</span></button>
    </div>
    <div class="ux-habit-bottom"><label class="ux-day-mode" id="uxDayModeMount">This day </label><span class="ux-muted">Optional. You can use the timer without a routine.</span></div>
    <details class="ux-why"><summary>What are habits for?</summary><p>Use this page to make beginning less of a decision: repeat a cue, remove one distraction, and do one small action. Check-ins are separate from focused minutes and completed tasks.</p><div id="uxMethodMount"></div></details>`;
  habits.prepend(overview);
  const routineDetails = make('details', 'pace-routine');
  routineDetails.innerHTML = '<summary>Starting routine and reminders</summary>';
  for (const child of [...overview.children].slice(1)) routineDetails.append(child);
  overview.append(routineDetails);
  const mount = byId('paceProfiles');
  if (mount) overview.insertBefore(mount, routineDetails);
  window.MetronPace?.changed();
  for (const id of ['startTiny', 'logTiny', 'undoTiny']) move(id, byId('uxStartActions'));
  move('prepChecks', byId('uxPrepMount')); move('extraHabitChips', byId('uxExtraMount')); move('dayMode', byId('uxDayModeMount')); if (method) byId('uxMethodMount').append(method);
  byId('logTiny').textContent = 'I already did it'; byId('undoTiny').textContent = 'Undo check-in';

  function entries() {
    const d = getDay(), slots = scheduleSlots(d), slotById = new Map(slots.map(s => [s.id, s]));
    const groups = state.planner.days[currentDate] || [], grouped = new Set(), out = [];
    for (const a of groups) {
      const children = d.blocks.filter(b => b.activityId === a.id);
      if (!children.length) continue;
      children.forEach(b => grouped.add(b.id));
      const childSlots = children.map(b => slotById.get(b.id)).filter(Boolean);
      out.push({ id: a.id, group: true, title: a.title, start: Math.min(...childSlots.map(s => s.start)), end: Math.max(...childSlots.map(s => s.end)), category: a.category === 'work' ? 'work' : a.category === 'relax' ? 'rest' : 'life', rhythm: a.rhythm?.name || '', blocks: children });
    }
    for (const b of d.blocks) {
      if (grouped.has(b.id)) continue;
      const s = slotById.get(b.id); if (!s) continue;
      out.push({ id: b.id, group: false, title: b.title, start: s.start, end: s.end, category: FOCUS_TYPES.has(b.type) ? 'work' : b.type === 'break' || b.type === 'relax' ? 'rest' : 'life', rhythm: '', blocks: [b] });
    }
    out.push(...manualBreakEntries(d).filter(x => x.kind === 'manual' && x.durationMs > 0).map(x => ({ ...x, title: x.pending ? 'On a break' : 'Recorded break', group: false, category: 'rest', rhythm: '', blocks: [], recorded: true })));
    out.push(...manualWorkEntries(d).filter(x => !x.blockId || !d.blocks.some(b => b.id === x.blockId)).map(x => ({ ...x, title: 'Work after the bell', group: false, category: 'work', rhythm: '', blocks: [], recorded: true, recordedWork: true })));
    return out.sort((a, b) => a.start - b.start || a.end - b.end);
  }
  // Allocate separate lanes only to real time overlaps. Tiny breaks stay thin.
  function lanes(items) {
    const placed = items.map(x => ({ ...x, visualEnd: x.end }));
    let cluster = [], until = -Infinity;
    const finish = () => {
      const ends = [];
      for (const x of cluster) { let n = ends.findIndex(t => t <= x.start); if (n < 0) n = ends.length; x.lane = n; ends[n] = x.visualEnd; }
      for (const x of cluster) x.columns = Math.max(1, ends.length);
    };
    for (const x of placed) { if (x.start >= until && cluster.length) { finish(); cluster = []; until = -Infinity; } cluster.push(x); until = Math.max(until, x.visualEnd); }
    finish(); return placed;
  }
  function refreshCalendar(force = false) {
    if (currentView !== 'plan') return;
    const items = entries(), d = getDay();
    const sig = JSON.stringify([currentDate, d.selectedId, state.timer?.blockId, items.map(x => [x.id, x.title, x.start, x.end, x.category, x.rhythm, x.pending, x.blocks.map(b => [b.id, b.done, b.remainingMs])])]);
    byId('uxCalendarDate').textContent = dayLabel();
    byId('goalScheduleDate').textContent = dayLabel();
    if (document.activeElement !== byId('uxDate')) byId('uxDate').value = currentDate;
    byId('uxToday').disabled = currentDate === dateKey(); byId('uxNow').hidden = currentDate !== dateKey();
    const focus = d.blocks.filter(b => FOCUS_TYPES.has(b.type)).reduce((n, b) => n + b.minutes * 60000, 0) + replannedFocusTime(d) + addedWorkMs(d);
    byId('uxCalendarSummary').textContent = `${duration(programDurationMs(d))} program · ${duration(focus)} focus · ${duration(programBreakMs(d))} breaks`;
    byId('uxSaveDefault').disabled = !d.blocks.length;
    if (force || sig !== signature) {
      signature = sig;
      const horizon = Math.max(1440, Math.ceil(Math.max(0, ...items.map(x => x.end)) / 60) * 60);
      byId('uxCalendarCanvas').style.height = horizon * 1.2 + 'px';
      const activeId = document.activeElement?.dataset?.uxEvent;
      byId('uxGrid').innerHTML = Array.from({ length: Math.ceil(horizon / 30) }, (_, i) => {
        const m = i * 30, full = i % 2 === 0;
        return `<div class="ux-time-row ${full ? 'hour' : 'half'}" style="top:${m * 1.2}px">${full ? `<span>${E(plainTimelineTime(m))}</span>` : ''}${m < 1440 ? `<button type="button" data-ux-time="${m}" aria-label="Add block at ${E(plainTimelineTime(m))}"><span aria-hidden="true">+ ${E(plainTimelineTime(m))}</span></button>` : ''}</div>`;
      }).join('');
      byId('uxEvents').innerHTML = lanes(items).map(x => {
        const done = x.recorded ? !x.pending : x.blocks.every(b => b.done), running = x.recorded ? x.pending : x.blocks.some(b => runningFor(b));
        const start = plainTimelineTime(x.start), end = plainTimelineTime(x.end), short = x.end - x.start < 35;
        const status = x.recorded ? x.recordedWork ? 'Recorded work' : x.pending ? 'On a break' : 'Recorded rest' : done ? 'Completed' : running ? 'Running' : 'Planned';
        return `<div role="listitem" class="ux-event-wrap" style="top:${x.start * 1.2}px;height:${Math.max(5, (x.end - x.start) * 1.2 - 2)}px;left:calc(66px + (100% - 78px) * ${x.lane / x.columns});width:calc((100% - 78px) / ${x.columns} - 4px)"><button type="button" class="ux-event ${x.category} ${done ? 'is-done' : ''} ${running ? 'is-running' : ''} ${short ? 'is-short' : ''} ${x.end - x.start < 12 ? 'is-micro' : ''}" data-ux-event="${E(x.id)}" title="${E(`${x.title} · ${start}–${end} · ${status}`)}" aria-label="${E(`${x.title}, ${start} to ${end}, ${status}. Open block details.`)}"><span class="ux-event-top"><strong>${E(x.title)}</strong><span>${done ? '✓' : running ? '●' : ''}</span></span><span class="ux-event-time">${E(start)}–${E(end)}${!short && x.rhythm && x.blocks.length > 1 ? ' · ' + E(x.rhythm) : ''}</span></button></div>`;
      }).join('');
      if (activeId) [...byId('uxEvents').querySelectorAll('[data-ux-event]')].find(b => b.dataset.uxEvent === activeId)?.focus({ preventScroll: true });
      byId('uxEmptyPlan').hidden = items.length > 0;
      if (scrollDay !== currentDate) {
        scrollDay = currentDate;
        const first = items.find(x => x.blocks.some(b => !b.done)) || items[0];
        byId('uxCalendarScroll').scrollTop = Math.max(0, (first?.start ?? 540) * 1.2 - 45);
      }
    }
    paintNow();
  }
  function paintNow() {
    if (currentView !== 'plan') return;
    const now = new Date(); byId('uxNowLine').hidden = currentDate !== dateKey();
    byId('uxNowLine').style.top = (now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60) * 1.2 + 'px';
  }
  function refreshHabits() {
    const r = state.routine, h = getHabit(), done = hasCheckIn(currentDate);
    byId('uxHabitDate').textContent = dayLabel();
    byId('uxStartCue').textContent = 'After I ' + r.cue + (r.time ? ' · ' + r.time : '');
    byId('uxFirstAction').textContent = currentEntryAction();
    byId('uxCueCard').textContent = 'After I ' + r.cue + (r.time ? ', around ' + r.time + '.' : '.');
    byId('uxActionCard').textContent = r.action;
    byId('uxRewardCard').textContent = r.enjoyment || r.reward || 'Music, a fresh drink, or another small pleasure.';
    byId('uxCheckinState').textContent = done ? 'You showed up. Your focused minutes are tracked separately.' : currentDate > dateKey() ? 'A plan for this day. Check in when it arrives.' : 'Do the small action, then confirm it. No need to finish a goal.';
    byId('startTinyLabel').textContent = state.entryTimer?.date === currentDate ? 'Return to warm-up' : `${done ? 'Repeat' : h.remainingMs < h.entryMinutes * 60000 ? 'Resume' : 'Start'} ${h.entryMinutes}-minute warm-up`;
    byId('uxExtraLabel').textContent = `More checks (${r.dashboardHabits?.length || 0})`;
    byId('uxEditRoutine').textContent = systemDirty ? 'Continue editing · unsaved' : 'Edit routine';
  }
  function refresh() { refreshCalendar(); refreshHabits(); }
  function changed() { if (frame) return; frame = requestAnimationFrame(() => { frame = 0; refresh(); }); }
  function showStep(n, focus = false) {
    panes.forEach((pane, i) => { pane.hidden = i !== n; });
    stepNav.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === n)));
    if (focus) panes[n].querySelector('select,input,textarea')?.focus({ preventScroll: true });
  }
  function openRoutine(step = 0) {
    renderSystem(); routineContext = { state, date: currentDate };
    showStep(step); routine.showModal(); stepNav.querySelector(`[data-ux-step="${step}"]`).focus();
  }
  function discardRoutine() {
    systemDirty = false; renderSystem(); routine.close(); routineContext = null; refreshHabits();
  }
  function saveRoutine(event) {
    event.preventDefault(); event.stopImmediatePropagation();
    if (!routineContext || routineContext.state !== state) { routine.close(); toast('Your workspace changed. Open the routine again.'); return; }
    for (const id of ['habitIdentity', 'habitCue', 'habitAction']) {
      if (!byId(id).value.trim()) { showError('Choose a starting cue, a first action, and a personal reminder.', byId(id)); return; }
    }
    const goal = readGoalControls('habitTimeGoal');
    if (goal === false) { showError('Enter a daily time guide between 1 and 1,440 minutes.', byId('habitTimeGoalMinutes')); return; }
    if (!form.checkValidity()) { showError('Check the highlighted field.', form.querySelector(':invalid')); return; }
    const days = [...byId('weekdayPicker').querySelectorAll('input:checked')].map(x => Number(x.value)).sort();
    // Saving preferences must not navigate dates or pause an unrelated work timer.
    pauseEntry();
    const r = state.routine; r.configured = true; r.timeGoalMinutes = goal;
    for (const [id, key] of [['habitIdentity','identity'],['habitCue','cue'],['habitTime','time'],['habitLocation','location'],['habitAction','action'],['habitEnjoyment','enjoyment'],['habitReward','reward']]) r[key] = byId(id).value.trim();
    r.entryMinutes = Number(byId('habitMinutes').value) === 1 ? 1 : 2;
    r.prep = [byId('habitPrep1').value.trim(), byId('habitPrep2').value.trim()];
    if (JSON.stringify(scheduleDays()) !== JSON.stringify(days)) { r.schedule = r.schedule.filter(x => x.from !== dateKey()); r.schedule.push({ from: dateKey(), days }); r.schedule.sort((a,b) => a.from.localeCompare(b.from)); }
    const h = getHabit(dateKey()); if (!h.entryTrackedMs && !h.confirmedAt) { h.entryMinutes = r.entryMinutes; h.remainingMs = r.entryMinutes * 60000; }
    systemDirty = false; err.hidden = true; save(); routine.close(); routineContext = null; renderHabits(); refreshHabits();
    toast('Routine saved. Your plan and focus timer are unchanged.');
  }
  function showError(text, field) {
    err.textContent = text; err.hidden = false;
    const pane = field?.closest('.ux-routine-pane'); if (pane) showStep(panes.indexOf(pane));
    if (field?.closest('.ux-routine-extras')) extras.open = true;
    field?.focus();
  }
  function showBlock(id) {
    const x = entries().find(x => x.id === id); if (!x) return;
    inspected = { state, date: currentDate, id };
    byId('uxBlockDialogTitle').textContent = x.title;
    if (x.recorded) {
      byId('uxBlockDetails').innerHTML = `<p class="ux-block-time">${E(plainTimelineTime(x.start))}–${E(plainTimelineTime(x.end))} <span>· ${duration(x.durationMs)}</span></p><p class="ux-muted">${x.recordedWork ? 'You confirmed this time as work after the focus bell. It is included once in your focus and program totals.' : x.pending ? 'This break is still running. Continue from the break banner when you are ready.' : 'Recorded break time, included in your program. Focused-work time is unchanged.'}</p><div class="ux-dialog-actions">${button('uxCloseBlock', 'Done', 'btn primary')}</div>`;
      byId('uxCloseBlock').onclick = () => inspector.close(); inspector.showModal(); return;
    }
    byId('uxBlockDetails').innerHTML = `<p class="ux-block-time">${E(plainTimelineTime(x.start))}–${E(plainTimelineTime(x.end))} <span>· ${duration((x.end - x.start) * 60000)}</span></p>${x.rhythm && x.blocks.length > 1 ? `<p class="ux-muted">${E(x.rhythm)} · ${x.blocks.length} intervals</p>` : ''}
      <div class="ux-intervals">${x.blocks.map(b => { const rest = ['break', 'relax'].includes(b.type), extra = blockExtraBreakMs(getDay(), b), workExtra = b.workExtraMs || 0, span = rest ? blockProgramMs(getDay(), b) : b.minutes * 60000 + workExtra; return `<button type="button" class="ux-interval" data-ux-focus="${E(b.id)}"><span>${icon(FOCUS_TYPES.has(b.type) ? 'clock' : 'coffee')}<b>${E(b.title)}</b></span><small>${duration(span)} ${b.done ? '· Done' : runningFor(b) ? '· Running' : '→'}${workExtra ? `<span class="ux-break-duration-detail">${b.minutes}m planned + ${duration(workExtra)} work after the bell</span>` : ''}${extra ? `<span class="ux-break-duration-detail">${rest ? `${b.minutes}m planned + ${duration(extra)} extra` : `+ ${duration(extra)} break`}</span>` : ''}</small></button>`; }).join('')}</div>
      <p class="ux-muted">Choose an interval to open its timer. It will not start automatically.</p><div class="ux-dialog-actions">${button('uxEditBlock', 'Edit block')}${button('uxCloseBlock', 'Done', 'btn primary')}</div>`;
    byId('uxEditBlock').onclick = () => { if (!validInspector()) return; inspector.close(); if (x.group) window.Metron.openActivity(x.id); else openBlock(x.id); };
    byId('uxCloseBlock').onclick = () => inspector.close(); inspector.showModal();
  }
  function validInspector() { if (inspected?.state === state && inspected.date === currentDate && entries().some(x => x.id === inspected.id)) return true; inspector.close(); toast('This plan changed. Choose the block again.'); return false; }
  byId('uxBlockDetails').addEventListener('click', async e => {
    const b = e.target.closest('[data-ux-focus]'); if (!b || !validInspector()) return;
    const id = b.dataset.uxFocus, context = inspected;
    if (state.timer && state.timer.blockId !== id) {
      if (!await confirmAction('Switch to this block?', 'Your running block will be paused. The new timer will wait for you to press Start.', 'Switch block')) return;
      if (context !== inspected || !validInspector()) return;
    }
    inspector.close(); selectBlock(id); go('daily');
  });
  byId('uxGrid').addEventListener('click', e => { const b = e.target.closest('[data-ux-time]'); if (b) window.MetronQuickPlan ? window.MetronQuickPlan.openBlock(Number(b.dataset.uxTime)) : window.Metron.openActivity(null, Number(b.dataset.uxTime)); });
  byId('uxEvents').addEventListener('click', e => { const b = e.target.closest('[data-ux-event]'); if (b) showBlock(b.dataset.uxEvent); });
  for (const id of ['uxAddActivity', 'uxEmptyAdd']) byId(id).onclick = () => window.MetronQuickPlan ? window.MetronQuickPlan.openBlock() : window.Metron.openActivity();
  byId('uxRhythm').onclick = openLibrary;
  byId('uxAI').onclick = () => byId('dmAIPlanner').click();
  byId('uxHabitsRoute').onclick = () => go('system'); byId('uxNotesRoute').onclick = () => go('notes');
  byId('uxPrevDay').onclick = () => setDate(shiftDate(currentDate, -1)); byId('uxNextDay').onclick = () => setDate(shiftDate(currentDate, 1));
  byId('uxToday').onclick = () => setDate(dateKey()); byId('uxDate').onchange = e => setDate(e.target.value);
  byId('uxNow').onclick = () => { byId('uxCalendarScroll').scrollTop = Math.max(0, wallMinute() * 1.2 - 80); };
  byId('uxDetailed').onclick = () => detailed.showModal();
  byId('uxTimeGuide').onclick = openTimeGuide; byId('uxManualLog').onclick = openTimeLog;
  byId('uxSaveDefault').onclick = () => byId('saveTemplate').click();
  byId('uxEditRoutine').onclick = () => openRoutine(); byId('uxManageChecks').onclick = openQuickHabit;
  overview.querySelectorAll('[data-ux-edit]').forEach(b => { b.onclick = () => openRoutine(Number(b.dataset.uxEdit)); });
  stepNav.querySelectorAll('[data-ux-step]').forEach(b => { b.onclick = () => showStep(Number(b.dataset.uxStep)); });
  form.addEventListener('submit', saveRoutine, true);
  byId('cancelSystem').addEventListener('click', e => { e.preventDefault(); e.stopImmediatePropagation(); discardRoutine(); }, true);
  form.addEventListener('input', changed); form.addEventListener('change', changed);
  routine.addEventListener('close', () => { changed(); });
  document.querySelectorAll('[data-ux-close]').forEach(b => { b.onclick = () => byId(b.dataset.uxClose).close(); });
  // Detail drawers close before opening the original editors, never behind them.
  for (const id of ['blockDialog', 'libraryDialog', 'timeGuideDialog', 'timeLogDialog']) {
    const d = byId(id); if (!d) continue;
    new MutationObserver(() => { if (d.open && detailed.open) detailed.close(); }).observe(d, { attributes: true, attributeFilter: ['open'] });
  }
  const originalView = setView; setView = function(view) { originalView(view); changed(); };
  const originalSave = save; save = function() { originalSave(); changed(); };
  const originalDaily = renderDaily; renderDaily = function() { originalDaily(); changed(); };
  const originalHabits = renderHabits; renderHabits = function() { originalHabits(); changed(); };
  const originalBlocks = renderBlocks; renderBlocks = function() { originalBlocks(); changed(); };
  const originalTime = updateMinimalTime; updateMinimalTime = function() { originalTime(); paintNow(); if (breakFlow().active || breakFlow().ready?.waiting) changed(); };
  document.querySelectorAll('#editHabitSystem,#editSystem,#adjustSystem').forEach(b => b.addEventListener('click', () => { changed(); }));
  document.body.classList.add('ux-refined');
  window.MetronUX = { version: VERSION, refresh, openRoutine, entries, lanes };
  renderHabits(); refresh();
})();
