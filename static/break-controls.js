/* Breaks and readiness are views over the workspace's persisted break flow.
   These controls never count time, confirm a habit, or choose a resume target. */
(() => {
  'use strict';
  if (window.MetronBreakControls || typeof breakFlow !== 'function') return;
  const byId = id => document.getElementById(id);
  let frame = 0, busy = false, readyView = null, reasonView = null, forcedReady = null, bannerError = '';
  const coffee = '<path d="M4 8h13v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Zm13 1h2a3 3 0 0 1 0 6h-2M7 2v3m4-3v3m4-3v3"/>';
  const glyph = (paths, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const reasonIcons = [
    coffee,
    '<path d="M6 3h4l1 5-3 2a15 15 0 0 0 6 6l2-3 5 1v4c0 2-2 3-4 3A19 19 0 0 1 3 7c0-2 1-4 3-4Z"/>',
    '<path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5m0 3h.01"/>',
    '<path d="M20 14A8 8 0 0 1 10 4a8.5 8.5 0 1 0 10 10Z"/>',
    '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 4h.01"/>'
  ];

  function makeButton(id) {
    const button = document.createElement('button');
    button.id = id; button.type = 'button'; button.className = 'break-control-button';
    button.innerHTML = glyph(coffee) + '<span>BREAK</span>';
    button.setAttribute('aria-label', 'Take a break. Pause your timer without a countdown.');
    button.title = 'Pause your timer for as long as you need';
    button.addEventListener('click', beginOrContinue);
    return button;
  }
  const minimal = byId('minimalToggle');
  minimal.parentElement.classList.add('break-enabled-controls');
  minimal.after(makeButton('manualBreakButton'));
  const timer = byId('timerToggle'), timerRow = document.createElement('div');
  timerRow.className = 'break-timer-row'; timer.before(timerRow);
  timerRow.append(timer, makeButton('timerBreakButton'));
  const entry = byId('entryToggle'), entryRow = document.createElement('div');
  entryRow.className = 'break-entry-row'; entry.before(entryRow);
  entryRow.append(entry, makeButton('entryBreakButton'));

  const banner = document.createElement('section');
  banner.id = 'breakStatusBanner'; banner.className = 'break-status-banner'; banner.hidden = true;
  banner.setAttribute('aria-label', 'Break and readiness');
  banner.innerHTML = `<span class="break-banner-icon">${glyph(coffee)}</span>
    <div class="break-banner-copy"><strong id="breakBannerTitle">On a break</strong><span id="breakBannerHint"></span><span id="breakBannerError" role="alert" hidden></span></div>
    <div class="break-banner-actions"><button type="button" id="breakContinueButton" class="break-banner-main">CONTINUE</button><button type="button" id="breakReadyButton" class="break-banner-main" hidden>I’m ready</button><button type="button" id="breakBannerRecovery" class="break-recovery" hidden>Review local saving</button><button type="button" id="breakBannerDismiss" class="icon-btn" aria-label="Dismiss message" hidden>×</button></div>`;
  document.querySelector('main').prepend(banner);

  function createDialog(id, titleId, hintId, markup) {
    const dialog = document.createElement('dialog');
    dialog.id = id; dialog.className = 'break-flow-dialog';
    dialog.setAttribute('aria-labelledby', titleId); dialog.setAttribute('aria-describedby', hintId);
    // Allow the browser to send Escape as a cancel request; our handlers persist
    // Not yet / Back to break before closing, and never resume on dismissal.
    dialog.setAttribute('closedby', 'closerequest'); dialog.innerHTML = markup;
    document.body.append(dialog);
    return dialog;
  }
  const readiness = createDialog('readinessDialog', 'readinessTitle', 'readinessHint', `<div class="break-flow-shell">
    <span class="break-flow-eyebrow">${glyph(coffee)}<span id="readinessEyebrow">BREAK TIMER FINISHED</span></span>
    <h2 id="readinessTitle">Ready to get back to work?</h2><p id="readinessHint" class="break-flow-hint"></p><p id="readinessTiming" class="break-flow-timing" hidden></p>
    <div class="break-ready-choices"><button type="button" id="readinessYes" class="break-flow-choice break-ready-yes">${glyph('<path d="m5 12 4 4L19 6"/>')}<strong>I’m ready</strong><span>Start focus</span></button><button type="button" id="readinessNotYet" class="break-flow-choice">${glyph(coffee)}<strong>Not yet</strong><span>Take more time</span></button></div>
    <p id="readinessFootnote" class="break-flow-note"></p><p id="readinessError" class="break-flow-error" role="alert" hidden></p><button type="button" id="readinessRecovery" class="break-recovery" hidden>Review local saving</button>
  </div>`);
  const reason = createDialog('breakReasonDialog', 'breakReasonTitle', 'breakReasonHint', `<div class="break-flow-shell">
    <span class="break-flow-eyebrow">${glyph(coffee)} YOUR BREAK</span><h2 id="breakReasonTitle">What was your break for?</h2><p id="breakReasonHint" class="break-flow-hint">Choose one to continue where you paused.</p><p id="breakReasonTiming" class="break-flow-timing" hidden></p>
    <div id="breakReasonChoices" class="break-reason-choices"></div>
    <div id="breakOtherPanel" class="break-other-panel" hidden>
      <button type="button" id="breakOtherBack" class="break-back break-other-back">← Back to reasons</button>
      <label for="breakOtherNote">Other — optional</label>
      <textarea id="breakOtherNote" maxlength="${FEEDBACK_NOTE_LIMIT}" rows="4" aria-describedby="breakOtherHint" placeholder="Anything else about your break."></textarea>
      <p id="breakOtherHint">Optional. Saved on this device; not analysed yet.</p>
      <button type="button" id="breakOtherContinue" class="break-banner-main break-other-submit">Save &amp; continue</button>
    </div>
    <p class="break-flow-note">Saved on this device. Not sure is a valid answer.</p>
    <p id="breakReasonError" class="break-flow-error" role="alert" hidden></p><button type="button" id="breakReasonRecovery" class="break-recovery" hidden>Review local saving</button>
    <div class="break-flow-footer"><button type="button" id="breakReasonCancel" class="break-back">Back to break</button><button type="button" id="breakReasonHistory" class="break-history">Feedback history</button></div>
  </div>`);
  Object.entries(BREAK_REASONS).forEach(([key, label], index) => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'break-flow-choice break-reason-choice'; button.dataset.breakReason = key;
    button.innerHTML = glyph(reasonIcons[index] || reasonIcons[4]);
    const name = document.createElement('strong'); name.textContent = label; button.append(name);
    if (key === 'other') { name.textContent = 'Other…'; button.setAttribute('aria-expanded', 'false'); button.setAttribute('aria-controls', 'breakOtherPanel'); }
    byId('breakReasonChoices').append(button);
  });

  const storageTrouble = () => !!(ThesisCloud.locked || ThesisCloud.pending || saveBlocked || !storageOK);
  function hide(dialog) { if (dialog.open) dialog.close(); }
  function clearErrors() {
    bannerError = '';
    for (const id of ['readinessError','breakReasonError']) { byId(id).textContent = ''; byId(id).hidden = true; }
    for (const id of ['readinessRecovery','breakReasonRecovery']) byId(id).hidden = true;
  }
  function showError(where, message) {
    const text = message || 'This change could not be saved. Please try again.';
    if (where === 'readiness' && readiness.open) {
      byId('readinessError').textContent = text; byId('readinessError').hidden = false;
      byId('readinessRecovery').hidden = !storageTrouble();
    } else if (where === 'reason' && reason.open) {
      byId('breakReasonError').textContent = text; byId('breakReasonError').hidden = false;
      byId('breakReasonRecovery').hidden = !storageTrouble();
    } else bannerError = text;
  }
  function perform(action, where = 'banner', afterSuccess = null) {
    if (busy) return false;
    busy = true; clearErrors();
    let result;
    try {
      result = action();
      if (!result?.ok) showError(where, result?.message);
      else {
        afterSuccess?.(result);
        if (result.message) toast(result.message);
      }
    } catch (error) { showError(where, error.message); }
    finally { busy = false; openPending(); }
    return result?.ok === true;
  }
  function matching(view, item) { return !!view && view.owner === state && !!item && view.token === item.token; }
  function captureOtherNote() {
    if (reasonView && byId('breakOtherNote')) reasonView.noteDraft = byId('breakOtherNote').value;
  }
  function hasDraft() {
    if (!reasonView || reasonView.owner !== state) return false;
    captureOtherNote();
    return reasonView.noteDraft !== reasonView.noteBaseline;
  }
  function showOtherEditor(show) {
    if (!matching(reasonView, breakFlow().active)) { openPending(); return; }
    captureOtherNote(); reasonView.otherOpen = show;
    byId('breakOtherPanel').hidden = !show; byId('breakReasonChoices').hidden = show;
    reason.querySelector('[data-break-reason="other"]').setAttribute('aria-expanded', String(show));
    if (show) byId('breakOtherNote').focus();
    else reason.querySelector('[data-break-reason="other"]').focus();
  }
  function elapsedLabel(ms) {
    const seconds = Math.floor(Math.max(0, ms) / 1000);
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  }
  function progressLabel(progress) {
    if (!progress) return '';
    return progress.kind === 'extension' || progress.extending
      ? `${elapsedLabel(progress.totalMs)} in program · ${duration(progress.baseMs)} planned + ${elapsedLabel(progress.extraMs)} extra`
      : `${elapsedLabel(progress.elapsedMs)} on a break · added to your program`;
  }
  function paintTiming(id, progress) {
    const node = byId(id); node.hidden = !progress;
    node.textContent = progressLabel(progress);
  }
  function renderBanner(flow) {
    const active = flow.active, ready = !active && flow.ready, visible = !!(active || ready || bannerError);
    const progress = breakProgress(flow);
    banner.hidden = !visible; document.body.classList.toggle('has-break-banner', visible);
    byId('breakBannerTitle').textContent = progress?.extending ? 'Break extended' : active ? 'On a break' : ready ? 'Ready when you are' : 'Your timer';
    byId('breakBannerHint').textContent = progress ? progressLabel(progress) : active ? 'No countdown. Continue whenever you’re ready.' : ready ? 'Take your time. Start focus when you’re ready.' : '';
    byId('breakContinueButton').hidden = !active;
    byId('breakReadyButton').hidden = !ready;
    byId('breakBannerError').hidden = !bannerError; byId('breakBannerError').textContent = bannerError;
    byId('breakBannerRecovery').hidden = !(visible && storageTrouble());
    byId('breakBannerDismiss').hidden = !!(active || ready) || !bannerError;
    for (const id of ['manualBreakButton','timerBreakButton','entryBreakButton']) {
      const button = byId(id); button.querySelector('span').textContent = active ? 'CONTINUE' : 'BREAK';
      button.classList.toggle('is-returning', !!active); button.disabled = busy;
      button.setAttribute('aria-label', active ? 'Continue from your break' : 'Take a break. Pause your timer without a countdown.');
      button.title = active ? 'Choose what your break was for, then continue' : 'Pause your timer for as long as you need';
    }
  }
  function showReadiness(item) {
    if (!matching(readyView, item)) {
      readyView = {owner:state, token:item.token};
      const entry = item.kind === 'entry';
      byId('readinessEyebrow').textContent = entry ? 'TINY TIMER FINISHED' : 'BREAK TIMER FINISHED';
      byId('readinessTitle').textContent = entry ? 'Ready to start working?' : 'Ready to get back to work?';
      byId('readinessHint').textContent = entry ? 'Your tiny timer has ended. Choose when to begin your next focus block.' : 'Your break timer has ended. Start focus when you’re ready.';
      byId('readinessFootnote').textContent = entry ? 'This choice does not mark your habit as done.' : item.kind === 'break' ? 'Not yet adds extra break time to your program.' : 'Not yet leaves your timer stopped.';
      byId('readinessError').hidden = true; byId('readinessRecovery').hidden = true;
    }
    paintTiming('readinessTiming', breakProgress());
    if (!readiness.open) { readiness.showModal(); byId('readinessYes').focus(); }
  }
  function showReason(item) {
    if (!matching(reasonView, item)) {
      reasonView = {owner:state, token:item.token, noteBaseline:'', noteDraft:'', otherOpen:false};
      byId('breakOtherNote').value = ''; byId('breakOtherPanel').hidden = true; byId('breakReasonChoices').hidden = false;
      reason.querySelector('[data-break-reason="other"]').setAttribute('aria-expanded', 'false');
      byId('breakReasonHint').textContent = item.resume ? 'Choose one to continue where you paused.' : 'Choose one to finish your break.';
      byId('breakReasonError').hidden = true; byId('breakReasonRecovery').hidden = true;
    }
    paintTiming('breakReasonTiming', breakProgress());
    if (!reason.open) { reason.showModal(); if (reasonView.otherOpen) byId('breakOtherNote').focus(); else reason.querySelector('[data-break-reason]')?.focus(); }
  }
  function openPending(force = false) {
    const flow = breakFlow(); renderBanner(flow);
    if (ThesisCloud.locked || byId('cloudDialog')?.open) { hide(readiness); hide(reason); return false; }
    if (pendingBlockFeedback()) {
      hide(readiness); hide(reason); window.MetronCompletionFeedback?.openPending(); return true;
    }
    if (flow.active) {
      hide(readiness); readyView = null; forcedReady = null;
      if (force && flow.active.phase !== 'reason') return perform(() => requestBreakReturn());
      if (flow.active.phase === 'reason') showReason(flow.active); else { hide(reason); reasonView = null; }
      return true;
    }
    hide(reason); reasonView = null;
    if (flow.ready && force) forcedReady = {owner:state, token:flow.ready.token};
    if (flow.ready && (!flow.ready.waiting || matching(forcedReady, flow.ready))) { showReadiness(flow.ready); return true; }
    hide(readiness); readyView = null; forcedReady = null;
    return !!flow.ready;
  }
  function beginOrContinue() {
    if (breakFlow().active) perform(() => requestBreakReturn());
    else perform(() => beginOpenBreak());
  }
  function answerReady(ready) {
    const item = breakFlow().ready;
    if (!matching(readyView, item)) { openPending(); return; }
    perform(() => resolveReadiness(ready, item.token), 'readiness', result => {
      forcedReady = null; hide(readiness);
      if (ready && result.started && item.kind === 'entry' && byId('entryDialog').open) closeEntry();
    });
  }
  function cancelReason() {
    if (!matching(reasonView, breakFlow().active)) { openPending(); return; }
    perform(() => cancelBreakReturn(), 'reason');
  }
  function recover() {
    hide(readiness); hide(reason);
    byId('cloudOpen')?.click();
  }
  function changed() {
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; openPending(); });
  }
  function lock() { readyView = null; reasonView = null; forcedReady = null; bannerError = ''; hide(readiness); hide(reason); }

  byId('breakContinueButton').onclick = () => perform(() => requestBreakReturn());
  byId('breakReadyButton').onclick = () => {
    const owner = state, item = breakFlow().ready;
    if (!item) { openPending(); return; }
    perform(() => owner === state ? resolveReadiness(true, item.token) : {ok:false,message:'Your workspace changed. Try again.'}, 'banner', result => {
      forcedReady = null;
      if (result.started && item.kind === 'entry' && byId('entryDialog').open) closeEntry();
    });
  };
  byId('readinessYes').onclick = () => answerReady(true);
  byId('readinessNotYet').onclick = () => answerReady(false);
  readiness.addEventListener('cancel', event => { event.preventDefault(); answerReady(false); });
  byId('breakReasonCancel').onclick = cancelReason;
  reason.addEventListener('cancel', event => { event.preventDefault(); cancelReason(); });
  byId('breakReasonChoices').addEventListener('click', event => {
    const button = event.target.closest('[data-break-reason]'), item = breakFlow().active;
    if (!button) return;
    if (!matching(reasonView, item)) { openPending(); return; }
    if (button.dataset.breakReason === 'other') { showOtherEditor(true); return; }
    perform(() => resumeOpenBreak(button.dataset.breakReason, reasonView.token, ''), 'reason');
  });
  byId('breakOtherBack').onclick = () => showOtherEditor(false);
  byId('breakOtherNote').addEventListener('input', captureOtherNote);
  byId('breakOtherContinue').onclick = () => {
    const item = breakFlow().active;
    if (!matching(reasonView, item)) { openPending(); return; }
    captureOtherNote();
    const token = reasonView.token, note = reasonView.noteDraft;
    perform(() => resumeOpenBreak('other', token, note), 'reason');
  };
  byId('breakReasonHistory').onclick = () => {
    if (byId('aiDialog')?.open) { toast('Close the planner before opening your feedback history.'); return; }
    window.MetronAI?.open('history');
  };
  for (const id of ['readinessRecovery','breakReasonRecovery','breakBannerRecovery']) byId(id).onclick = recover;
  byId('breakBannerDismiss').onclick = () => { bannerError = ''; openPending(); };
  for (const dialog of [readiness, reason]) dialog.addEventListener('close', changed);
  byId('completionFeedbackDialog')?.addEventListener('close', changed);
  byId('cloudDialog')?.addEventListener('close', changed);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) changed(); });
  window.addEventListener('focus', changed);
  window.MetronBreakControls = {changed, openPending, hasDraft, lock};
  openPending();
})();
