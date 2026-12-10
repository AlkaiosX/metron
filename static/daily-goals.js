/* Daily goals are a user's checklist. Selecting a planning date never changes
   the active timer date; all saved edits use the workspace transaction helpers. */
(() => {
  'use strict';
  if (window.MetronGoals || !document.getElementById('dailyGoalsPanel')) return;
  const $g = id => document.getElementById(id), E = escapeHtml;
  const drafts = new Map();
  let selectedDate = currentDate, frame = 0, signature = '';
  const draftFor = date => {
    if (!drafts.has(date)) drafts.set(date, { add: '', editId: '', editText: '', editBaseline: '' });
    return drafts.get(date);
  };

  function timeLabel(ms) {
    if (!(ms > 0)) return '0m';
    if (ms < 1000) return '<1s';
    const seconds = Math.round(ms / 1000), hours = Math.floor(seconds / 3600);
    const mins = Math.floor(seconds % 3600 / 60), secs = seconds % 60;
    return [hours ? hours + 'h' : '', mins ? mins + 'm' : '', secs ? secs + 's' : ''].filter(Boolean).join(' ');
  }

  function captureDraft() {
    const draft = draftFor(selectedDate);
    draft.add = $g('priorityInput').value;
    if (draft.editId && $g('goalEditText')) draft.editText = $g('goalEditText').value;
  }

  function hasDraft() {
    captureDraft();
    return [...drafts.values()].some(d => d.add.trim() || d.editId && d.editText !== d.editBaseline);
  }

  function message(text = '', recovery = false) {
    $g('goalPlanError').textContent = text;
    $g('goalPlanError').hidden = !text;
    $g('goalPlanRecovery').hidden = !recovery;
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
    const choices = goalChoices(selectedDate), draft = draftFor(selectedDate), removed = removedGoals(choices);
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
    $g('goalPlanEmpty').hidden = choices.length > 0;
    $g('goalAddButton').disabled = choices.length >= 50;
    $g('priorityInput').placeholder = choices.length >= 50 ? '50 goals on this day' : 'e.g. Finish the introduction draft';
    const nextSignature = JSON.stringify([selectedDate, choices, removed, draft.editId]);
    if (force || nextSignature !== signature) {
      captureDraft();
      signature = nextSignature;
      const focused = document.activeElement?.closest('[data-goal-id]');
      const focusedId = focused?.dataset.goalId;
      const focusedAction = document.activeElement?.hasAttribute('data-priority-check') ? 'check'
        : document.activeElement?.hasAttribute('data-edit-goal') ? 'edit' : '';
      $g('priorityList').innerHTML = choices.map(goal => {
        if (goal.id === draft.editId) return `<li class="goal-item goal-editing" data-goal-id="${E(goal.id)}"><form id="goalEditForm" class="goal-edit-form"><label class="sr-only" for="goalEditText">Edit goal</label><input id="goalEditText" maxlength="300" required type="text" autocomplete="off"><div><button type="submit" class="btn primary">Save</button><button type="button" class="btn" id="goalEditCancel">Cancel</button></div></form></li>`;
        return `<li class="goal-item ${goal.done ? 'priority-done' : ''}" data-goal-id="${E(goal.id)}"><label><input type="checkbox" data-priority-check="${E(goal.id)}" ${goal.done ? 'checked' : ''} aria-label="Mark ${E(goal.text)} as ${goal.done ? 'incomplete' : 'complete'}"><span>${E(goal.text)}</span></label><span class="goal-tracked-time" aria-label="${E(timeLabel(goal.trackedMs))} of recorded focus">${E(timeLabel(goal.trackedMs))}</span><div class="goal-row-actions"><button type="button" class="icon-btn" data-edit-goal="${E(goal.id)}" aria-label="Edit goal: ${E(goal.text)}" title="Edit goal">${icon('edit')}</button><button type="button" class="icon-btn" data-remove-priority="${E(goal.id)}" aria-label="Remove goal: ${E(goal.text)}" title="Remove goal">${icon('x')}</button></div></li>`;
      }).join('');
      if ($g('goalEditText')) $g('goalEditText').value = draft.editText;
      if (focusedId && focusedAction) {
        const attr = focusedAction === 'check' ? 'data-priority-check' : 'data-edit-goal';
        [...$g('priorityList').querySelectorAll(`[${attr}]`)].find(n => n.getAttribute(attr) === focusedId)?.focus({ preventScroll: true });
      }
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
    selectedDate = date;
    $g('priorityInput').value = draftFor(date).add;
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
    captureDraft();
    const draft = draftFor(selectedDate), text = draft.add.trim();
    if (!text) { $g('priorityInput').focus(); return; }
    if (!saved(saveGoal(selectedDate, { text }))) return;
    draft.add = '';
    $g('priorityInput').value = '';
    render(true);
    $g('priorityInput').focus();
  });
  $g('priorityInput').addEventListener('input', captureDraft);
  $g('goalToday').addEventListener('click', () => selectDate(dateKey()));
  $g('goalTomorrow').addEventListener('click', () => selectDate(shiftDate(dateKey(), 1)));
  $g('goalPlanDate').addEventListener('change', event => selectDate(event.target.value));
  $g('goalPlanRecovery').addEventListener('click', () => $g('cloudOpen')?.click());

  $g('priorityList').addEventListener('change', event => {
    const id = event.target.dataset.priorityCheck;
    if (!id) return;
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
      const goal = goalChoices(selectedDate).find(g => g.id === edit);
      if (!goal) return;
      draft.editId = goal.id; draft.editText = goal.text; draft.editBaseline = goal.text;
      $g('goalEditForm')?.remove();
      message(); render(true); $g('goalEditText')?.focus(); return;
    }
    const id = button.dataset.removePriority;
    if (!id) return;
    const date = selectedDate, owner = state, goal = goalChoices(date).find(g => g.id === id);
    if (!goal) return;
    const question = goal.trackedMs > 0 ? `${goal.text}\nIts recorded focus time will stay in this day's history.` : goal.text;
    if (!await confirmAction('Remove this goal?', question, 'Remove')) return;
    if (owner !== state || date !== selectedDate) { message('The workspace changed. Review the goal and try again.'); return; }
    if (saved(removeGoal(date, id))) { render(true); $g('priorityInput').focus(); }
  });
  $g('notesGoalsLink')?.addEventListener('click', () => { selectDate(currentDate); setView('plan'); $g('priorityInput').focus(); });
  $g('minimalPlanDetails')?.addEventListener('click', () => {
    const schedule = $g('goalSchedule');
    if (!schedule) return;
    schedule.open = true;
    requestAnimationFrame(() => schedule.scrollIntoView({ behavior: 'auto', block: 'start' }));
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) changed(); });
  window.MetronGoals = { render, changed, hasDraft, selectDate, get selectedDate() { return selectedDate; } };
  render(true);
})();
