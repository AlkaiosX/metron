/* A required, local check-in for each newly completed focus interval.
   The workspace owns completion markers and start guards. This view never
   starts a timer, invents tracked time, or enables optional learning. */
(() => {
  'use strict';
  const P = MetronPlannerEngine;
  const dialog = document.createElement('dialog');
  dialog.id = 'completionFeedbackDialog';
  dialog.className = 'completion-feedback-dialog';
  dialog.setAttribute('aria-labelledby', 'completionFeedbackTitle');
  dialog.setAttribute('aria-describedby', 'completionFeedbackHint');
  dialog.setAttribute('closedby', 'none');
  document.body.append(dialog);

  const faces = {
    '1': '<path d="M8 14s1 3 4 3 4-3 4-3M8 9h.01M16 9h.01"/>',
    '0': '<path d="M8 15h8M8 9h.01M16 9h.01"/>',
    '-1': '<path d="M8 17s1-3 4-3 4 3 4 3M8 9h.01M16 9h.01"/>'
  };
  let view = null, frame = 0, saving = false;
  const pending = () => pendingBlockFeedback();
  const same = (a, b) => !!a && !!b && a.date === b.date && a.block.id === b.block.id && a.token === b.token;
  const matchesReturn = (item, info) => !!item && !!info && item.date === info.date &&
    item.block.id === info.blockId && item.token === info.completionToken;

  function existingNote(item) {
    const old = state.assistant?.feedback?.find(r => r.date === item.date && r.scope === 'interval' && r.targetId === item.block.id);
    return feedbackNote(item.block.completionFeedback?.note) || feedbackNote(old?.note);
  }

  function captureNote() {
    if (view?.noteOpen && $('completionFeedbackNote')) view.noteDraft = $('completionFeedbackNote').value;
  }

  function captureGoals() {
    if (!view || !$('completionFeedbackGoalList')) return;
    view.goalDraft = [...dialog.querySelectorAll('[data-completion-goal]:checked')].map(input => input.dataset.completionGoal);
  }

  function sameGoals(a, b) {
    return a.length === b.length && a.every(id => b.includes(id));
  }

  function goalTime(ms) {
    if (!(ms > 0)) return '0m';
    if (ms < 1) return '<0.001s';
    const seconds = Math.round(ms) / 1000;
    const hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds % 3600 / 60);
    const rest = Number((seconds % 60).toFixed(3));
    return [hours ? `${hours}h` : '', minutes ? `${minutes}m` : '', rest ? `${rest}s` : ''].filter(Boolean).join(' ');
  }

  function goalSummary() {
    if (!view || !$('completionFeedbackGoalSummary')) return;
    const count = view.goalDraft.length, total = view.goalTotalMs;
    const target = $('completionStepGoal'), step = $('completionStep');
    const chosen = target.value;
    if (chosen && !view.goalDraft.includes(chosen) && step.value) {
      // Keep the draft with its original goal if it is temporarily unchecked.
      view.stepDrafts.set(chosen,step.value);
      step.value='';
    }
    const options = view.goals.filter(g => view.goalDraft.includes(g.id));
    target.innerHTML = options.map(g => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.text)}</option>`).join('');
    target.value = view.goalDraft.includes(chosen) ? chosen : options[0]?.id || '';
    if (!step.value && view.stepDrafts.has(target.value)) {
      step.value=view.stepDrafts.get(target.value);
      view.stepDrafts.delete(target.value);
    }
    const active=options.find(g=>g.id===target.value);
    const previous=active && window.MetronPaceCore?.nextStep(state.days,view.date,active);
    const clear=$('completionClearStep');
    if (clear.dataset.goal!==target.value) clear.checked=false;
    clear.dataset.goal=target.value;
    $('completionClearLabel').hidden=!previous;
    clear.disabled=!previous;
    clear.title=previous||'';
    target.hidden = count < 2;
    $('completionNext').hidden = !count || !total;
    step.placeholder = 'Next step for ' + (options.find(g => g.id === target.value)?.text || 'this goal') + ' (optional)';
    let message = 'No goals for this day yet. Add them in Plan before your next block.';
    if (view.goals.length) {
      if (!(total > 0)) message = 'No recorded focus time for this block. You can still save how it felt.';
      else if (!count) message = `${goalTime(total)} of recorded focus. Select the goals you worked on, or leave this blank.`;
      else if (count === 1) message = `${goalTime(total)} will be added to this goal.`;
      else message = `${goalTime(total)} ÷ ${count} goals = ${goalTime(total / count)} each.`;
    }
    $('completionFeedbackGoalSummary').textContent = message;
  }

  function hasDraft() {
    if (!view || view.owner !== state) return false;
    captureNote();
    captureGoals();
    return !!$('completionClearStep')?.checked || !!$('completionStep')?.value.trim() || !!view.ratingDraft || (view.noteOpen && view.noteDraft !== view.noteBaseline) || !sameGoals(view.goalDraft, view.goalBaseline);
  }

  function close() {
    view = null;
    if (dialog.open) dialog.close();
  }

  function render(item) {
    const learning = state.assistant?.consent?.enabled === true;
    const note = existingNote(item);
    const goals = goalChoices(item.date), goalInfo = goalFeedbackInfo(item);
    const selected = goalInfo.selectedIds.filter(id => goals.some(goal => goal.id === id));
    const withGoals = goals.length > 0 && goalInfo.totalMs > 0;
    view = { owner: state, ...item, stepDrafts:new Map(), noteOpen: false, noteBaseline: note, noteDraft: note,
      goals, goalTotalMs: goalInfo.totalMs, goalBaseline: [...selected], goalDraft: [...selected] };
    dialog.innerHTML = `<div class="completion-feedback-shell">
      <span class="completion-feedback-eyebrow">${icon('check-badge')} BLOCK COMPLETE</span>
      <h2 id="completionFeedbackTitle" tabindex="-1">${withGoals ? 'What did you work on?' : 'How did it feel?'}</h2>
      <p class="completion-feedback-block">${escapeHtml(item.block.title)}</p>
      <p class="completion-feedback-date">${escapeHtml(prettyDate(item.date, { weekday: 'short', day: 'numeric', month: 'short' }))}</p>
      ${item.block.intendedGoal ? `<p id="completionFeedbackPlanned"><strong>Planned</strong> ${escapeHtml(item.block.intendedGoal.text)}${goals.some(goal => goal.id === item.block.intendedGoal.id) ? '' : ' · Removed from Goals'}</p>` : ''}
      <p id="completionFeedbackHint">${withGoals ? 'Check your goals, then rate the block to save.' : 'Choose one answer to continue.'}</p>
      <fieldset id="completionFeedbackGoals" class="completion-feedback-goals" aria-describedby="completionFeedbackGoalSummary completionFeedbackGoalHint">
        <legend>Goals <span>Optional</span></legend>
        <div id="completionFeedbackGoalList" class="completion-feedback-goal-list">
          ${goals.map(goal => `<label class="completion-feedback-goal"><input type="checkbox" data-completion-goal="${escapeHtml(goal.id)}" ${selected.includes(goal.id) ? 'checked' : ''} ${goalInfo.totalMs > 0 ? '' : 'disabled'}/><span class="completion-feedback-goal-text">${escapeHtml(goal.text)}${goal.done ? '<small>Completed</small>' : ''}</span></label>`).join('')}
        </div>
        <p id="completionFeedbackGoalSummary" class="completion-feedback-goal-summary" aria-live="polite" aria-atomic="true"></p>
        <p id="completionFeedbackGoalHint" class="completion-feedback-goal-hint" ${goals.length && goalInfo.totalMs > 0 ? '' : 'hidden'}>Only the goals you select here receive time. Mark them complete in Plan.</p>
      </fieldset>
      <div id="completionNext" hidden><label class="sr-only" for="completionStep">Next step (optional)</label>
      <select aria-label="Goal for next step" id="completionStepGoal"></select>
      <input id="completionStep" type="text" maxlength="240" autocomplete="off">
      <label id="completionClearLabel" hidden><input type="checkbox" id="completionClearStep">Clear the previous next step</label></div>
      <details id="completionActivity" class="activity-completion" hidden><summary>Activity during this block</summary><div id="completionActivityReport"></div></details>
      <div id="completionFeedbackNotePanel" class="completion-feedback-note-panel" hidden>
        <label for="completionFeedbackNote">Other — optional</label>
        <textarea id="completionFeedbackNote" maxlength="${FEEDBACK_NOTE_LIMIT}" rows="3" aria-describedby="completionFeedbackNoteHint" placeholder="Anything else you would like to remember."></textarea>
        <p id="completionFeedbackNoteHint">Saved on this device; not analysed yet. Choose an answer below to save your note.</p>
      </div>
      <section id="completionReturn" aria-labelledby="focusReturnTitle" hidden></section>
      <p id="completionRatingStatus" role="status" hidden></p>
      ${withGoals ? '<h3 class="completion-rating-heading">How did it feel?</h3>' : ''}
      <div class="completion-feedback-choices" role="group" aria-label="How this work block felt">
        ${[[1, 'Great'], [0, 'OK'], [-1, 'Not good']].map(([value, label]) => `<button type="button" data-completion-rating="${value}" class="completion-feedback-choice"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/>${faces[value]}</svg><span>${label}</span></button>`).join('')}
      </div>
      <button type="button" id="completionFeedbackOther" class="completion-feedback-other" aria-expanded="false" aria-controls="completionFeedbackNotePanel">Other / add a note…</button>
      <p class="completion-feedback-privacy">${learning ? 'Saved on this device. You can add details in Feedback history.' : 'Saved on this device. Optional learning stays off.'}</p>
      <p id="completionFeedbackError" class="completion-feedback-error" role="alert" hidden></p>
      <button type="button" id="completionFeedbackRecovery" class="btn" hidden>Local saving &amp; recovery</button>
    </div>`;
    $('completionFeedbackNote').value = note;
    goalSummary();
    window.MetronActivity?.renderCompletion(item);
  }

  function openNote() {
    const item = pending();
    if (!view || view.owner !== state || !same(view, item)) { openPending(); return; }
    view.noteOpen = true;
    $('completionFeedbackNotePanel').hidden = false;
    $('completionFeedbackOther').setAttribute('aria-expanded', 'true');
    $('completionFeedbackOther').textContent = 'Edit your note';
    $('completionFeedbackNote').focus();
  }

  function openPending() {
    if (ThesisCloud.locked) { close(); return false; }
    const item = pending(), info = focusReturnInfo();
    // A recovered return may belong to another block. Never combine those
    // answers, or let a stale return overwrite this check-in's drafts.
    if (info?.needsPrompt && !matchesReturn(item, info)) {
      captureNote();
      captureGoals();
      if (dialog.open) dialog.close();
      return false;
    }
    if (!item) { close(); return false; }
    if (!view || view.owner !== state || !same(view, item)) render(item);
    else {
      // Confirmed work after the bell extends this same completion.
      // Refresh the allocation without resetting user choices.
      const info = goalFeedbackInfo(item);
      if (view.goalTotalMs !== info.totalMs) {
        captureNote(); captureGoals();
        view.block = item.block;
        view.goalTotalMs = info.totalMs;
        dialog.querySelectorAll('[data-completion-goal]').forEach(input => { input.disabled = !(info.totalMs > 0); });
        $('completionFeedbackHint').textContent = view.goals.length && info.totalMs > 0
          ? 'Check your goals, then rate the block to save.' : 'Choose one answer to continue.';
        $('completionFeedbackGoalHint').hidden = !(view.goals.length && info.totalMs > 0);
        goalSummary();
      }
    }
    // Recovery stays reachable if saving failed or another tab has a conflict.
    if (!dialog.open && !$('cloudDialog')?.open) {
      dialog.showModal();
      // Start before the optional checklist. A focused rating could submit on
      // Enter before keyboard users have reached their goals, or scroll past it.
      $('completionFeedbackTitle')?.focus({ preventScroll: true });
      // Keep the intended goal in view even when it is far down the checklist.
      const list = $('completionFeedbackGoalList');
      const chosen = list.querySelector('[data-completion-goal]:checked')?.closest('label');
      if (chosen && list.scrollHeight > list.clientHeight) {
        const offset = chosen.getBoundingClientRect().top - list.getBoundingClientRect().top;
        if (offset + chosen.offsetHeight > list.clientHeight) list.scrollTop += offset;
      }
      dialog.scrollTop = 0;
    }
    return true;
  }

  function returnSlot(info) {
    if (!matchesReturn(pending(), info) || !openPending() || !dialog.open) return null;
    return $('completionReturn');
  }

  function returnResolved(info) {
    if (!view || view.owner !== state || !same(view, pending()) || !matchesReturn(view, info)) return;
    // The accounting step may replace the day and increase the total duration.
    // Refresh it before building the session, keeping notes and goal choices.
    openPending();
    if (view.ratingDraft?.token === info.token) {
      const { rating } = view.ratingDraft;
      $('completionRatingStatus').hidden = true;
      answer(rating);
    } else $('completionFeedbackTitle').focus({ preventScroll: true });
  }

  function changed() {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; openPending(); });
  }

  function error(message) {
    const el = $('completionFeedbackError');
    if (el) { el.hidden = false; el.textContent = message; }
    if ($('completionFeedbackRecovery')) $('completionFeedbackRecovery').hidden = false;
  }

  function contextFor(item, parent) {
    const timing = item.block.completionFeedback?.timing;
    if (!timing || timing.trackedMs <= 0 || timing.stoppedAt < timing.startedAt || dateKey(new Date(timing.startedAt)) !== item.date) return null;
    const startDate = new Date(timing.startedAt);
    const start = startDate.getHours() * 60 + startDate.getMinutes();
    const duration = Math.max(1, Math.round(timing.trackedMs / 60000));
    if (duration > 720 || start + duration > 1440) return null;
    const rhythm = parent?.rhythm || { id: 'continuous' };
    return {
      category: 'work', kind: 'work', start, duration,
      focusLength: Math.min(item.block.minutes, duration),
      breakLength: P.rhythmTimes(rhythm)[1],
      rhythm: rhythm.id === 'custom' ? `${rhythm.work}/${rhythm.rest}` : rhythm.id,
      basis: 'timer', previous: null, previousKnown: false,
      experimentId: parent?.experimentId || '', targetId: item.block.id
    };
  }

  function answer(rating) {
    if (saving || ![-1, 0, 1].includes(rating)) return;
    const item = pending();
    if (!view || view.owner !== state || !same(view, item)) { openPending(); return; }
    const info = focusReturnInfo();
    if (info?.needsPrompt) {
      if (!matchesReturn(view, info)) { openPending(); return; }
      view.ratingDraft = { token: info.token, rating };
      for (const button of dialog.querySelectorAll('[data-completion-rating]')) {
        const selected = Number(button.dataset.completionRating) === rating;
        button.setAttribute('aria-pressed', String(selected));
        if (selected) $('completionRatingStatus').textContent =
          `${button.textContent.trim()} selected. Choose how to count the extra time to save.`;
      }
      $('completionRatingStatus').hidden = false;
      $('focusReturnTitle').focus();
      return;
    }
    if (ThesisCloud.locked || ThesisCloud.pending || saveBlocked) {
      error('Your answer could not be saved yet. Review local saving, then choose your answer again.');
      return;
    }
    saving = true;
    const owner = state, day = state.days[item.date], oldMarker = item.block.completionFeedback, oldAssistant = state.assistant;
    const oldSessions = day.goalSessions;
    let applied = false;
    const rollback = () => {
      if (owner !== state || !applied) return;
      item.block.completionFeedback = oldMarker;
      state.assistant = oldAssistant;
      if (oldSessions === undefined) delete day.goalSessions;
      else day.goalSessions = oldSessions;
      // The recovery buffer must contain the same pending answer and ledger.
      try { ThesisCloud.queue(state); } catch (_) {}
    };
    captureNote();
    captureGoals();
    const note = feedbackNote(view.noteDraft);
    try {
      const session = buildGoalSession(item, view.goalDraft);
      const stepId = $('completionStepGoal').value, stepText = $('completionStep').value.trim().slice(0,240);
      if ((stepText || $('completionClearStep').checked) && session.goals.some(g => g.id === stepId)) session.step = {id:stepId, text:stepText};
      const sessions = oldSessions || [], sessionIndex = sessions.findIndex(record => record.token === session.token);
      const nextSessions = sessionIndex < 0 ? [...sessions, session] : sessions.map((record, index) => index === sessionIndex ? session : record);
      let nextAssistant = oldAssistant;
      // An old completion can be acknowledged without extending learning retention.
      if (oldAssistant?.consent?.enabled && item.date <= dateKey() && P.age(item.date, dateKey()) <= P.CFG.retentionDays) {
        const parent = state.planner?.days[item.date]?.find(a => a.id === item.block.activityId);
        const old = oldAssistant.feedback.find(r => r.date === item.date && r.scope === 'interval' && r.targetId === item.block.id);
        nextAssistant = P.upsert(oldAssistant, {
          id: old?.id || uid(), date: item.date, scope: 'interval', targetId: item.block.id,
          parentId: parent?.id || item.block.id, title: item.block.title, rating,
          tags: [], note, context: contextFor(item, parent), updatedAt: Date.now()
        });
      }
      item.block.completionFeedback = { ...oldMarker, rating, note, answeredAt: Date.now() };
      state.assistant = nextAssistant;
      day.goalSessions = nextSessions;
      applied = true;
      save();
      if (owner !== state || !storageOK || ThesisCloud.pending || ThesisCloud.locked) {
        rollback();
        error('Your answer was not saved. Review local saving, then choose your answer again.');
        return;
      }
      close();
      window.MetronAI?.changed();
      window.MetronGoals?.changed();
      window.MetronFocusReturn?.changed();
      toast('Feedback saved. Choose your next block when you are ready.');
      openPending();
    } catch (e) {
      rollback();
      error(e.message || 'Your answer could not be saved. Please try again.');
    } finally { saving = false; }
  }

  dialog.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.completionRating !== undefined) answer(Number(button.dataset.completionRating));
    else if (button.id === 'completionFeedbackOther') openNote();
    else if (button.id === 'completionFeedbackRecovery') $('cloudOpen')?.click();
  });
  dialog.addEventListener('input', event => { if (event.target.id === 'completionFeedbackNote') captureNote();
    if (event.target.id === 'completionStep' && event.target.value) $('completionClearStep').checked=false; });
  dialog.addEventListener('change', event => {
    if (event.target.id === 'completionClearStep' && event.target.checked) $('completionStep').value='';
    if (event.target.id === 'completionStepGoal') goalSummary();
    if (event.target.matches('[data-completion-goal]')) { captureGoals(); goalSummary(); }
  });
  dialog.addEventListener('cancel', event => event.preventDefault());
  dialog.addEventListener('close', changed);
  // A completion found while the page was hidden must surface on return.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) openPending(); });
  window.addEventListener('focus', changed);
  $('cloudDialog')?.addEventListener('close', changed);
  window.MetronCompletionFeedback = { openPending, changed, hasDraft, returnSlot, returnResolved, lock: close };
  openPending();
})();
