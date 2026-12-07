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

  function existingNote(item) {
    const old = state.assistant?.feedback?.find(r => r.date === item.date && r.scope === 'interval' && r.targetId === item.block.id);
    return feedbackNote(item.block.completionFeedback?.note) || feedbackNote(old?.note);
  }

  function captureNote() {
    if (view?.noteOpen && $('completionFeedbackNote')) view.noteDraft = $('completionFeedbackNote').value;
  }

  function hasDraft() {
    if (!view || view.owner !== state) return false;
    captureNote();
    return view.noteOpen && view.noteDraft !== view.noteBaseline;
  }

  function close() {
    view = null;
    if (dialog.open) dialog.close();
  }

  function render(item) {
    const learning = state.assistant?.consent?.enabled === true;
    const note = existingNote(item);
    view = { owner: state, ...item, noteOpen: false, noteBaseline: note, noteDraft: note };
    dialog.innerHTML = `<div class="completion-feedback-shell">
      <span class="completion-feedback-eyebrow">${icon('check-badge')} BLOCK COMPLETE</span>
      <h2 id="completionFeedbackTitle">How did it feel?</h2>
      <p class="completion-feedback-block">${escapeHtml(item.block.title)}</p>
      <p class="completion-feedback-date">${escapeHtml(prettyDate(item.date, { weekday: 'short', day: 'numeric', month: 'short' }))}</p>
      <p id="completionFeedbackHint">Choose one answer to continue.</p>
      <div id="completionFeedbackNotePanel" class="completion-feedback-note-panel" hidden>
        <label for="completionFeedbackNote">Other — optional</label>
        <textarea id="completionFeedbackNote" maxlength="${FEEDBACK_NOTE_LIMIT}" rows="3" aria-describedby="completionFeedbackNoteHint" placeholder="Anything else you would like to remember."></textarea>
        <p id="completionFeedbackNoteHint">Saved on this device; not analysed yet. Choose an answer below to save your note.</p>
      </div>
      <div class="completion-feedback-choices" aria-label="How this work block felt">
        ${[[1, 'Great'], [0, 'OK'], [-1, 'Not good']].map(([value, label]) => `<button type="button" data-completion-rating="${value}" class="completion-feedback-choice"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/>${faces[value]}</svg><span>${label}</span></button>`).join('')}
      </div>
      <button type="button" id="completionFeedbackOther" class="completion-feedback-other" aria-expanded="false" aria-controls="completionFeedbackNotePanel">Other / add a note…</button>
      <p class="completion-feedback-privacy">${learning ? 'Saved on this device. You can add details in Feedback history.' : 'Saved on this device. Optional learning stays off.'}</p>
      <p id="completionFeedbackError" class="completion-feedback-error" role="alert" hidden></p>
      <button type="button" id="completionFeedbackRecovery" class="btn" hidden>Local saving &amp; recovery</button>
    </div>`;
    $('completionFeedbackNote').value = note;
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
    // A missed-break choice comes before this rating. Keep an existing note
    // draft and its owner so suspending the dialog never discards typed text.
    if (focusReturnInfo()?.needsPrompt) {
      captureNote();
      if (dialog.open) dialog.close();
      return false;
    }
    const item = pending();
    if (!item) { close(); return false; }
    if (!view || view.owner !== state || !same(view, item)) render(item);
    // Recovery stays reachable if saving failed or another tab has a conflict.
    if (!dialog.open && !$('cloudDialog')?.open) {
      dialog.showModal();
      dialog.querySelector('[data-completion-rating]')?.focus();
    }
    return true;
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
    if (ThesisCloud.locked || ThesisCloud.pending || saveBlocked) {
      error('Your answer could not be saved yet. Review local saving, then choose your answer again.');
      return;
    }
    saving = true;
    const owner = state, oldMarker = item.block.completionFeedback, oldAssistant = state.assistant;
    captureNote();
    const note = feedbackNote(view.noteDraft);
    try {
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
      save();
      if (owner !== state || !storageOK || ThesisCloud.pending || ThesisCloud.locked) {
        if (owner === state) {
          item.block.completionFeedback = oldMarker;
          state.assistant = oldAssistant;
          // Keep the adapter's recovery/export buffer consistent with the pending
          // workspace too; it may have cloned an answer before a failed write.
          ThesisCloud.queue(state);
        }
        error('Your answer was not saved. Review local saving, then choose your answer again.');
        return;
      }
      close();
      window.MetronAI?.changed();
      window.MetronFocusReturn?.changed();
      toast('Feedback saved. Choose your next block when you are ready.');
      openPending();
    } catch (e) {
      if (owner === state) { item.block.completionFeedback = oldMarker; state.assistant = oldAssistant; }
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
  dialog.addEventListener('input', event => { if (event.target.id === 'completionFeedbackNote') captureNote(); });
  dialog.addEventListener('cancel', event => event.preventDefault());
  dialog.addEventListener('close', changed);
  // A completion found while the page was hidden must surface on return.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) openPending(); });
  window.addEventListener('focus', changed);
  $('cloudDialog')?.addEventListener('close', changed);
  window.MetronCompletionFeedback = { openPending, changed, hasDraft, lock: close };
  openPending();
})();
