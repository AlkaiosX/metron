/* Foreground activity describes focus time. Sensors live in the optional
   extension/native companion; this page never enables capture on its own. */
(() => {
  'use strict';
  if (window.MetronActivity || !document.getElementById('weeklyView')) return;
  const PAGE = 'metron-activity-page', EXTENSION = 'metron-activity-extension';
  const HOST = 'https://alkaiosx.github.io', BASE = HOST + '/metron/';
  const supported = location.origin === HOST && location.pathname.startsWith('/metron/') && !window.MetronPortable;
  const $a = id => document.getElementById(id), E = escapeHtml;
  let reportDate = dateKey(), selectedRun = '', frame = 0, contextSignature = '', lastStatus = 0;
  let status = { connected: false, enabled: false, mode: 'mac', state: 'off', message: '', pending: 0, owner: true };
  const panel = document.createElement('section');
  panel.id = 'activityPanel'; panel.className = 'card activity-panel';
  panel.setAttribute('aria-labelledby', 'activityTitle');
  panel.innerHTML = `<div class="activity-heading"><div><span class="eyebrow">DURING YOUR FOCUS BLOCKS</span><h2 id="activityTitle">Where your time went</h2><p>Foreground apps and websites, recorded on this device.</p></div><span id="activityStatus" class="activity-status" role="status">Tracking off</span></div>
    <div class="activity-toolbar"><label for="activityDate">Day <input id="activityDate" type="date" min="1900-01-01" max="2200-12-31"></label><button type="button" class="text-btn" id="activityToday">Today</button><label class="activity-block-filter" for="activityRun">Report <select id="activityRun"><option value="">All focus blocks</option></select></label></div>
    <p id="activityConnection" class="activity-connection"></p>
    <div id="activityDayReport"></div>
    <p class="activity-note">An active app is a clue about computer use. Reading and thinking can happen without mouse or keyboard input. This report does not change your focus minutes or mark goals complete. History stays for up to 30 days or 10,000 observations; export it to keep a copy.</p>
    <div class="activity-actions"><button type="button" class="text-btn" id="activitySetupOpen">Set up activity tracking</button><button type="button" class="text-btn" id="activityRefresh">Refresh connection</button><button type="button" class="text-btn" id="activityExport">Export activity</button><button type="button" class="text-btn" id="activityClear">Delete activity history</button></div>
    <p id="activityError" class="activity-error" role="alert" hidden></p>`;
  const intro = $a('weeklyView').querySelector('.page-intro');
  if (intro) intro.after(panel); else $a('weeklyView').prepend(panel);

  const setup = document.createElement('dialog');
  setup.id = 'activitySetupDialog'; setup.className = 'activity-setup';
  setup.setAttribute('aria-labelledby', 'activitySetupTitle');
  setup.innerHTML = `<div class="modal-head"><h2 id="activitySetupTitle">Connect your Mac</h2><button type="button" class="icon-btn" id="activitySetupClose" aria-label="Close activity setup">${icon('x')}</button></div><div class="modal-body">
    <p>Activity tracking is optional and starts only when you enable it in Metron Mini and run a focus block.</p>
    <ol class="activity-setup-steps"><li><a href="${BASE}downloads/metron-activity-mac.zip" download>Download the Mac setup package</a> and unzip it.</li><li>Open <strong>chrome://extensions</strong>, enable <strong>Developer mode</strong>, choose <strong>Load unpacked</strong>, and select the package’s <strong>chrome-extension</strong> folder.</li><li>Copy the extension’s ID. Open <strong>macos-companion/install.command</strong> and follow its instructions to install the local helper.</li><li>Reload Metron. Open <strong>Metron Mini</strong>, select <strong>Mac + Chrome</strong>, and enable activity tracking. Then start a focus block.</li></ol>
    <p>The helper is built on your Mac using Apple’s command-line developer tools. The installer explains how to add them if they are missing. You can also explicitly choose <strong>Chrome only</strong>; time outside Chrome is then shown as unavailable.</p>
    <p>Use Metron Mini to pause collection, change exclusions, or turn tracking off. Application names and website domains stay on this device. Page text, full URLs, window titles, screenshots and typed keys are not recorded.</p>
    <p>The portable HTML can display saved reports. Live capture connects to the hosted Metron page in Chrome.</p>
    <p><a href="https://github.com/AlkaiosX/metron/blob/main/docs/ACTIVITY-TRACKING.md" target="_blank" rel="noopener noreferrer">Full setup and troubleshooting guide</a></p>
  </div>`;
  document.body.append(setup);

  function time(ms) {
    if (!(ms > 0)) return '0m';
    if (ms < 1000) return '<1s';
    const seconds = Math.round(ms / 1000), hours = Math.floor(seconds / 3600);
    return [hours ? hours + 'h' : '', Math.floor(seconds % 3600 / 60) ? Math.floor(seconds % 3600 / 60) + 'm' : '', seconds % 60 ? seconds % 60 + 's' : ''].filter(Boolean).join(' ');
  }
  function error(message = '') { $a('activityError').textContent = message; $a('activityError').hidden = !message; }
  function context() {
    return typeof activityContext === 'function' ? activityContext() : { v: 1, epoch: '', active: null };
  }
  function post(type, data = {}) {
    if (!supported) return;
    window.postMessage({ epoch: context().epoch, ...data, source: PAGE, v: 1, type }, location.origin);
  }
  function sendContext(force = false) {
    let value;
    try { value = context(); } catch (_) { return; }
    if (!value?.epoch) return;
    const key = JSON.stringify(value);
    if (force || key !== contextSignature) { contextSignature = key; post('context', value); }
  }
  function emptyReport() { return { totalMs: 0, observedMs: 0, unavailableMs: 0, rows: [] }; }
  function report(filter) {
    try { return typeof activityReport === 'function' ? activityReport(filter) : emptyReport(); }
    catch (_) { return emptyReport(); }
  }
  function chart(value) {
    const total = Math.max(0, Number(value.totalMs) || 0);
    if (!total) return '<p class="activity-empty">Reports begin with new focus blocks. Earlier blocks have no recorded activity timeline.</p>';
    let rows = (Array.isArray(value.rows) ? value.rows : []).filter(row => Number.isFinite(row.ms) && row.ms > 0).sort((a, b) => b.ms - a.ms);
    const apps = rows.filter(row => row.kind === 'app' || row.kind === 'site');
    if (apps.length > 10) rows = [...apps.slice(0, 10), { key: 'other', kind: 'app', label: 'Other apps and websites', ms: apps.slice(10).reduce((sum, row) => sum + row.ms, 0) }, ...rows.filter(row => row.kind !== 'app' && row.kind !== 'site')].sort((a, b) => b.ms - a.ms);
    const covered = Math.max(0, total - Math.max(0, Number(value.unavailableMs) || 0));
    const names = { idle: 'No mouse or keyboard input', locked: 'Screen locked', unavailable: 'Activity unavailable', excluded: 'Private or excluded' };
    return `<div class="activity-report-summary"><strong>${E(time(total))} on focus timers</strong><span>${E(time(covered))} with observations</span></div><ul class="activity-bars" aria-label="Time by foreground application or website">${rows.map(row => {
      const percent = Math.max(0, Math.min(100, row.ms / total * 100));
      const kind = ['app', 'site', 'idle', 'locked', 'unavailable', 'excluded'].includes(row.kind) ? row.kind : 'unavailable';
      const label = names[kind] || String(row.label || (kind === 'site' ? row.domain : '') || 'Application');
      return `<li class="activity-bar-row activity-kind-${kind}"><div class="activity-bar-label"><span>${E(label)}</span><strong>${E(time(row.ms))} <small>(${Math.round(percent)}%)</small></strong></div><div class="activity-bar-track" aria-hidden="true"><span style="width:${percent.toFixed(3)}%"></span></div></li>`;
    }).join('')}</ul>${covered < total ? '<p class="activity-coverage">Unavailable time includes tracking being off, disconnected, or outside this collector’s coverage.</p>' : ''}`;
  }
  function renderStatus() {
    if (status.connected && Date.now() - lastStatus > 45000) status = { ...status, connected: false };
    const labels = { off: 'Tracking off', waiting: 'Ready for focus', recording: 'Recording activity', paused: 'Tracking paused', 'setup-needed': 'Mac setup needed', unavailable: 'Tracking unavailable', 'other-tab': 'Another Metron tab' };
    $a('activityStatus').textContent = status.connected ? labels[status.state] || 'Tracking unavailable' : 'Not connected';
    $a('activityStatus').dataset.state = status.connected ? status.state : 'unavailable';
    let message = !supported
      ? 'Saved reports work here. Live capture uses Metron Mini with the hosted Metron page in Chrome.'
      : !status.connected ? 'Connect Metron Mini to record apps and websites during focus blocks.'
      : status.message || (status.enabled ? 'Collection is limited to your running focus blocks.' : 'Enable activity tracking in the Metron Mini extension popup.');
    if (status.connected && status.mode === 'chrome') message += ' Chrome-only mode: other Mac applications are unavailable.';
    if (status.connected && status.pending > 0) message += ` ${status.pending} observation${status.pending === 1 ? '' : 's'} waiting to save.`;
    $a('activityConnection').textContent = message;
  }
  function renderCompletion(item = null) {
    const box = $a('completionActivity'), body = $a('completionActivityReport');
    if (!box || !body) return;
    item = item || (typeof pendingBlockFeedback === 'function' ? pendingBlockFeedback() : null);
    const runId = item && typeof activityRunForCompletion === 'function' ? activityRunForCompletion(item) : null;
    const value = runId ? report({ runId }) : emptyReport();
    const hasObservation = value.totalMs > Math.max(0, Number(value.unavailableMs) || 0);
    box.hidden = !runId || (!hasObservation && !status.enabled);
    if (box.hidden) return;
    if (box.dataset.runId !== runId) { box.dataset.runId = runId; box.open = hasObservation; }
    body.innerHTML = chart(value) + '<p class="activity-note">This covers running focus timers. Work confirmed after the bell is outside the activity timeline. Your timer totals and selected goals keep their recorded time.</p>';
  }
  function render() {
    renderStatus();
    if (document.activeElement !== $a('activityDate')) $a('activityDate').value = reportDate;
    let runs = [];
    try { if (typeof activityRunOptions === 'function') runs = activityRunOptions(reportDate); } catch (_) {}
    if (!Array.isArray(runs)) runs = [];
    if (selectedRun && !runs.some(run => run.id === selectedRun)) selectedRun = '';
    const options = '<option value="">All focus blocks</option>' + runs.map(run => {
      const start = Number.isFinite(run.startedAt) ? new Date(run.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
      return `<option value="${E(String(run.id))}">${E([start, run.title || 'Focus block', time(run.totalMs)].filter(Boolean).join(' · '))}</option>`;
    }).join('');
    if ($a('activityRun').innerHTML !== options) $a('activityRun').innerHTML = options;
    $a('activityRun').value = selectedRun;
    $a('activityRun').disabled = !runs.length;
    $a('activityDayReport').innerHTML = chart(report(selectedRun ? { runId: selectedRun } : { date: reportDate }));
    renderCompletion();
  }
  function changed() {
    // Send stop/pause changes synchronously, including while the tab is hidden.
    sendContext();
    if (frame) return;
    frame = requestAnimationFrame(() => { frame = 0; render(); });
  }
  function validPacket(event) {
    if (!supported || event.source !== window || event.origin !== location.origin) return false;
    const packet = event.data;
    if (!packet || typeof packet !== 'object' || Array.isArray(packet) || packet.source !== EXTENSION || packet.v !== 1) return false;
    try { return JSON.stringify(packet).length <= 128000; } catch (_) { return false; }
  }
  window.addEventListener('message', event => {
    if (!validPacket(event)) return;
    const packet = event.data;
    if (packet.type === 'request-context') { sendContext(true); return; }
    if (packet.type === 'status') {
      const states = ['off', 'waiting', 'recording', 'paused', 'setup-needed', 'unavailable', 'other-tab'];
      if (!states.includes(packet.state) || !['mac', 'chrome'].includes(packet.mode) || typeof packet.enabled !== 'boolean') return;
      status = { connected: true, enabled: packet.enabled, mode: packet.mode, state: packet.state,
        message: typeof packet.message === 'string' ? packet.message.slice(0, 400) : '',
        pending: Number.isSafeInteger(packet.pending) ? Math.max(0, Math.min(10000, packet.pending)) : 0,
        owner: packet.owner === true };
      lastStatus = Date.now(); renderStatus(); renderCompletion(); return;
    }
    if (packet.type !== 'batch' || typeof packet.requestId !== 'string' || packet.requestId.length > 100 || typeof packet.epoch !== 'string' || !Array.isArray(packet.records) || packet.records.length > 500) return;
    if (packet.epoch !== context().epoch || typeof recordActivityBatch !== 'function') { sendContext(true); return; }
    let result;
    try { result = recordActivityBatch(packet.epoch, packet.records); }
    catch (_) { result = { ok: false, message: 'Activity could not be saved. Review local saving and try again.' }; }
    if (result?.ok) { post('ack', { requestId: packet.requestId, epoch: packet.epoch, ok: true }); error(); changed(); }
    else error(result?.message || 'Activity is waiting to save. Review local saving and refresh the connection.');
  });
  $a('activityDate').addEventListener('change', event => {
    if (!validDate(event.target.value)) { event.target.value = reportDate; return; }
    reportDate = event.target.value; selectedRun = ''; render();
  });
  $a('activityToday').addEventListener('click', () => { reportDate = dateKey(); selectedRun = ''; render(); });
  $a('activityRun').addEventListener('change', event => { selectedRun = event.target.value; render(); });
  $a('activityRefresh').addEventListener('click', () => { error(); sendContext(true); post('request'); render(); });
  $a('activitySetupOpen').addEventListener('click', () => { if (!setup.open) setup.showModal(); });
  $a('activitySetupClose').addEventListener('click', () => setup.close());
  $a('activityExport').addEventListener('click', () => {
    try {
      if (typeof exportActivityHistory !== 'function') return;
      const data = exportActivityHistory(), url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = url; link.download = 'metron-activity-' + dateKey() + '.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000); error();
    } catch (_) { error('The activity export could not be created. Try the full workspace backup.'); }
  });
  $a('activityClear').addEventListener('click', async () => {
    if (typeof clearActivityHistory !== 'function') return;
    const owner = state;
    const ok = await confirmAction('Delete activity history?', 'Recorded app and website observations will be removed. Your timer totals, goals and feedback stay saved. If tracking is enabled, new observations can begin with the current focus block.', 'Delete activity');
    if (!ok || owner !== state) return;
    const result = clearActivityHistory();
    if (!result?.ok) { error(result?.message || 'Activity could not be deleted. Review local saving.'); return; }
    post('clear', { epoch: context().epoch }); selectedRun = ''; error(); changed();
  });
  window.addEventListener('pageshow', () => { sendContext(true); post('request'); });
  window.addEventListener('pagehide', () => { const value = context(); post('context', { ...value, active: null }); });
  document.addEventListener('visibilitychange', () => { sendContext(true); if (!document.hidden) { post('request'); render(); } });
  setInterval(() => { sendContext(true); if (!document.hidden) { post('request'); render(); } }, 10000);
  window.MetronActivity = { changed, render, renderCompletion, get status() { return { ...status }; } };
  render(); sendContext(true); post('request');
})();
