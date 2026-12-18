/* Daily goals are a user's checklist. Selecting a planning date never changes
   the active timer date; all saved edits use the workspace transaction helpers. */
(() => {
  'use strict';
  if (window.MetronGoals || !document.getElementById('dailyGoalsPanel')) return;
  const $g = id => document.getElementById(id), E = escapeHtml;
  const drafts = new Map();
  let selectedDate = currentDate, draftOwner = state, frame = 0, signature = '', reorder = null;
  const draftFor = date => {
    if (!drafts.has(date)) drafts.set(date, { add: '', label: 'auto', editId: '', editText: '', editBaseline: '' });
    return drafts.get(date);
  };

  // Plan can be showing a different date. Always follow the focus timer's day.
  const goalDialog = $g('minimalGoalDialog'), quick = $g('minimalGoalQuick');
  let picker = null, quickContext = null, quickKey = '', earlierContext = null;
  const labels = { deep: 'Deep', shallow: 'Shallow', unknown: 'Unlabelled' };

  // Keep the suggestion inside the Auto option. A manual choice survives typing.
  function showWorkType(prefix) {
    const text = $g(prefix + 'Input').value.trim(), select = $g(prefix + 'Label');
    const hint = $g(prefix + 'LabelHint'), auto = select.options[0];
    const result = text && MetronGoalLabels.classify(text);
    const suggested = result ? labels[result.label] : '';
    const mixed = result?.domain === 'Mixed' && select.value === 'auto';
    const title = 'Auto · ' + (suggested || 'Work type');
    if (auto.textContent !== title) auto.textContent = title;
    let status = suggested && select.value === 'auto' ? 'Suggested work type · ' + suggested : '';
    if (mixed) status = 'Deep and shallow tasks found. Choose a type, split the goal or keep it unlabelled.';
    hint.classList.toggle('sr-only', !mixed);
    if (prefix === 'minimalGoal') {
      // Only Focus reuses an exact match. Plan permits independent goals with the same title.
      const match = typedGoalMatch(currentDate, text);
      if (picker) picker.matchId = match?.id;
      select.hidden = !!match;
      hint.classList.toggle('sr-only', !match && !mixed);
      if (match) {
        const type = labels[match.pace?.label] || labels[MetronGoalLabels.classify(match.text).label];
        status = (match.done ? 'Already completed' : 'Already in Goals') + ' · Keeps its current type (' + type + ').';
      }
      const submit = $g('minimalGoalForm').querySelector('button[type=submit]');
      const action = match ? 'Select existing goal' : 'Add to goals & select';
      if (submit.textContent !== action) submit.textContent = action;
    }
    if (hint.textContent !== status) hint.textContent = status;
  }

  function setNewGoal(prefix, text = '', label = 'auto') {
    $g(prefix + 'Input').value = text;
    $g(prefix + 'Label').value = label;
    showWorkType(prefix);
  }

  // Import, clear and replacement from another tab must release even hidden drafts.
  function checkDraftOwner() {
    if (draftOwner === state) return true;
    draftOwner = state;
    selectedDate = currentDate;
    drafts.clear();
    releaseReorder();
    signature = '';
    $g('priorityList').replaceChildren();
    setNewGoal('priority');
    setNewGoal('minimalGoal');
    if (goalDialog.open) goalDialog.close();
    picker = null;
    $g('minimalGoalChoices').replaceChildren();
    quick.replaceChildren();
    quickKey = '';
    quickContext = null;
    earlierContext = null;
    $g('goalEarlier').hidden = true;
    $g('goalEarlierList').replaceChildren();
    message();
    return false;
  }

  function directionTarget() {
    const block = getSelected();
    if (block && !block.done && FOCUS_TYPES.has(block.type)) return block;
    // During a break the user can already set up the next focus block.
    const next = block && nextUnfinished();
    return next && FOCUS_TYPES.has(next.type) ? next : null;
  }

  function originalDate(goal, date) {
    const source = goal.origin.slice(0, 10);
    return prettyDate(source, {day:'numeric', month:'short', ...(source.slice(0,4) === date.slice(0,4) ? {} : {year:'numeric'})});
  }

  function dismissButton(goal, index) {
    const suggestion = index !== undefined;
    const label = (suggestion ? 'Hide suggestion' : 'Remove from Plan') + ' · ' + goal.text;
    const attr = suggestion ? `data-hide-recent="${index}"` : `data-remove-direction="${E(goal.id)}"`;
    return `<button type="button" class="goal-dismiss" ${attr} aria-label="${E(label)}" title="${E(label)}">${icon('x')}</button>`;
  }

  function directionButton(goal, selectedId, compact = false) {
    const chosen = goal.id === selectedId;
    const mark = chosen ? icon('check') : '';
    const choice = `<button type="button" class="direction-option" data-direction-goal="${E(goal.id)}"
      aria-pressed="${chosen}" title="${E(goal.text)}"><span>${E(goal.text)}</span>${goal.pace?.target ? '<small>' + (goal.trackedMs>=goal.pace.target*60000 ? 'Target reached' : E(duration(goal.pace.target*60000-goal.trackedMs))+' left') + '</small>' : ''}${goal.origin ? '<small>From ' + E(originalDate(goal, currentDate)) + '</small>' : ''}${mark}</button>`;
    if (compact && !goal.origin) return choice;
    return `<div class="direction-pair">${choice}${dismissButton(goal)}</div>`;
  }

  function recentButton({source, goal}, index) {
    const when = currentDate !== dateKey() ? prettyDate(source, {day:'numeric', month:'short'})
      : source === shiftDate(currentDate, -1) ? 'Yesterday' : '2 days ago';
    const action = `${goal.text} · ${when}. Add to Plan and select for this block`;
    return `<div class="direction-pair"><button type="button" class="direction-option direction-recent" data-recent-goal="${index}"
      aria-label="${E(action)}" title="${E(action)}"><span>${E(goal.text)}</span><small>${E(when)}</small></button>${dismissButton(goal, index)}</div>`;
  }

  function renderDirection() {
    checkDraftOwner();
    const block = directionTarget();
    window.MetronPace?.resume(block?.intendedGoal);
    if (goalDialog.open && (picker?.owner !== state || picker.date !== currentDate || picker.block !== block)) goalDialog.close();
    $g('minimalDirection').hidden = !block;
    if (!block) { quickKey = ''; quickContext = null; quick.replaceChildren(); return; }
    const selected = block.intendedGoal;
    const goals = planGoalChoices(currentDate).filter(g => !g.done);
    const next = block !== getSelected();
    const label = next ? 'NEXT FOCUS' : currentDate === dateKey() ? 'TODAY’S DIRECTION' : 'BLOCK DIRECTION';
    minimalSetText('minimalDirectionLabel', label);
    const goalStep = isSlowGoalBlock(block);
    const title = selected?.text || (goalStep ? 'What’s one thing you want to do today?' : next ? 'What will you work on next?' : 'What are you working towards?');
    minimalSetText('minimalGoalText', title);
    const button = $g('minimalGoal');
    button.classList.toggle('empty', !selected);
    button.title = (selected ? 'Change goal for ' : 'Choose a goal for ') + block.title;
    button.setAttribute('aria-label', selected ? `Change main goal for ${block.title}. ${title}` : `Choose a main goal for ${block.title}`);
    // Keep today's first three choices. Fill spare slots with recent goals and
    // always leave room for one suggestion if today's list already fills them.
    const limit = 3;
    const recent = selected ? [] : recentGoalChoices(currentDate);
    const preview = recent.slice(0, Math.max(1, limit - goals.length));
    quickContext = { owner: state, date: currentDate, block, recent: preview, goals };
    const key = JSON.stringify([currentDate, dateKey(), block.id, goalStep, selected?.id, goals, preview, recent.length]);
    if (key === quickKey) return;
    quickKey = key;
    quick.hidden = !!selected;
    if (selected) { quick.replaceChildren(); return; }
    const more = goals.length > limit || recent.length > preview.length;
    quick.innerHTML = goals.slice(0, limit).map(goal => directionButton(goal, null, true)).join('')
      + preview.map(recentButton).join('')
      + (more ? `<button type="button" class="direction-option direction-more" id="minimalGoalAll">${recent.length ? 'More goals' : 'All ' + goals.length + ' goals'}</button>` : '')
      + `<button type="button" class="direction-option direction-other" id="minimalGoalQuickOther">${icon('plus')}${goalStep ? 'Write a goal' : 'Something else'}</button>`;
  }

  function directionError(message = '') {
    $g('minimalGoalError').textContent = message;
    $g('minimalGoalError').hidden = !message;
    $g('minimalGoalRecovery').hidden = !message || !(ThesisCloud.pending || saveBlocked || !storageOK);
  }

  function showCustomGoal() {
    $g('minimalGoalForm').hidden = false;
    $g('minimalGoalOther').hidden = true;
    $g('minimalGoalOther').setAttribute('aria-expanded', 'true');
    $g('minimalGoalInput').focus();
  }

  function fillDirection(block) {
    const recent = recentGoalChoices(currentDate);
    const goals = planGoalChoices(currentDate).filter(g => !g.done);
    picker = { owner: state, date: currentDate, block, recent, goals };
    $g('minimalGoalBlock').textContent = `Choose one main goal for “${block.title}”.`;
    const list = $g('minimalGoalChoices');
    list.innerHTML = goals.map(goal => directionButton(goal, block.intendedGoal?.id)).join('')
      + (recent.length ? '<p class="direction-recent-heading">Earlier goals · Select to add to Plan</p>' + recent.map(recentButton).join('') : '');
    $g('minimalGoalClear').hidden = !block.intendedGoal;
    return list;
  }

  function openDirection(custom = false) {
    checkDraftOwner();
    const block = directionTarget();
    if (!block || goalDialog.open) return;
    const list = fillDirection(block);
    setNewGoal('minimalGoal');
    $g('minimalGoalForm').hidden = true;
    $g('minimalGoalOther').hidden = false;
    $g('minimalGoalOther').setAttribute('aria-expanded', 'false');
    directionError();
    goalDialog.showModal();
    if (custom || (!picker.goals.length && !picker.recent.length)) showCustomGoal();
    else (list.querySelector('[aria-pressed=true]') || list.querySelector('button')).focus();
  }

  function setDirection(choice, context) {
    const block = directionTarget();
    if (!block || !context || context.owner !== state || context.date !== currentDate ||
        context.block !== block || pendingBlockFeedback()) {
      if (goalDialog.open) goalDialog.close();
      renderDirection();
      toast('This block changed. Choose the goal again.');
      return;
    }
    const result = chooseBlockGoal(currentDate, block, choice);
    if (!result.ok) {
      if (!goalDialog.open) openDirection();
      directionError(result.message);
      return;
    }
    if (goalDialog.open) goalDialog.close();
    renderDirection();
    $g('minimalGoal').focus({ preventScroll: true });
  }
  $g('minimalGoal').addEventListener('click', () => openDirection());
  function removalMessage(date, goal) {
    const started = state.days[date].blocks.some(b => b.intendedGoal?.id === goal.id && !b.done &&
      (runningFor(b, date) || b.remainingMs !== b.minutes * 60000));
    return goal.text + '\n' + (started
      ? 'This block has started. You won’t be able to assign its time to this goal. Previously recorded time will stay.'
      : 'Remove this goal from the plan? Its recorded time and earlier plans will stay.');
  }

  // Keep selection and removal on separate buttons. The confirmation can
  // outlive the original block, day, edit draft or even the entire workspace.
  async function dismissChoice(button, context, fromPlan = false) {
    if (!context) return;
    const { owner, date, block } = context;
    const modal = goalDialog.open;
    const id = button.dataset.removeDirection;
    const recent = id ? null : context.recent[Number(button.dataset.hideRecent)];
    const snapshot = id ? context.goals.find(g => g.id === id) : recent?.goal;
    const original = id && owner.days[date]?.priorities.find(g => g.id === id);
    const report = text => {
      if (fromPlan) message(text, true);
      else if (goalDialog.open) directionError(text);
      else toast(text);
    };
    const valid = () => owner === state && !document.hidden &&
      (fromPlan ? currentView === 'plan' && selectedDate === date && date === dateKey()
        : currentView === 'daily' && currentDate === date && directionTarget() === block &&
          !pendingBlockFeedback() && (modal ? goalDialog.open && picker === context : !goalDialog.open)) &&
      (!id || (original && !original.done && original.text === snapshot?.text &&
        state.days[date].priorities.includes(original)));
    if (!snapshot || !valid()) return;
    if (id && draftFor(date).editId === id) {
      report('Save or cancel your edit in Plan before removing this goal.');
      return;
    }
    const question = id ? removalMessage(date, snapshot)
      : snapshot.text + '\nHide this suggestion in Plan and Focus? Its original plan and recorded time will stay.';
    if (!await confirmAction(id ? 'Remove goal?' : 'Hide suggestion?', question, id ? 'Remove' : 'Hide')) return;
    if (!valid() || (id && draftFor(date).editId === id)) return;
    const result = id ? removeGoal(date, id) : hideRecentGoal(date, recent);
    if (!result.ok) { report(result.message); return; }
    if (modal) {
      // Removing the intended goal can replace an unstarted block in place.
      const list = fillDirection(directionTarget());
      directionError();
      if (!$g('minimalGoalForm').hidden) showWorkType('minimalGoal');
      (list.querySelector('[aria-pressed=true]') || list.querySelector('[data-direction-goal],[data-recent-goal]') ||
        ($g('minimalGoalForm').hidden ? $g('minimalGoalOther') : $g('minimalGoalInput'))).focus({preventScroll:true});
    }
    if (fromPlan) message();
    render(true);
    if (fromPlan) ($g('goalEarlierList').querySelector('button') || $g('priorityInput')).focus({preventScroll:true});
    else if (!modal) $g('minimalGoal').focus({preventScroll:true});
    toast(result.message);
  }

  function pickDirection(event, context) {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-hide-recent') || button.hasAttribute('data-remove-direction')) {
      dismissChoice(button, context);
    } else if (button.dataset.directionGoal) {
      setDirection({ id: button.dataset.directionGoal }, context);
    } else if (button.hasAttribute('data-recent-goal')) {
      const recent = context?.recent[Number(button.dataset.recentGoal)];
      if (recent) setDirection({ recent }, context);
    } else openDirection(button.id === 'minimalGoalQuickOther');
  }
  quick.addEventListener('click', event => pickDirection(event, quickContext));
  $g('minimalGoalChoices').addEventListener('click', event => {
    if (goalDialog.open) pickDirection(event, picker);
  });
  $g('minimalGoalOther').addEventListener('click', showCustomGoal);
  $g('minimalGoalClear').addEventListener('click', () => setDirection({ id: null }, picker));
  $g('minimalGoalInput').addEventListener('input', () => showWorkType('minimalGoal'));
  $g('minimalGoalLabel').addEventListener('change', () => showWorkType('minimalGoal'));
  $g('minimalGoalForm').addEventListener('submit', event => {
    event.preventDefault();
    if (!checkDraftOwner() || !goalDialog.open || !picker || event.target.hidden || document.hidden || currentView !== 'daily') return;
    const matchId = picker.matchId;
    showWorkType('minimalGoal');
    if (matchId && matchId !== picker.matchId) {
      directionError('This goal changed. Check its name and work type before saving.');
      return;
    }
    setDirection({ text: $g('minimalGoalInput').value, label: $g('minimalGoalLabel').value }, picker);
  });
  $g('minimalGoalRecovery').addEventListener('click', () => $g('cloudOpen')?.click());
  for (const id of ['minimalGoalCancel', 'minimalGoalClose']) $g(id).addEventListener('click', () => goalDialog.close());
  goalDialog.addEventListener('close', () => {
    if (!goalDialog.open) { picker = null; $g('minimalGoalChoices').replaceChildren(); setNewGoal('minimalGoal'); }
  });

  function timeLabel(ms) {
    if (!(ms > 0)) return '0m';
    if (ms < 1000) return '<1s';
    const seconds = Math.round(ms / 1000), hours = Math.floor(seconds / 3600);
    const mins = Math.floor(seconds % 3600 / 60), secs = seconds % 60;
    return [hours ? hours + 'h' : '', mins ? mins + 'm' : '', secs ? secs + 's' : ''].filter(Boolean).join(' ');
  }

  function captureDraft() {
    if (!checkDraftOwner()) return;
    const draft = draftFor(selectedDate);
    draft.add = $g('priorityInput').value;
    draft.label = $g('priorityLabel').value;
    if (draft.editId && $g('goalEditText')) draft.editText = $g('goalEditText').value;
  }

  function hasDraft() {
    captureDraft();
    return !!reorder || [...drafts.values()].some(d => d.add.trim() || d.label !== 'auto' || d.editId && d.editText !== d.editBaseline);
  }

  function message(text = '', recovery = false) {
    $g('goalPlanError').textContent = text;
    $g('goalPlanError').hidden = !text;
    $g('goalPlanRecovery').hidden = !recovery;
  }

  function announce(text) {
    $g('goalReorderStatus').textContent = text;
  }

  function focusHandle(id) {
    if (currentView !== 'plan' || document.hidden || document.querySelector('dialog[open]')) return;
    [...$g('priorityList').querySelectorAll('[data-reorder-goal]')]
      .find(node => node.dataset.reorderGoal === id)?.focus({ preventScroll: true });
  }

  function reorderCurrent(move, choices = planGoalChoices(move.date)) {
    return move.owner === state && move.date === selectedDate && !draftFor(move.date).editId
      && move.baseline === JSON.stringify(choices) && !ThesisCloud.pending && !ThesisCloud.locked && !saveBlocked
      && currentView === 'plan' && !document.hidden && !document.querySelector('dialog[open]');
  }

  function reorderFailure() {
    return ThesisCloud.pending || ThesisCloud.locked || saveBlocked
      ? 'Your goal order was not saved. Review local saving, then try again.'
      : 'The workspace changed. Review the goal order and try again.';
  }

  // Only the DOM changes while a handle is held. Clearing the interaction before
  // releasing capture prevents lostpointercapture from cancelling a saved drop.
  function releaseReorder() {
    const move = reorder;
    if (!move) return null;
    reorder = null;
    cancelAnimationFrame(move.scrollFrame);
    $g('priorityList').classList.remove('goal-reordering');
    move.row.classList.remove('goal-reorder-moving');
    try { $g('priorityList').releasePointerCapture?.(move.pointerId); } catch (_) {}
    return move;
  }

  function cancelReorder(text = 'Goal move cancelled.', refresh = true) {
    const move = releaseReorder();
    if (!move) return;
    if (refresh) { render(true); focusHandle(move.id); }
    if (text) announce(text);
  }

  function checkReorder() {
    if (!reorder) return false;
    if (reorderCurrent(reorder)) return true;
    const text = reorderFailure();
    cancelReorder(text);
    saved({ ok: false, message: text });
    return false;
  }

  function canReorder() {
    if (draftFor(selectedDate).editId) {
      message('Save or cancel the goal you are editing before reordering.');
      $g('goalEditText')?.focus();
      return false;
    }
    if (ThesisCloud.pending || ThesisCloud.locked || saveBlocked) {
      saved({ ok: false, message: reorderFailure() });
      return false;
    }
    return currentView === 'plan' && !document.hidden && !document.querySelector('dialog[open]');
  }

  function saveOrder(move, orderedIds) {
    if (!reorderCurrent(move)) {
      const text = reorderFailure();
      saved({ ok: false, message: text }); render(true); announce(text); return;
    }
    if (orderedIds.every((id, index) => id === move.ids[index])) {
      render(true); focusHandle(move.id); announce('Goal order unchanged.'); return;
    }
    const ok = saved(reorderGoals(move.date, orderedIds, move.ids));
    render(true);
    focusHandle(move.id);
    announce(ok ? `Moved ${move.text} to position ${orderedIds.indexOf(move.id) + 1} of ${orderedIds.length}.`
      : 'Goal order was not saved. Review local saving and try again.');
  }

  function previewOrder(y) {
    const move = reorder, list = $g('priorityList');
    const next = [...list.children].find(row => {
      if (row === move.row) return false;
      const rect = row.getBoundingClientRect();
      return y < rect.top + rect.height / 2;
    }) || null;
    if (move.row.nextElementSibling !== next) {
      list.insertBefore(move.row, next);
      // Moving a focused node can blur it; capture belongs to the stable list.
      focusHandle(move.id);
    }
  }

  function scrollContainer() {
    for (let node = $g('priorityList').parentElement; node; node = node.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight) return node;
    }
    return document.scrollingElement || document.documentElement;
  }

  function scrollWhileDragging(now) {
    if (!checkReorder() || !reorder.active) return;
    const move = reorder, node = move.scroller;
    const viewport = node === document.scrollingElement || node === document.documentElement || node === document.body;
    const rect = viewport ? { top: 0, bottom: window.innerHeight } : node.getBoundingClientRect();
    const top = Math.max(0, rect.top), bottom = Math.min(window.innerHeight, rect.bottom), edge = Math.min(56, (bottom - top) / 3);
    const direction = move.y < top + edge ? -Math.min(1, (top + edge - move.y) / edge)
      : move.y > bottom - edge ? Math.min(1, (move.y - bottom + edge) / edge) : 0;
    if (edge > 0 && direction && node.scrollHeight > node.clientHeight) {
      const before = node.scrollTop, elapsed = Math.min(32, now - (move.lastFrame || now - 16));
      node.scrollTop = Math.max(0, Math.min(node.scrollHeight - node.clientHeight, before + direction * elapsed * .6));
      if (node.scrollTop !== before) previewOrder(move.y);
    }
    move.lastFrame = now;
    move.scrollFrame = requestAnimationFrame(scrollWhileDragging);
  }

  function removedGoals(choices) {
    const active = new Set(choices.map(g => g.id)), removed = new Map();
    for (const session of state.days[selectedDate]?.goalSessions || []) {
      for (const goal of session.goals || []) {
        if (active.has(goal.id) || !(goal.ms > 0)) continue;
        const old = removed.get(goal.id) || { id: goal.id, text: goal.text, trackedMs: 0 };
        old.trackedMs += goal.ms;
        old.text = goal.text;
        removed.set(goal.id, old);
      }
    }
    return [...removed.values()];
  }

  function render(force = false) {
    renderDirection();
    window.MetronPace?.changed();
    const choices = planGoalChoices(selectedDate), draft = draftFor(selectedDate), removed = removedGoals(choices);
    if (reorder && !reorderCurrent(reorder, choices)) {
      const text = reorderFailure();
      releaseReorder(); force = true;
      saved({ ok: false, message: text }); announce(text);
    }
    const today = dateKey(), tomorrow = shiftDate(today, 1);
    const relative = selectedDate === today ? 'Today’s goals' : selectedDate === tomorrow ? 'Tomorrow’s goals' : 'Your goals';
    $g('goalPlanHeading').textContent = relative;
    $g('goalPlanDayLabel').textContent = prettyDate(selectedDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    if (document.activeElement !== $g('goalPlanDate')) $g('goalPlanDate').value = selectedDate;
    $g('goalToday').setAttribute('aria-pressed', String(selectedDate === today));
    $g('goalTomorrow').setAttribute('aria-pressed', String(selectedDate === tomorrow));
    const finished = choices.filter(g => g.done).length;
    $g('goalPlanCount').textContent = choices.length ? `${finished} of ${choices.length} completed` : '0 goals';
    const total = [...choices, ...removed].reduce((sum, goal) => sum + goal.trackedMs, 0);
    $g('goalPlanTime').textContent = `${timeLabel(total)} on goals`;
    const overflow = state.days[selectedDate]?.goalOverflow || 0;
    $g('goalOverflow').hidden = !overflow;
    $g('goalOverflow').textContent = overflow
      ? `This plan reached 50 goals. ${overflow} open ${overflow === 1 ? 'goal stayed' : 'goals stayed'} in earlier plans.` : '';
    $g('goalPlanEmpty').hidden = choices.length > 0;
    $g('goalAddButton').disabled = choices.length >= 50;
    $g('priorityInput').placeholder = choices.length >= 50 ? '50 goals on this day' : 'e.g. Finish the introduction draft';
    $g('goalReorderHint').hidden = choices.length < 2;
    $g('goalReorderHint').firstChild.textContent = draft.editId
      ? 'Save or cancel your edit before reordering goals.' : 'Drag the handles to put important goals first.';
    // Timer refreshes may update the heading, but must leave a live preview and
    // its pointer capture in place until the interaction ends.
    if (reorder) return;
    const earlier = selectedDate === today ? recentGoalChoices(selectedDate) : [];
    earlierContext = { owner: state, date: selectedDate, recent: earlier };
    const nextSignature = JSON.stringify([selectedDate, choices, removed, earlier, draft.editId]);
    if (force || nextSignature !== signature) {
      captureDraft();
      signature = nextSignature;
      const focused = document.activeElement?.closest('[data-goal-id]');
      const focusedId = focused?.dataset.goalId;
      const focusedAction = document.activeElement?.hasAttribute('data-priority-check') ? 'check'
        : document.activeElement?.hasAttribute('data-edit-goal') ? 'edit'
        : document.activeElement?.hasAttribute('data-remove-priority') ? 'remove'
        : document.activeElement?.hasAttribute('data-reorder-goal') ? 'reorder' : '';
      const firstCarried = state.days[selectedDate]?.customGoalOrder ? -1 : choices.findIndex(g => g.origin);
      $g('priorityList').innerHTML = choices.map((goal, index) => {
        const heading = index === firstCarried ? '<strong class="goal-carry-heading">Carried over</strong>' : '';
        const since = goal.origin ? `<small class="goal-since">From ${E(originalDate(goal, selectedDate))}</small>` : '';
        if (goal.id === draft.editId) return `<li class="goal-item goal-editing" data-goal-id="${E(goal.id)}">${heading}<form id="goalEditForm" class="goal-edit-form"><label class="sr-only" for="goalEditText">Edit goal</label><input id="goalEditText" maxlength="300" required type="text" autocomplete="off"><div><button type="submit" class="btn primary">Save</button><button type="button" class="btn" id="goalEditCancel">Cancel</button></div></form></li>`;
        return `<li class="goal-item ${goal.done ? 'priority-done' : ''}" data-goal-id="${E(goal.id)}">${heading}<button type="button" class="icon-btn goal-reorder-handle" data-reorder-goal="${E(goal.id)}" aria-label="Reorder goal: ${E(goal.text)}. Position ${index + 1} of ${choices.length}." aria-describedby="goalReorderHint" aria-keyshortcuts="ArrowUp ArrowDown Home End" aria-disabled="${!!draft.editId || choices.length < 2}" title="${draft.editId ? 'Save or cancel your edit before reordering' : 'Drag to reorder · arrow keys also work'}">${icon('grip')}</button><label><input type="checkbox" data-priority-check="${E(goal.id)}" ${goal.done ? 'checked' : ''} aria-label="Mark ${E(goal.text)} as ${goal.done ? 'incomplete' : 'complete'}"><span>${E(goal.text)}${since}</span></label>${window.MetronPace?.badge(goal) || ''}<span class="goal-tracked-time" aria-label="${E(timeLabel(goal.trackedMs))} of recorded focus">${E(timeLabel(goal.trackedMs))}</span><div class="goal-row-actions"><button type="button" class="icon-btn" data-edit-goal="${E(goal.id)}" aria-label="Edit goal: ${E(goal.text)}" title="Edit goal">${icon('edit')}</button><button type="button" class="icon-btn" data-remove-priority="${E(goal.id)}" aria-label="Remove goal: ${E(goal.text)}" title="Remove goal">${icon('x')}</button></div></li>`;
      }).join('');
      if ($g('goalEditText')) $g('goalEditText').value = draft.editText;
      if (focusedId && focusedAction) {
        const attr = { check: 'data-priority-check', edit: 'data-edit-goal', remove: 'data-remove-priority', reorder: 'data-reorder-goal' }[focusedAction];
        [...$g('priorityList').querySelectorAll(`[${attr}]`)].find(n => n.getAttribute(attr) === focusedId)?.focus({ preventScroll: true });
      }
      $g('goalEarlier').hidden = !earlier.length;
      $g('goalEarlierList').innerHTML = earlier.map(({goal,source}, index) =>
        `<li><span>${E(goal.text)}</span><small>${E(prettyDate(source,{day:'numeric',month:'short'}))}</small>${dismissButton(goal,index)}</li>`).join('');
      $g('goalRemovedList').innerHTML = removed.map(goal => `<li><span>${E(goal.text)}</span><span>${E(timeLabel(goal.trackedMs))}</span></li>`).join('');
      $g('goalRemovedHistory').hidden = !removed.length;
    }
  }

  function changed() {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; render(); });
  }

  function selectDate(date) {
    if (!validDate(date)) { $g('goalPlanDate').value = selectedDate; message('Choose a valid date.'); return false; }
    captureDraft();
    cancelReorder('Goal move cancelled.', false);
    selectedDate = date;
    const draft = draftFor(date);
    setNewGoal('priority', draft.add, draft.label);
    // The old day's editor must not overwrite this day's draft during render.
    $g('priorityList').replaceChildren();
    signature = '';
    message();
    render(true);
    return true;
  }

  function saved(result) {
    if (!result.ok) { message(result.message || 'This goal could not be saved. Please try again.', true); return false; }
    message();
    return true;
  }

  $g('priorityForm').addEventListener('submit', event => {
    event.preventDefault();
    if (!checkDraftOwner() || currentView !== 'plan' || document.hidden || event.target.closest('[hidden]') || document.querySelector('dialog[open]')) return;
    cancelReorder('');
    captureDraft();
    const draft = draftFor(selectedDate), text = draft.add.trim();
    if (!text) { $g('priorityInput').focus(); return; }
    if (!saved(saveGoal(selectedDate, { text, label: draft.label }))) return;
    draft.add = '';
    draft.label = 'auto';
    setNewGoal('priority');
    render(true);
    $g('priorityInput').focus();
  });
  function previewDraft() { captureDraft(); showWorkType('priority'); }
  $g('priorityInput').addEventListener('input', previewDraft);
  $g('priorityLabel').addEventListener('change', previewDraft);
  $g('goalToday').addEventListener('click', () => selectDate(dateKey()));
  $g('goalTomorrow').addEventListener('click', () => selectDate(shiftDate(dateKey(), 1)));
  $g('goalPlanDate').addEventListener('change', event => selectDate(event.target.value));
  $g('goalPlanRecovery').addEventListener('click', () => $g('cloudOpen')?.click());

  $g('priorityList').addEventListener('pointerdown', event => {
    const handle = event.target.closest('[data-reorder-goal]');
    if (!handle || event.button !== 0 || event.isPrimary === false || reorder) return;
    event.preventDefault();
    if (!canReorder()) return;
    const choices = planGoalChoices(selectedDate), id = handle.dataset.reorderGoal;
    const goal = choices.find(item => item.id === id);
    if (!goal || choices.length < 2) return;
    captureDraft(); message();
    reorder = { owner: state, date: selectedDate, id, text: goal.text,
      ids: choices.map(item => item.id), baseline: JSON.stringify(choices),
      row: handle.closest('[data-goal-id]'), pointerId: event.pointerId,
      startX: event.clientX, startY: event.clientY, y: event.clientY,
      active: false, scroller: scrollContainer(), scrollFrame: 0, lastFrame: 0 };
    handle.focus({ preventScroll: true });
    try { $g('priorityList').setPointerCapture?.(event.pointerId); } catch (_) {}
  });
  document.addEventListener('pointermove', event => {
    if (!reorder || event.pointerId !== reorder.pointerId || !checkReorder()) return;
    reorder.y = event.clientY;
    if (!reorder.active) {
      if (Math.hypot(event.clientX - reorder.startX, event.clientY - reorder.startY) < 6) return;
      reorder.active = true;
      reorder.row.classList.add('goal-reorder-moving');
      $g('priorityList').classList.add('goal-reordering');
      announce(`Moving ${reorder.text}. Release to place it, or press Escape to cancel.`);
      reorder.scrollFrame = requestAnimationFrame(scrollWhileDragging);
    }
    event.preventDefault();
    previewOrder(event.clientY);
  }, { passive: false });
  document.addEventListener('pointerup', event => {
    if (!reorder || event.pointerId !== reorder.pointerId || !checkReorder()) return;
    if (!reorder.active) { releaseReorder(); return; }
    event.preventDefault();
    previewOrder(event.clientY);
    const orderedIds = [...$g('priorityList').children].map(row => row.dataset.goalId);
    const move = releaseReorder();
    saveOrder(move, orderedIds);
  });
  document.addEventListener('pointercancel', event => {
    if (reorder && event.pointerId === reorder.pointerId) cancelReorder();
  });
  $g('priorityList').addEventListener('lostpointercapture', event => {
    if (reorder && event.pointerId === reorder.pointerId) cancelReorder();
  });
  $g('priorityList').addEventListener('dragstart', event => {
    if (event.target.closest('[data-reorder-goal]')) event.preventDefault();
  });
  document.addEventListener('keydown', event => {
    if (reorder && (event.key === 'Escape' || event.key === 'Tab')) {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); }
      cancelReorder();
    }
  }, true);
  window.addEventListener('blur', () => cancelReorder());
  window.addEventListener('storage', () => {
    // The local adapter's handler runs first and marks a competing save pending.
    if (reorder) checkReorder();
  });
  $g('priorityList').addEventListener('keydown', event => {
    const handle = event.target.closest('[data-reorder-goal]');
    if (!handle || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)
      || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const id = handle.dataset.reorderGoal;
    cancelReorder('');
    if (!canReorder()) return;
    const choices = planGoalChoices(selectedDate), ids = choices.map(goal => goal.id), from = ids.indexOf(id);
    if (from < 0) return;
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? ids.length - 1
      : Math.max(0, Math.min(ids.length - 1, from + (event.key === 'ArrowUp' ? -1 : 1)));
    if (from === to) { announce(`${choices[from].text} is already in position ${from + 1} of ${ids.length}.`); return; }
    captureDraft();
    const orderedIds = ids.slice();
    orderedIds.splice(from, 1); orderedIds.splice(to, 0, id);
    saveOrder({ owner: state, date: selectedDate, id, text: choices[from].text, ids, baseline: JSON.stringify(choices) }, orderedIds);
  });

  $g('goalEarlierList').addEventListener('click', event => {
    const button = event.target.closest('[data-hide-recent]');
    if (button) dismissChoice(button, earlierContext, true);
  });
  $g('priorityList').addEventListener('change', event => {
    const id = event.target.dataset.priorityCheck;
    if (!id) return;
    cancelReorder('');
    const ok = saved(saveGoal(selectedDate, { id, done: event.target.checked }));
    render(true);
    if (!ok) return;
  });
  $g('priorityList').addEventListener('input', captureDraft);
  $g('priorityList').addEventListener('submit', event => {
    if (event.target.id !== 'goalEditForm') return;
    event.preventDefault();
    captureDraft();
    const draft = draftFor(selectedDate);
    if (!draft.editId || !draft.editText.trim()) return;
    if (!saved(saveGoal(selectedDate, { id: draft.editId, text: draft.editText }))) return;
    draft.editId = ''; draft.editText = ''; draft.editBaseline = '';
    render(true);
    $g('priorityInput').focus();
  });
  $g('priorityList').addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    const draft = draftFor(selectedDate);
    if (button.hasAttribute('data-reorder-goal')) {
      if (draft.editId) canReorder();
      return;
    }
    cancelReorder('');
    if (button.id === 'goalEditCancel') {
      draft.editId = ''; draft.editText = ''; draft.editBaseline = ''; message(); render(true); return;
    }
    const edit = button.dataset.editGoal;
    if (edit) {
      captureDraft();
      if (draft.editId && draft.editText !== draft.editBaseline) {
        message('Save or cancel the goal you are editing before opening another.');
        $g('goalEditText')?.focus();
        return;
      }
      const goal = planGoalChoices(selectedDate).find(g => g.id === edit);
      if (!goal) return;
      draft.editId = goal.id; draft.editText = goal.text; draft.editBaseline = goal.text;
      $g('goalEditForm')?.remove();
      message(); render(true); $g('goalEditText')?.focus(); return;
    }
    const id = button.dataset.removePriority;
    if (!id) return;
    const date = selectedDate, owner = state, goal = owner.days[date]?.priorities.find(g => g.id === id);
    if (!goal) return;
    const question = removalMessage(date, goal);
    if (!await confirmAction('Remove this goal?', question, 'Remove')) return;
    if (owner !== state || date !== selectedDate || !owner.days[date]?.priorities.includes(goal)) { message('The workspace changed. Review the goal and try again.'); return; }
    if (saved(removeGoal(date, id))) { render(true); $g('priorityInput').focus(); }
  });
  $g('notesGoalsLink')?.addEventListener('click', () => { selectDate(currentDate); setView('plan'); $g('priorityInput').focus(); });
  $g('minimalPlanDetails')?.addEventListener('click', () => {
    const schedule = $g('goalSchedule');
    if (!schedule) return;
    schedule.open = true;
    requestAnimationFrame(() => schedule.scrollIntoView({ behavior: 'auto', block: 'start' }));
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelReorder();
    else changed();
  });
  function newDay(previous, today) {
    // Let an active timer finish on its original day. Follow the calendar in
    // Plan only when the user has not picked a different day or begun editing.
    if (selectedDate === previous && !draftFor(previous).editId && !hasDraft()) selectDate(today);
    else changed();
  }
  window.MetronGoals = { render, renderDirection, changed, hasDraft, selectDate, newDay, timeLabel, get selectedDate() { return selectedDate; } };
  render(true);
})();
