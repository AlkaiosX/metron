'use strict';
const METRON_URL = 'https://alkaiosx.github.io/metron/';
let tabId = null, timer = null, activityTimer = null, activitySettings = null, loadedExclusions = false;
const $ = id => document.getElementById(id);

async function find() {
  const tabs = await chrome.tabs.query({});
  return tabs.find(tab => !tab.incognito && tab.url?.startsWith(METRON_URL) && tab.status === 'complete') ||
    tabs.find(tab => !tab.incognito && tab.url?.startsWith(METRON_URL)) || null;
}

function render(state) {
  if (!state?.ok) return;
  $('connected').hidden = false; $('missing').hidden = true;
  $('block').textContent = state.title + (state.minutes ? ' · ' + state.minutes : '');
  $('clock').textContent = state.digits; $('timerState').textContent = state.state;
  $('showup').textContent = state.showup; $('percent').textContent = state.percent;
  $('next').textContent = state.next ? 'Next · ' + state.next : '';
  $('fill').style.width = Math.max(0, Math.min(100, parseFloat(state.percent) || 0)) + '%';
}

async function ask(type = 'state') {
  if (tabId === null) return;
  try { render(await chrome.tabs.sendMessage(tabId, { source: 'metron-mini', type })); }
  catch (_) {
    $('connected').hidden = true; $('missing').hidden = false;
    $('missing').querySelector('p').textContent = 'Metron is open, but the widget bridge is not active. Reload the Metron tab once.';
  }
}

function renderActivity(result) {
  if (!result?.ok || !result.settings || !result.status) return;
  activitySettings = result.settings;
  const status = result.status;
  $('activityEnabled').disabled = false; $('activityEnabled').checked = activitySettings.enabled;
  $('activityMode').disabled = false; $('activityMode').value = activitySettings.mode;
  $('activityStatus').textContent = status.message; $('activityStatus').dataset.state = status.state;
  $('activityPause').disabled = !activitySettings.enabled;
  $('activityPause').textContent = activitySettings.paused ? 'Resume recording' : 'Pause recording';
  const needsRetry = ['setup-needed', 'unavailable'].includes(status.state) && (activitySettings.mode === 'mac' || status.message.includes('storage') || status.message.includes('stopped'));
  $('activityRetry').hidden = !needsRetry;
  $('activityRetry').textContent = activitySettings.mode === 'mac' ? 'Retry helper' : 'Retry recording';
  $('activityModeHelp').textContent = activitySettings.mode === 'mac'
    ? 'Mac apps require the separately installed Metron Mac helper.'
    : 'Chrome only: other apps and unfocused Chrome time are unavailable.';
  $('pendingCount').textContent = status.pending ? status.pending + ' pending record' + (status.pending === 1 ? '' : 's') + '.' : 'No pending records.';
  if (result.dropped) $('pendingCount').textContent += ' Oldest records were removed at the storage limit.';
  $('clearPending').disabled = !status.pending;
  if (!loadedExclusions) {
    $('excludedDomains').value = activitySettings.excludedDomains.join('\n');
    $('excludedApps').value = activitySettings.excludedApps.join('\n');
    loadedExclusions = true;
  }
}

async function activity(type = 'get', settings) {
  try {
    const result = await chrome.runtime.sendMessage({ source: 'metron-activity-popup', v: 1, type, ...(settings ? { settings } : {}) });
    if (!result?.ok) throw new Error('Unavailable');
    renderActivity(result);
    return result;
  } catch (_) {
    $('activityStatus').textContent = 'Activity connection unavailable. Reopen this popup or reload the extension.';
    $('activityStatus').dataset.state = 'unavailable';
    return null;
  }
}

$('toggle').addEventListener('click', () => ask('toggle'));
$('finish').addEventListener('click', () => ask('finish'));
$('open').addEventListener('click', async () => {
  try {
    const existing = await find();
    if (existing) { await chrome.tabs.update(existing.id, { active: true }); if (existing.windowId != null) await chrome.windows.update(existing.windowId, { focused: true }); }
    else await chrome.tabs.create({ url: METRON_URL, active: true });
    window.close();
  } catch (_) { $('missing').querySelector('p').textContent = 'Chrome could not open Metron. Open ' + METRON_URL + ' manually, then reopen this widget.'; }
});
$('activityEnabled').addEventListener('change', () => activity('configure', { enabled: $('activityEnabled').checked, paused: false }));
$('activityMode').addEventListener('change', () => activity('configure', { mode: $('activityMode').value }));
$('activityPause').addEventListener('click', () => activity('configure', { paused: !activitySettings?.paused }));
$('activityRetry').addEventListener('click', () => activity('retry'));
$('clearPending').addEventListener('click', () => activity('clear-pending'));
$('saveExclusions').addEventListener('click', async () => {
  const result = await activity('configure', { excludedDomains: $('excludedDomains').value, excludedApps: $('excludedApps').value });
  if (result) {
    $('excludedDomains').value = result.settings.excludedDomains.join('\n');
    $('excludedApps').value = result.settings.excludedApps.join('\n');
    $('exclusionResult').textContent = 'Saved ' + result.settings.excludedDomains.length + ' domains and ' + result.settings.excludedApps.length + ' app IDs. Invalid entries are omitted; maximum 50 each.';
  }
});

window.addEventListener('unload', () => { clearInterval(timer); clearInterval(activityTimer); });
(async () => {
  await activity();
  activityTimer = setInterval(() => activity(), 1000);
  try {
    const tab = await find();
    if (tab) { tabId = tab.id; await ask(); timer = setInterval(() => ask(), 1000); }
  } catch (_) { $('missing').querySelector('p').textContent = 'Open Metron, then reopen this popup to connect the timer.'; }
})();
