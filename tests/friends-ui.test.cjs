'use strict';
// DOM behavior with the real markup/core/UI. These checks do not render CSS or run OAuth.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const ROOT = path.resolve(__dirname, '..');
const TOKEN = '0123456789abcdef0123456789abcdef';
const BASE = 'https://alkaiosx.github.io/metron/';
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const uiSource = fs.readFileSync(path.join(ROOT, 'static/friends-ui.js'), 'utf8');
const coreSource = fs.readFileSync(path.join(ROOT, 'static/friends-core.js'), 'utf8');
const initial = () => ({ phase: 'idle', user: null, profile: null, ownSummary: null, connections: [], friends: [], busy: false, message: '', errorCode: '', invite: null, deviceSharing: false, pendingInviteToken: '' });
const ready = (uid = 'alk', name = 'Alk') => ({ ...initial(), phase: 'ready', user: { uid, name }, profile: { name, sharing: false, sourceId: null } });
const sample = (overrides = {}) => ({ today: { date: '2000-01-01', focusMs: 3600000, manualMs: 600000, entryMs: 120000 }, week: { start: '1999-12-27', end: '2000-01-02', focusMs: 18000000, manualMs: 600000, entryMs: 120000 }, active: null, timezone: 'Europe/Athens', updatedAt: Date.now(), ...overrides });

function fixture(t, input = initial()) {
  const dom = new JSDOM(html, { url: BASE, runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, document = w.document;
  const calls = [], subscribers = new Set(), errors = [];
  let state = structuredClone(input);
  w.addEventListener('error', event => errors.push(event.error || event.message));
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); this.dispatchEvent(new w.Event('close')); };
  w.closeDesignMenu = () => document.body.classList.remove('sidebar-open');
  const emit = () => { for (const fn of subscribers) fn(structuredClone(state)); };
  const set = patch => { state = { ...state, ...structuredClone(patch) }; emit(); };
  const api = {
    snapshot: () => structuredClone(state),
    subscribe(fn) { subscribers.add(fn); fn(structuredClone(state)); return () => subscribers.delete(fn); },
    async init() { calls.push(['init']); set({ phase: 'signed-out' }); },
    setActive(value) { calls.push(['active', value]); },
    async signIn() { calls.push(['signIn']); state = ready(); emit(); },
    async signOut() { calls.push(['signOut']); state = { ...initial(), phase: 'signed-out' }; emit(); },
    async setProfile(value) { calls.push(['profile', structuredClone(value)]); state.profile = { ...state.profile, ...value }; if ('sharing' in value) state.deviceSharing = value.sharing; emit(); },
    async createInvite() { calls.push(['createInvite']); return BASE + '#friend=' + TOKEN; },
    async requestFriend(token) { calls.push(['requestFriend', token]); set({ invite: null, pendingInviteToken: '' }); },
    async acceptFriend(id) { calls.push(['acceptFriend', id]); set({ connections: state.connections.map(c => c.id === id ? { ...c, status: 'accepted' } : c) }); },
    async removeFriend(id) { calls.push(['removeFriend', id]); set({ connections: state.connections.filter(c => c.id !== id) }); },
    async revokeInvites() { calls.push(['revokeInvites']); },
    async deleteSharedData() { calls.push(['deleteSharedData']); state = { ...initial(), phase: 'signed-out' }; emit(); },
    async refresh() { calls.push(['refresh']); set({ phase: state.user ? 'ready' : 'signed-out', errorCode: '', message: '' }); }
  };
  w.MetronFriends = api;
  w.eval(coreSource);
  w.eval(uiSource);
  document.dispatchEvent(new w.Event('DOMContentLoaded'));
  t.after(() => { w.close(); assert.deepEqual(errors, []); });
  const q = selector => document.querySelector(selector);
  const click = selector => { const node = q(selector); assert.ok(node, selector); node.click(); };
  const submit = selector => q(selector).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  return { w, document, api, calls, set, q, click, submit, ui: w.MetronFriendsUI };
}
async function settled() { await new Promise(resolve => setImmediate(resolve)); }

test('the real sidebar receives Friends without making a cloud request on load', t => {
  const f = fixture(t);
  assert.equal(f.q('#settingsShortcut').previousElementSibling.id, 'mtFriendsOpen');
  assert.equal(f.q('#mtFriendsOpen').getAttribute('aria-haspopup'), 'dialog');
  assert.equal(f.q('#mtFriendsDialog').getAttribute('aria-labelledby'), 'mtFriendsTitle');
  assert.deepEqual(f.calls, []);
  assert.match(f.q('.mf-disclosure').textContent, /Firebase.*stored online.*sharing starts off/i);
  assert.match(f.q('.mf-disclosure').textContent, /plans, notes and habits stay on this device/i);
});

test('opening is lazy, initializes once, and closing detaches active friend subscriptions', async t => {
  const f = fixture(t);
  await f.ui.open();
  assert.equal(f.q('#mtFriendsDialog').open, true);
  assert.deepEqual(f.calls, [['active', true], ['init']]);
  f.ui.close();
  assert.deepEqual(f.calls.at(-1), ['active', false]);
  await f.ui.open();
  assert.equal(f.calls.filter(c => c[0] === 'init').length, 1);
  f.ui.close();
});

test('sign-in does not opt into time sharing', async t => {
  const f = fixture(t);
  await f.ui.open(); f.click('#mtFriendsSignIn'); await settled();
  assert.equal(f.q('#mtFriendsSharing').checked, false);
  assert.equal(f.q('.mf-signed-in').hidden, false);
  assert.equal(f.calls.some(c => c[0] === 'profile'), false);
});

test('sharing captures the requested checkbox value before the old snapshot is rendered', async t => {
  const f = fixture(t, ready());
  const checkbox = f.q('#mtFriendsSharing');
  checkbox.checked = true; checkbox.dispatchEvent(new f.w.Event('change'));
  await settled();
  assert.deepEqual(f.calls.find(c => c[0] === 'profile'), ['profile', { sharing: true }]);
  assert.equal(checkbox.checked, true);
  checkbox.checked = false; checkbox.dispatchEvent(new f.w.Event('change'));
  await settled();
  assert.deepEqual(f.calls.at(-1), ['profile', { sharing: false }]);
});

test('another device never appears opted in and can stop global sharing', async t => {
  const f = fixture(t, { ...ready(), profile: { name: 'Alk', sharing: true, sourceId: TOKEN }, deviceSharing: false });
  assert.equal(f.q('#mtFriendsSharing').checked, false);
  assert.match(f.q('#mtFriendsSharingNote').textContent, /another device.*not merged/);
  assert.equal(f.q('#mtFriendsStopSharing').hidden, false);
  f.click('#mtFriendsStopSharing'); await settled();
  assert.deepEqual(f.calls.at(-1), ['profile', { sharing: false }]);
});

test('pending requests show the right party and expose accept versus cancel actions', async t => {
  const incoming = { id: 'ari~alk', fromUid: 'ari', toUid: 'alk', fromName: 'Ariadne', toName: 'Alk', status: 'pending' };
  const outgoing = { id: 'alk~nick', fromUid: 'alk', toUid: 'nick', fromName: 'Alk', toName: 'Nikos', status: 'pending' };
  const f = fixture(t, { ...ready(), connections: [incoming, outgoing] });
  assert.equal(f.q('.mf-nav-badge').textContent, '1');
  assert.equal(f.q('#mtFriendsRequests').children.length, 2);
  f.q('#mtFriendsRequests').querySelector('button').click(); await settled();
  assert.deepEqual(f.calls.at(-1), ['acceptFriend', 'ari~alk']);
  const cancel = [...f.q('#mtFriendsRequests').querySelectorAll('button')].find(b => b.textContent === 'Cancel request');
  cancel.click(); await settled();
  assert.deepEqual(f.calls.at(-1), ['removeFriend', 'alk~nick']);
});

test('friend removal uses the accepted connection id', async t => {
  const f = fixture(t, { ...ready(), friends: [{ uid: 'ari', name: 'Ariadne', sharing: false, summary: null }], connections: [{ id: 'ari~alk', fromUid: 'ari', toUid: 'alk', status: 'accepted' }] });
  f.q('#mtFriendsList button').click(); await settled();
  assert.deepEqual(f.calls.at(-1), ['removeFriend', 'ari~alk']);
});

test('names and invitation owner names remain literal text', t => {
  const hostile = '<img src=x onerror="alert(1)">';
  const f = fixture(t, { ...ready(), invite: { token: TOKEN, ownerId: 'ari', ownerName: hostile, expired: false }, friends: [{ uid: 'ari', name: hostile, sharing: false, summary: null }] });
  assert.equal(f.q('#mtFriendsList h3').textContent, hostile);
  assert.equal(f.q('.mf-invite-notice h3').textContent, hostile + ' invited you.');
  assert.equal(f.q('#mtFriendsDialog').querySelectorAll('img').length, 0);
});

test('name editing survives unrelated snapshots and sends only the chosen name', async t => {
  const f = fixture(t, ready());
  await f.ui.open(); f.q('#mtFriendsSettings').open = true;
  const name = f.q('#mtFriendsName');
  name.focus(); name.value = ' Alk the friend ';
  f.set({ message: 'Another friend joined.' });
  assert.equal(name.value, ' Alk the friend ');
  f.submit('.mf-name-form'); await settled();
  assert.deepEqual(f.calls.at(-1), ['profile', { name: 'Alk the friend' }]);
});

test('invitation URLs are only created by a deliberate click and can be revoked', async t => {
  const f = fixture(t, ready());
  assert.equal(f.calls.some(c => c[0] === 'createInvite'), false);
  f.click('#mtFriendsInvite'); await settled();
  assert.equal(f.q('#mtFriendsInviteLink').value, BASE + '#friend=' + TOKEN);
  assert.equal(f.q('.mf-link-box').hidden, false);
  f.click('#mtFriendsRevokeInvites'); await settled();
  assert.equal(f.q('#mtFriendsInviteLink').value, '');
  assert.equal(f.q('.mf-link-box').hidden, true);
  assert.deepEqual(f.calls.at(-1), ['revokeInvites']);
});

test('invitation parsing accepts this app and rejects other origins or paths', t => {
  const f = fixture(t);
  assert.equal(f.ui.parseInvitation(TOKEN.toUpperCase()), TOKEN);
  assert.equal(f.ui.parseInvitation(BASE + '#friend=' + TOKEN), TOKEN);
  assert.equal(f.ui.parseInvitation(BASE + 'index.html#friend=' + TOKEN), TOKEN);
  assert.equal(f.ui.parseInvitation('https://alkaiosx.github.io/metron#friend=' + TOKEN), TOKEN);
  for (const value of [BASE + '#friend=short', 'https://evil.example/metron/#friend=' + TOKEN, 'https://alkaiosx.github.io/other/#friend=' + TOKEN, 'javascript:alert(1)', 'not an invitation']) {
    assert.throws(() => f.ui.parseInvitation(value), /Metron invitation/);
  }
});

test('pasted requests send the validated token and invalid inputs remain local', async t => {
  const f = fixture(t, ready());
  const input = f.q('#mtFriendsPasteInvite');
  input.value = 'https://evil.example/#friend=' + TOKEN; f.submit('.mf-paste form'); await settled();
  assert.equal(f.calls.some(c => c[0] === 'requestFriend'), false);
  assert.match(f.q('#mtFriendsStatus').textContent, /Metron invitation/);
  input.value = BASE + '#friend=' + TOKEN; f.submit('.mf-paste form'); await settled();
  assert.deepEqual(f.calls.at(-1), ['requestFriend', TOKEN]);
  assert.equal(input.value, '');
});

test('old summaries show their dates instead of today and current week', t => {
  const f = fixture(t, { ...ready(), friends: [{ uid: 'ari', name: 'Ariadne', sharing: true, summary: sample() }] });
  const metrics = f.q('#mtFriendsList').querySelectorAll('.mf-metric');
  assert.notEqual(metrics[0].querySelector('span').textContent, 'Today');
  assert.match(metrics[1].querySelector('span').textContent, /^Week of /);
  assert.equal(metrics[0].querySelector('strong').textContent, f.w.MetronFriendsCore.formatDuration(4320000));
  assert.match(f.q('#mtFriendsList .mf-manual').textContent, /logged manually/);
  assert.equal(f.q('#mtFriendsList .mf-updated').title, 'Calendar timezone: Europe/Athens');
});

test('revoked sharing never renders a stale summary supplied by the snapshot', t => {
  const f = fixture(t, { ...ready(), friends: [{ uid: 'ari', name: 'Ariadne', sharing: false, summary: sample() }] });
  assert.equal(f.q('#mtFriendsList .mf-metrics'), null);
  assert.match(f.q('#mtFriendsList').textContent, /Time sharing is off/);
});

test('old account names and summaries are removed from the DOM during account changes', t => {
  const f = fixture(t, { ...ready(), profile: { name: 'Alk', sharing: true }, deviceSharing: true, ownSummary: sample(), friends: [{ uid: 'ari', name: 'Ariadne', sharing: true, summary: sample() }] });
  assert.equal(f.q('#mtFriendsList').children.length, 1);
  f.set({ phase: 'loading', user: { uid: 'new-user', name: '' }, profile: null, friends: [], ownSummary: null, connections: [], deviceSharing: false });
  assert.equal(f.q('#mtFriendsList').children.length, 0);
  assert.equal(f.q('.mf-own-stats').children.length, 0);
  f.set(ready('new-user', 'Someone else'));
  assert.doesNotMatch(f.q('#mtFriendsDialog').textContent, /Ariadne/);
});

test('controller-friendly error text is shown instead of raw SDK exceptions', async t => {
  const f = fixture(t, ready());
  f.api.createInvite = async () => {
    f.set({ message: 'The site still needs its database rules.', errorCode: 'permission-denied' });
    throw new Error('FirebaseError: Missing or insufficient permissions at internal endpoint');
  };
  f.click('#mtFriendsInvite'); await settled();
  assert.equal(f.q('#mtFriendsStatus').textContent, 'The site still needs its database rules.');
  assert.equal(f.q('#mtFriendsRetry').hidden, false);
});

test('retry and reopening an error call refresh, not a cached init promise', async t => {
  const f = fixture(t, { ...ready(), phase: 'error', errorCode: 'permission-denied', message: 'Finish database setup.' });
  await f.ui.open();
  assert.equal(f.calls.some(c => c[0] === 'init'), false);
  assert.equal(f.calls.some(c => c[0] === 'refresh'), true);
  f.set({ errorCode: 'unavailable', message: 'Try again when online.' });
  f.click('#mtFriendsRetry'); await settled();
  assert.equal(f.calls.filter(c => c[0] === 'refresh').length, 2);
});

test('deleting Friends data requires the explicit confirmation action', async t => {
  const f = fixture(t, ready());
  f.click('#mtFriendsDelete');
  assert.equal(f.q('.mf-delete-confirm').hidden, false);
  assert.equal(f.calls.some(c => c[0] === 'deleteSharedData'), false);
  assert.match(f.q('.mf-delete-confirm').textContent, /local planner stays.*Firebase sign-in identity will remain/);
  f.click('#mtFriendsConfirmDelete'); await settled();
  assert.equal(f.calls.some(c => c[0] === 'deleteSharedData'), true);
  assert.equal(f.q('.mf-welcome').hidden, false);
  assert.match(f.q('#mtFriendsStatus').textContent, /Friends data deleted/);
});

test('a signed-in user can sign out when profile setup fails or the profile was deleted', async t => {
  for (const phase of ['error', 'ready']) {
    const f = fixture(t, { ...ready(), phase, profile: null, errorCode: phase === 'error' ? 'permission-denied' : '', message: 'Profile is unavailable.' });
    assert.equal(f.q('#mtFriendsRecoverySignOut').hidden, false);
    f.click('#mtFriendsRecoverySignOut'); await settled();
    assert.equal(f.calls.some(c => c[0] === 'signOut'), true);
    assert.equal(f.q('.mf-welcome').hidden, false);
    assert.equal(f.q('#mtFriendsRecoverySignOut').hidden, true);
  }
});
