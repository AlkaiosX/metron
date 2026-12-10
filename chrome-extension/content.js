(() => {
  'use strict';
  const Core = globalThis.MetronActivityCore;
  if (!Core || window !== window.top || !Core.allowedURL(location.href)) return;

  function txt(id) { return document.getElementById(id)?.textContent?.trim() || ''; }
  function visible(element) { return !!element && !element.hidden && getComputedStyle(element).display !== 'none'; }
  function summary() {
    const plan = [...document.querySelectorAll('#minimalPlan [role="listitem"],#minimalPlan > *')]
      .filter(visible).map(element => element.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 8);
    return {
      ok: true, title: txt('minimalBlockName') || txt('timerTitle') || 'Metron',
      minutes: txt('minimalBlockMinutes'), digits: txt('minimalDigits') || txt('timerDigits') || '--:--',
      state: txt('minimalState') || txt('timerState') || '',
      showup: txt('minimalShowup') || txt('showingUpAmount') || '0m',
      focus: txt('minimalFocusHours') || '0', percent: txt('minimalPercent') || txt('timePercent') || '0%',
      next: plan[1] || plan[0] || ''
    };
  }

  function publish(value) {
    const packet = Core.extensionPacket(value);
    if (packet) window.postMessage(packet, Core.ORIGIN);
  }

  // Only these four bounded page messages cross the isolated-world boundary.
  // None can enable recording or change the popup's settings.
  let contextAt = 0, requestAt = 0, contextKey = '';
  window.addEventListener('message', event => {
    if (event.source !== window || event.origin !== Core.ORIGIN || !Core.allowedURL(location.href)) return;
    const packet = Core.pageMessage(event.data);
    if (!packet) return;
    const now = Date.now();
    if (packet.type === 'context') {
      const key = JSON.stringify(packet);
      if (key === contextKey && now - contextAt < 200) return;
      contextKey = key;
      contextAt = now;
    } else if (packet.type === 'request') {
      if (now - requestAt < 1000) return;
      requestAt = now;
    }
    chrome.runtime.sendMessage({ source: 'metron-activity-content', v: 1, payload: packet }).then(result => {
      if (result?.status) publish(result.status);
    }).catch(() => {
      publish({ source: Core.EXTENSION_SOURCE, v: 1, type: 'status', enabled: false, mode: 'mac', state: 'unavailable',
        message: 'Extension connection unavailable. Reload the Metron tab after updating the extension.', pending: 0, epoch: packet.epoch, owner: false });
    });
  });

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id) return;
    if (message?.source === 'metron-activity-background' && message.v === 1) {
      const packet = Core.extensionPacket(message.payload);
      if (packet) { publish(packet); respond({ ok: true }); }
      return;
    }
    if (!message || message.source !== 'metron-mini') return;
    if (message.type === 'state') { respond(summary()); return; }
    const map = { toggle: 'minimalToggle', finish: 'minimalFinish', reset: 'minimalReset' };
    const element = document.getElementById(map[message.type]);
    if (element) { element.click(); setTimeout(() => respond(summary()), 60); return true; }
    respond({ ok: false, error: 'Metron control is not available on this page.' });
  });

  // Ask the already loaded page for context; this does not authorize capture.
  publish({ source: Core.EXTENSION_SOURCE, v: 1, type: 'request-context' });
})();
