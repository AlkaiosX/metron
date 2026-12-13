/* The first deliberate interaction after a focus deadline closes the possible
   absence interval. Passive visibility/focus events never claim a return. */
(() => {
  'use strict';
  if (window.MetronFocusReturn || typeof focusReturnInfo !== 'function') return;
  const dialog = document.createElement('dialog');
  dialog.id = 'focusReturnDialog';
  dialog.className = 'break-flow-dialog focus-return-dialog';
  dialog.setAttribute('aria-labelledby', 'focusReturnTitle');
  dialog.setAttribute('aria-describedby', 'focusReturnHint');
  dialog.setAttribute('closedby', 'none');
  dialog.innerHTML = `<div class="break-flow-shell">
    <span class="break-flow-eyebrow">${icon('clock')} BACK TO YOUR DAY</span>
    <h2 id="focusReturnTitle" tabindex="-1"></h2>
    <p id="focusReturnHint" class="break-flow-hint"></p>
    <div class="focus-return-timing" aria-label="Elapsed and planned break time">
      <div><span>Since the focus bell</span><strong id="focusReturnElapsed"></strong></div>
      <div id="focusReturnPlannedRow"><span>Planned break</span><strong id="focusReturnPlanned"></strong></div>
    </div>
    <div class="break-ready-choices focus-return-choices">
      <button type="button" id="focusReturnCredit" class="break-flow-choice break-ready-yes"><strong></strong><span></span></button>
      <button type="button" id="focusReturnFull" class="break-flow-choice"><strong></strong><span></span></button>
      <button type="button" id="focusReturnWork" class="break-flow-choice focus-return-work"><strong></strong><span></span></button>
    </div>
    <button type="button" id="focusReturnIgnore" class="focus-return-ignore">Don’t count this time</button>
    <p id="focusReturnNote" class="break-flow-note"></p>
    <p id="focusReturnError" class="break-flow-error" role="alert" hidden></p>
    <button type="button" id="focusReturnRecovery" class="break-recovery" hidden>Review local saving</button>
  </div>`;
  document.body.append(dialog);
  const panel = dialog.firstElementChild;
  const feedback = window.MetronCompletionFeedback;
  const byId = id => document.getElementById(id);
  let view = null, frame = 0, busy = false, resumeAttempt = null, swallowedKey = null;
  const storageTrouble = () => !!(ThesisCloud.locked || ThesisCloud.pending || saveBlocked || !storageOK);

  function elapsedLabel(ms) {
    const seconds = Math.floor(Math.max(0, ms) / 1000), minutes = Math.floor(seconds / 60);
    return minutes ? `${minutes} min${seconds % 60 ? ` ${seconds % 60} sec` : ''}` : `${seconds} sec`;
  }
  function label(id, title, hint) {
    byId(id).querySelector('strong').textContent = title;
    byId(id).querySelector('span').textContent = hint;
  }
  // Keep one set of controls and listeners. An already-answered or unrelated
  // completion still needs the standalone recovery dialog.
  function mount(slot) {
    const host = slot || dialog;
    if (panel.parentElement === host) return;
    if (panel.parentElement !== dialog) panel.parentElement.hidden = true;
    if (slot) slot.hidden = false;
    host.append(panel);
  }
  function hide() { if (dialog.open) dialog.close(); mount(null); }
  function setError(message = '') {
    byId('focusReturnError').textContent = message;
    byId('focusReturnError').hidden = !message;
    byId('focusReturnRecovery').hidden = !storageTrouble();
  }
  function paint(info, resuming = false, slot = null) {
    if (slot && dialog.open) dialog.close();
    mount(slot);
    const sameView = view?.owner === state && view.token === info.token && view.phase === info.phase;
    if (!sameView) { view = {owner: state, token: info.token, phase: info.phase}; setError(); }
    const hasRest = !!info.breakId && info.plannedMs > 0;
    const sameDay = info.date === dateKey();
    byId('focusReturnTitle').textContent = resuming ? 'Your break time is saved' : `${elapsedLabel(info.elapsedMs)} since the focus bell`;
    byId('focusReturnHint').textContent = resuming ? 'Your next timer is ready. Continue when local saving is available.'
      : !hasRest ? 'Were you taking a break or still working? Choose how to count this time.'
      : `Your planned break was ${elapsedLabel(info.plannedMs)}. Count this time as rest, or as work if you kept working.`;
    byId('focusReturnElapsed').textContent = elapsedLabel(info.elapsedMs);
    byId('focusReturnPlanned').textContent = elapsedLabel(info.plannedMs);
    byId('focusReturnPlannedRow').hidden = !hasRest;
    label('focusReturnCredit', resuming ? 'Continue' : info.canResume
      ? hasRest && !info.exhausted ? 'Continue the break' : hasRest ? 'Next block' : 'Record break & continue'
      : hasRest ? 'Count as break' : 'Record as break',
    resuming ? 'Start the approved timer' : hasRest && !info.exhausted
      ? `${elapsedLabel(info.remainingMs)} remaining${sameDay ? '' : ' in that plan'}`
      : hasRest ? `${elapsedLabel(info.elapsedMs)} break in total` : `${elapsedLabel(info.elapsedMs)} added to your program`);
    label('focusReturnFull', 'Take the full break', `${elapsedLabel(info.elapsedMs)} elapsed + ${elapsedLabel(info.plannedMs)} now`);
    label('focusReturnWork', 'Count as work', `${elapsedLabel(info.elapsedMs)} added to focus${hasRest ? ' · your full break stays available' : ''}`);
    byId('focusReturnFull').hidden = resuming || !hasRest || !sameDay;
    byId('focusReturnWork').hidden = resuming;
    byId('focusReturnIgnore').hidden = resuming;
    byId('focusReturnCredit').disabled = !resuming && info.stale;
    byId('focusReturnFull').disabled = info.stale;
    byId('focusReturnWork').disabled = info.stale;
    byId('focusReturnNote').textContent = resuming ? 'The elapsed time has already been recorded once.'
      : !sameDay ? 'This belongs to an earlier day. Your current day’s timer will stay stopped.'
      : slot ? 'Count this time once. Only a break choice can start the next timer after feedback.'
      : 'Time spent answering is not counted. Choosing work keeps the next timer stopped.';
    if (info.stale && !resuming) setError('Your plan changed. Choose “Don’t count this time” and review the current plan.');
    if (!slot && !dialog.open) { dialog.showModal(); (info.stale && !resuming ? byId('focusReturnIgnore') : byId('focusReturnCredit')).focus(); }
  }

  function openPending() {
    if (ThesisCloud.locked || byId('cloudDialog')?.open) { hide(); return false; }
    const info = focusReturnInfo();
    // Let the user see the late-time options before interacting. This is
    // display only; the first click or key still freezes the actual interval.
    const preview = info?.phase === 'awaiting' && !info.returnedAt && info.elapsedMs > 60000;
    if (info?.needsPrompt || preview) {
      const slot = feedback?.returnSlot(info);
      if (slot) { paint(info, false, slot); return true; }
    }
    if (info?.needsPrompt) {
      feedback?.openPending();
      paint(info);
      return true;
    }
    if (info?.phase === 'resume' && !pendingBlockFeedback()) {
      if (busy) return true;
      if (!resumeAttempt || resumeAttempt.owner !== state || resumeAttempt.token !== info.token) {
        resumeAttempt = {owner: state, token: info.token};
        busy = true;
        let result;
        try { result = resumeFocusReturn(); }
        catch (error) { result = {ok: false, message: error.message}; }
        finally { busy = false; }
        if (!result.ok) { paint(info, true); setError(result.message || 'The timer could not start. Please try again.'); return true; }
        if (result.message) toast(result.message);
      } else if (focusReturnInfo()?.phase === 'resume') { paint(info, true); return true; }
    }
    hide(); view = null;
    if (!focusReturnInfo() || focusReturnInfo()?.phase !== 'resume') resumeAttempt = null;
    window.MetronCompletionFeedback?.changed();
    return false;
  }
  function changed() {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; openPending(); });
  }
  function answer(choice) {
    if (busy) return;
    const info = focusReturnInfo();
    if (!view || view.owner !== state || !info || view.token !== info.token || view.phase !== info.phase) { openPending(); return; }
    busy = true; setError();
    let result;
    try { result = info.phase === 'resume' ? resumeFocusReturn() : resolveFocusReturn(choice, info.token); }
    catch (error) { result = {ok: false, message: error.message}; }
    finally { busy = false; }
    if (!result.ok) { setError(result.message || 'This change could not be saved. Please try again.'); return; }
    hide(); view = null; resumeAttempt = null;
    if (result.message) toast(result.message);
    if (info.needsPrompt) feedback?.returnResolved(info);
    openPending();
  }

  function stop(event) { event.preventDefault(); event.stopImmediatePropagation(); }
  function onInteraction(event) {
    if (event.type === 'keydown' && swallowedKey === (event.code || event.key)) { stop(event); return; }
    // Recovery remains available even if persisting the first return failed.
    if (event.target?.closest?.('#cloudDialog,#cloudOpen,#focusReturnRecovery,#completionFeedbackRecovery,#breakBannerRecovery,#readinessRecovery,#breakReasonRecovery')) return;
    if (event.type === 'keydown' && (event.repeat || ['Shift', 'Control', 'Alt', 'Meta'].includes(event.key))) return;
    if (ThesisCloud.locked) return;
    if (state.timer && state.timer.deadline <= Date.now()) tick();
    const pending = focusReturnInfo();
    if (!pending || pending.phase === 'resume') return;
    const inFeedback = () => byId('completionFeedbackDialog')?.open &&
      byId('completionFeedbackDialog').contains(event.target) && panel.parentElement === byId('completionReturn');
    if (pending.needsPrompt && ((dialog.open && dialog.contains(event.target)) || inFeedback())) return;
    const result = captureFocusReturn();
    if (result.needsPrompt) {
      openPending();
      if (!result.ok) setError(result.message);
      // The gesture belongs to the existing check-in. Let checkbox activation,
      // keyboard navigation and a first rating reach their original controls.
      if (inFeedback()) return;
      stop(event);
      if (event.type === 'keydown') swallowedKey = event.code || event.key;
    } else if (!result.ok) {
      stop(event);
      toast(result.message || 'Review local saving before continuing.');
      window.MetronCompletionFeedback?.openPending();
    }
  }
  // Observe a complete click rather than pointerdown, so the opening gesture
  // cannot release onto (and accidentally select) a new modal button.
  document.addEventListener('click', onInteraction, true);
  document.addEventListener('keydown', onInteraction, true);
  document.addEventListener('keyup', event => {
    if (!swallowedKey || swallowedKey !== (event.code || event.key)) return;
    swallowedKey = null; stop(event);
  }, true);
  byId('focusReturnCredit').onclick = () => answer('credit');
  byId('focusReturnFull').onclick = () => answer('full');
  byId('focusReturnWork').onclick = () => answer('work');
  byId('focusReturnIgnore').onclick = () => answer('ignore');
  byId('focusReturnRecovery').onclick = () => { hide(); byId('cloudOpen')?.click(); };
  dialog.addEventListener('cancel', event => event.preventDefault());
  dialog.addEventListener('close', changed);
  byId('completionFeedbackDialog')?.addEventListener('close', changed);
  byId('cloudDialog')?.addEventListener('close', changed);
  window.addEventListener('focus', changed);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) changed(); });
  window.MetronFocusReturn = {changed, openPending, hasDraft: () => false,
    lock() { view = null; resumeAttempt = null; swallowedKey = null; hide(); }};
  openPending();
})();
