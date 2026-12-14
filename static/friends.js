/* Optional cloud sharing. The local planner never depends on this controller. */
(function (root, factory) {
  'use strict';
  const exported = factory();
  if (typeof module === 'object' && module.exports) { module.exports = exported; return; }
  if (!root.document || root.MetronFriends) return;
  const source = document.currentScript && document.currentScript.src;
  const sdkURL = new URL('./friends-firebase.mjs?v=20261206.1', source || new URL('./static/friends.js', location.href));
  let storage = null;
  try { storage = root.localStorage; } catch (_) {}
  const api = exported.createController({
    config: root.MetronFirebaseConfig,
    loadSdk: () => import(sdkURL.href), storage,
    random: () => { const bytes = new Uint8Array(16); root.crypto.getRandomValues(bytes); return [...bytes].map(x => x.toString(16).padStart(2, '0')).join(''); },
    isOnline: () => navigator.onLine !== false,
    supported: () => !root.MetronPortable && location.protocol !== 'file:',
    getName: () => typeof state !== 'undefined' ? state.ui?.name || '' : '',
    getSummary: () => typeof state !== 'undefined' && !saveBlocked && !root.ThesisCloud?.pending
      ? root.MetronFriendsCore.buildSummary(state) : null,
    baseURL: location.href, inviteToken: new URLSearchParams(location.hash.slice(1)).get('friend') || ''
  });
  root.MetronFriends = api;
  root.addEventListener('online', () => api.refresh().catch(() => {}));
  root.addEventListener('storage', event => {
    if (event.key === 'metron.local.record') api.changed();
  });
  document.addEventListener('visibilitychange', () => {
    api.setVisible(!document.hidden);
    if (!document.hidden) api.changed();
  });
  const boot = () => {
    if (api.shouldResume()) api.init().catch(() => {});
    if (api.hasInvitation()) setTimeout(() => root.MetronFriendsUI?.open(), 0);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else setTimeout(boot, 0);
})(typeof window === 'undefined' ? globalThis : window, function () {
  'use strict';
  const ENABLED = 'metron.friends.enabled';
  const DEVICE = 'metron.friends.device';
  const tokenOK = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
  const uidOK = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
  const cleanName = value => typeof value === 'string' ? value.trim().slice(0, 40) : '';
  function summarySignature(data) {
    if (!data) return '';
    const { today = {}, week = {}, active = null } = data;
    return JSON.stringify([data.sourceId, data.timezone,
      today.date, today.focusMs, today.manualMs, today.entryMs,
      week.start, week.end, week.focusMs, week.manualMs, week.entryMs,
      active && [active.date, active.startedAt, active.deadline, active.type]]);
  }
  const timestamp = value => typeof value?.toMillis === 'function' ? value.toMillis() : typeof value === 'number' ? value : 0;
  function plain(data) {
    if (!data) return null;
    const out = { ...data };
    for (const key of ['updatedAt', 'createdAt', 'expiresAt']) if (key in out) out[key] = timestamp(out[key]);
    return out;
  }
  function fault(code, message) { return Object.assign(new Error(message), { code }); }
  function errorMessage(error) {
    if (String(error?.code || '').startsWith('metron/')) return error.message;
    switch (error?.code) {
      case 'auth/popup-closed-by-user': case 'auth/cancelled-popup-request': return 'Google sign-in was cancelled.';
      case 'auth/popup-blocked': return 'Allow the Google sign-in popup, then try again.';
      case 'auth/unauthorized-domain': case 'auth/operation-not-allowed': return 'Google sign-in is not enabled for this site yet.';
      case 'auth/network-request-failed': case 'unavailable': return 'Friends could not connect. Your local planner still works. Try again when online.';
      case 'resource-exhausted': return 'Friends has reached its service limit. Your local timer and plans still work.';
      case 'permission-denied': return 'This Friends action was not allowed. Refresh and try again; the site may still need its database rules.';
      case 'failed-precondition': return 'Friends is not ready yet. The site owner may need to finish its database setup.';
      default: return 'Friends could not finish that action. Please try again.';
    }
  }
  function createController(options) {
    const clock = options.now || Date.now;
    const schedule = options.setTimeout || setTimeout, cancel = options.clearTimeout || clearTimeout;
    const memory = new Map();
    function read(key) { try { return options.storage?.getItem(key) ?? memory.get(key) ?? null; } catch (_) { return memory.get(key) ?? null; } }
    function write(key, value) { memory.set(key, value); try { options.storage?.setItem(key, value); } catch (_) {} }
    function random() {
      const value = options.random();
      if (!tokenOK(value)) throw fault('metron/random', 'This browser could not create a secure invitation.');
      return value;
    }
    let sourceId = read(DEVICE);
    if (!tokenOK(sourceId)) { sourceId = random(); write(DEVICE, sourceId); }
    const consentKey = uid => 'metron.friends.share.' + uid;
    let sdk, app, auth, db, bootPromise = null, userTask = Promise.resolve();
    let authUser = null, generation = 0, active = false, visible = true, disposing = false;
    let authUnsubscribe = null, subscriptions = [], friendSubscriptions = new Map(), profileReady = false;
    let queue = Promise.resolve(), syncTimer = null, syncQueued = false, lastPublished = '', lastDay = '';
    let pendingInvite = tokenOK(options.inviteToken) ? options.inviteToken : '';
    const listeners = new Set();
    const state = { phase: 'idle', user: null, profile: null, ownSummary: null, connections: [], friends: [],
      busy: false, message: '', errorCode: '', invite: null, pendingInviteToken: pendingInvite, deviceSharing: false };
    const path = (collection, id) => sdk.doc(db, collection, id);
    const isCurrent = (uid, version) => !disposing && authUser?.uid === uid && generation === version;
    function assertCurrent(uid, version) { if (!isCurrent(uid, version)) throw fault('metron/account-changed', 'Your signed-in account changed. Please try again.'); }
    function snapshot() { return JSON.parse(JSON.stringify(state)); }
    function emit() { for (const listener of listeners) { try { listener(snapshot()); } catch (_) {} } }
    function message(text, code = '') { state.message = text; state.errorCode = code; emit(); }
    function fail(error) { message(errorMessage(error), error?.code || 'unknown'); }
    function consent() { return !!authUser && read(consentKey(authUser.uid)) === '1'; }
    function updateDevice() { state.deviceSharing = !!(consent() && state.profile?.sharing && state.profile.sourceId === sourceId); }
    function stopFriendWatchers() {
      for (const item of friendSubscriptions.values()) { item.profile?.(); item.summary?.(); }
      friendSubscriptions.clear(); state.friends = [];
    }
    function stopUserWatchers() {
      for (const stop of subscriptions) stop(); subscriptions = [];
      stopFriendWatchers(); profileReady = false;
      if (syncTimer !== null) cancel(syncTimer); syncTimer = null; syncQueued = false;
    }
    function ensureOnline() {
      if (options.isOnline && !options.isOnline()) throw fault('metron/offline', 'Connect to the internet to use Friends. Your local planner still works.');
    }
    function requireUser() {
      ensureOnline();
      if (!authUser || !profileReady || !state.profile) throw fault('metron/sign-in', 'Sign in and wait for Friends to connect first.');
      return { uid: authUser.uid, version: generation };
    }
    function enqueue(fn) {
      const next = queue.catch(() => {}).then(fn);
      queue = next.catch(() => {});
      return next;
    }
    async function action(fn) {
      if (state.busy) throw fault('metron/busy', 'Please wait for the current action to finish.');
      state.busy = true; state.message = ''; state.errorCode = ''; emit();
      try { return await fn(); }
      catch (error) { fail(error); throw error; }
      finally { state.busy = false; emit(); }
    }
    function summaryForDevice() {
      const result = options.getSummary();
      if (!result) throw fault('metron/local-save', 'Resolve the local save warning before sharing this device’s times.');
      return { ...result, sourceId };
    }
    function attachFriends() {
      if (!authUser || !active || !visible) { stopFriendWatchers(); emit(); return; }
      const uid = authUser.uid, version = generation;
      const accepted = new Map();
      for (const connection of state.connections) if (connection.status === 'accepted') {
        const other = connection.fromUid === uid ? connection.toUid : connection.fromUid;
        if (uidOK(other)) accepted.set(other, connection.fromUid === uid ? connection.toName : connection.fromName);
      }
      for (const [id, item] of friendSubscriptions) if (!accepted.has(id)) {
        item.profile?.(); item.summary?.(); friendSubscriptions.delete(id);
      }
      const publish = () => { state.friends = [...friendSubscriptions.values()].map(x => ({ ...x.value })); emit(); };
      for (const [other, fallbackName] of accepted) {
        if (friendSubscriptions.has(other)) continue;
        const item = { value: { uid: other, name: fallbackName || 'Friend', sharing: false, summary: null }, profile: null, summary: null, failedSummaryVersion: '' };
        friendSubscriptions.set(other, item);
        const attached = () => isCurrent(uid, version) && friendSubscriptions.get(other) === item;
        let profileVersion = '';
        const applyProfile = doc => {
          if (!attached()) return;
          const profile = doc.exists() ? doc.data() : null;
          profileVersion = JSON.stringify([profile?.sharing, profile?.sourceId, timestamp(profile?.updatedAt)]);
          item.value.name = cleanName(profile?.name) || fallbackName || 'Friend';
          item.value.sharing = profile?.sharing === true;
          if (!item.value.sharing) { item.summary?.(); item.summary = null; item.value.summary = null; }
          else if (!item.summary && item.failedSummaryVersion !== profileVersion) item.summary = sdk.onSnapshot(path('metronSummaries', other), summaryDoc => {
            if (!attached() || !item.value.sharing) return;
            item.value.summary = summaryDoc.exists() ? plain(summaryDoc.data()) : null; publish();
          }, async () => {
            if (!attached()) return;
            item.summary?.(); item.summary = null;
            item.failedSummaryVersion = profileVersion;
            item.value.summary = null; item.value.sharing = false; publish();
            // A rule-dependent listener can fail before the profile update arrives.
            // Read the authoritative opt-out and renew its watch; never retry a
            // denied summary repeatedly for the same unchanged profile version.
            try {
              const fresh = await sdk.getDocFromServer(path('metronProfiles', other));
              if (!attached()) return;
              item.profile?.(); item.profile = null;
              applyProfile(fresh);
              item.profile = watchProfile();
            } catch (_) { /* Revoked friendship or offline: keep all times hidden. */ }
          });
          publish();
        };
        const watchProfile = () => sdk.onSnapshot(path('metronProfiles', other), applyProfile, () => {
          if (!attached()) return;
          item.summary?.(); item.summary = null; item.value.sharing = false; item.value.summary = null; publish();
        });
        item.profile = watchProfile();
      }
      publish();
    }
    async function readInvitation(token, uid, version) {
      if (!tokenOK(token)) throw fault('metron/invite', 'Paste a complete Metron invitation link.');
      let doc;
      try { doc = await sdk.getDocFromServer(path('metronInvites', token)); }
      catch (error) {
        if (error.code === 'permission-denied') throw fault('metron/invite', 'That invitation has expired or was revoked. Ask for a new link.');
        throw error;
      }
      assertCurrent(uid, version);
      if (!doc.exists() || timestamp(doc.data().expiresAt) <= clock()) throw fault('metron/invite', 'That invitation has expired or was revoked. Ask for a new link.');
      const data = plain(doc.data());
      return { token, ownerId: data.ownerId, ownerName: data.ownerName, expired: false };
    }
    async function loadProfile(user, version) {
      const uid = user.uid;
      const profileRef = path('metronProfiles', uid);
      let profileDoc = await sdk.getDocFromServer(profileRef);
      assertCurrent(uid, version);
      if (!profileDoc.exists()) {
        const fallback = cleanName(options.getName?.()) || cleanName(user.displayName?.split(/\s+/)[0]) || 'Metron friend';
        await sdk.runTransaction(db, async tx => {
          const current = await tx.get(profileRef); assertCurrent(uid, version);
          if (!current.exists()) tx.set(profileRef, { name: fallback, sharing: false, sourceId: null, updatedAt: sdk.serverTimestamp() });
        });
        profileDoc = await sdk.getDocFromServer(profileRef); assertCurrent(uid, version);
      }
      state.profile = plain(profileDoc.data()); profileReady = true;
      state.user = { uid, name: state.profile.name };
      updateDevice(); state.phase = 'ready'; emit();
      subscriptions.push(sdk.onSnapshot(profileRef, { includeMetadataChanges: true }, doc => {
        if (!isCurrent(uid, version) || doc.metadata?.hasPendingWrites) return;
        if (!doc.exists()) {
          profileReady = false; state.profile = null; state.deviceSharing = false;
          state.ownSummary = null; state.message = 'Your Friends profile was removed. Sign out and connect again to create a new one.'; emit(); return;
        }
        // A listener can still be delivering the old profile after a confirmed write.
        const incoming = plain(doc.data());
        if (incoming.updatedAt < state.profile?.updatedAt) return;
        const previousSource = state.profile?.sourceId;
        state.profile = incoming; state.user = { uid, name: state.profile.name };
        if (!state.profile.sharing || state.profile.sourceId !== sourceId) write(consentKey(uid), '0');
        updateDevice();
        if (previousSource === sourceId && state.profile.sourceId && state.profile.sourceId !== sourceId)
          state.message = 'Sharing switched to another device. This device will no longer upload times.';
        emit(); if (state.deviceSharing) changed();
      }, error => { if (isCurrent(uid, version)) { state.deviceSharing = false; profileReady = false; fail(error); } }));
      subscriptions.push(sdk.onSnapshot(path('metronSummaries', uid), { includeMetadataChanges: true }, doc => {
        if (!isCurrent(uid, version) || doc.metadata?.hasPendingWrites) return;
        state.ownSummary = doc.exists() ? plain(doc.data()) : null;
        if (state.ownSummary?.sourceId === sourceId) lastPublished = summarySignature(state.ownSummary);
        emit();
      }, error => { if (isCurrent(uid, version)) fail(error); }));
      const connectionsQuery = sdk.query(sdk.collection(db, 'metronConnections'), sdk.where('members', 'array-contains', uid));
      subscriptions.push(sdk.onSnapshot(connectionsQuery, docs => {
        if (!isCurrent(uid, version)) return;
        state.connections = docs.docs.map(doc => ({ id: doc.id, ...plain(doc.data()) }));
        attachFriends(); emit();
      }, error => { if (isCurrent(uid, version)) { stopFriendWatchers(); state.connections = []; fail(error); } }));
      if (pendingInvite) {
        try { state.invite = await readInvitation(pendingInvite, uid, version); emit(); }
        catch (error) { if (isCurrent(uid, version)) fail(error); }
      }
      if (state.deviceSharing) changed();
    }
    async function userChanged(user) {
      if (disposing) return;
      const version = ++generation;
      stopUserWatchers(); authUser = user; lastPublished = '';
      Object.assign(state, { user: null, profile: null, ownSummary: null, connections: [], friends: [], deviceSharing: false, invite: null, message: '', errorCode: '' });
      if (!user) { state.phase = 'signed-out'; emit(); return; }
      if (!uidOK(user.uid)) { state.phase = 'error'; fail(fault('metron/user-id', 'This account cannot be used with Friends.')); return; }
      state.phase = 'loading'; state.user = { uid: user.uid, name: '' }; emit();
      try { await loadProfile(user, version); }
      catch (error) { if (isCurrent(user.uid, version)) { state.phase = 'error'; fail(error); } }
    }
    async function init() {
      if (bootPromise) return bootPromise;
      if (options.supported && !options.supported()) {
        const error = fault('metron/portable', 'Friends is available in the online Metron app. Your portable planner stays local.');
        state.phase = 'error'; fail(error); throw error;
      }
      state.phase = 'loading'; emit();
      bootPromise = (async () => {
        ensureOnline(); sdk = await options.loadSdk();
        app = sdk.getApps().find(x => x.name === 'metron-friends') || sdk.initializeApp(options.config, 'metron-friends');
        auth = sdk.getAuth(app); db = sdk.getFirestore(app);
        try { await sdk.setPersistence(auth, sdk.browserLocalPersistence); }
        catch (_) { await sdk.setPersistence(auth, sdk.inMemoryPersistence); }
        await new Promise((resolve, reject) => {
          let first = true;
          authUnsubscribe = sdk.onAuthStateChanged(auth, user => {
            userTask = userChanged(user);
            if (first) { first = false; userTask.then(resolve, reject); }
          }, reject);
        });
      })().catch(error => { bootPromise = null; state.phase = 'error'; fail(error); throw error; });
      return bootPromise;
    }
    async function signIn() {
      return action(async () => {
        await init(); ensureOnline();
        if (authUser && profileReady) return;
        const provider = new sdk.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        await sdk.signInWithPopup(auth, provider); write(ENABLED, '1');
        await userTask;
        if (!profileReady) throw fault('metron/setup', 'Google sign-in worked, but Friends could not access its database yet. Choose Retry after setup is complete.');
      });
    }
    async function signOut() {
      return action(async () => {
        write(ENABLED, '0');
        if (auth) await sdk.signOut(auth);
        else await userChanged(null);
      });
    }
    async function setProfile(patch) {
      return action(async () => {
        const { uid, version } = requireUser();
        const changingSharing = Object.prototype.hasOwnProperty.call(patch, 'sharing');
        const name = Object.prototype.hasOwnProperty.call(patch, 'name') ? cleanName(patch.name) : null;
        if (name === '') throw fault('metron/name', 'Choose a name between 1 and 40 characters.');
        if (changingSharing && typeof patch.sharing !== 'boolean') throw fault('metron/sharing', 'Choose whether to share your times.');
        if (changingSharing && !patch.sharing) write(consentKey(uid), '0');
        await enqueue(async () => {
          assertCurrent(uid, version);
          await sdk.runTransaction(db, async tx => {
            const ref = path('metronProfiles', uid), doc = await tx.get(ref); assertCurrent(uid, version);
            if (!doc.exists()) throw fault('metron/profile', 'Your Friends profile no longer exists. Sign out and connect again.');
            const current = doc.data();
            const sharing = changingSharing ? patch.sharing : current.sharing;
            const nextSource = changingSharing ? sharing ? sourceId : null : current.sourceId;
            tx.set(ref, { name: name ?? current.name, sharing, sourceId: nextSource, updatedAt: sdk.serverTimestamp() });
            if (changingSharing && sharing) tx.set(path('metronSummaries', uid), { ...summaryForDevice(), updatedAt: sdk.serverTimestamp() });
            if (changingSharing && !sharing) tx.delete(path('metronSummaries', uid));
          });
          assertCurrent(uid, version);
          const fresh = await sdk.getDocFromServer(path('metronProfiles', uid)); assertCurrent(uid, version);
          if (!fresh.exists()) throw fault('metron/profile', 'Your Friends profile no longer exists. Sign out and connect again.');
          const confirmed = plain(fresh.data());
          if (!state.profile || confirmed.updatedAt >= state.profile.updatedAt) state.profile = confirmed;
          // Acknowledge local opt-in only after the server confirms this device.
          if (changingSharing) {
            const enabled = patch.sharing && state.profile.sharing && state.profile.sourceId === sourceId;
            write(consentKey(uid), enabled ? '1' : '0');
          }
          updateDevice();
          if (changingSharing && (patch.sharing ? !state.deviceSharing : state.profile.sharing)) {
            message('Your sharing settings changed on another device. Check the current sharing status.');
            return;
          }
          message(changingSharing ? patch.sharing ? 'This device is now sharing its recorded times.' : 'Time sharing is off. Friends can no longer read your shared times.' : 'Your Friends name was updated.');
          if (state.deviceSharing) changed();
        });
      });
    }
    function changed() {
      if (!state.deviceSharing || !profileReady || disposing || !authUser) return;
      if (syncTimer !== null) cancel(syncTimer);
      syncTimer = schedule(() => { syncTimer = null; sync().catch(fail); }, 600);
    }
    async function sync() {
      if (syncQueued || !state.deviceSharing || !authUser || !profileReady || (options.isOnline && !options.isOnline())) return;
      const { uid, version } = requireUser();
      syncQueued = true;
      let succeeded = false;
      try {
        await enqueue(async () => {
          if (!isCurrent(uid, version) || !state.deviceSharing) return;
          const summary = summaryForDevice(), signature = summarySignature(summary);
          if (signature === lastPublished) return;
          await sdk.runTransaction(db, async tx => {
            const profile = await tx.get(path('metronProfiles', uid)); assertCurrent(uid, version);
            if (!profile.exists() || !profile.data().sharing || profile.data().sourceId !== sourceId || !consent()) {
              write(consentKey(uid), '0'); state.deviceSharing = false; emit(); return;
            }
            tx.set(path('metronSummaries', uid), { ...summary, updatedAt: sdk.serverTimestamp() });
          });
          if (isCurrent(uid, version) && state.deviceSharing) lastPublished = signature;
        });
        succeeded = true;
      } finally {
        syncQueued = false;
        if (succeeded && isCurrent(uid, version) && state.deviceSharing) {
          try { if (summarySignature(summaryForDevice()) !== lastPublished) changed(); } catch (_) {}
        }
      }
    }
    async function ownInvites(uid) {
      const q = sdk.query(sdk.collection(db, 'metronInvites'), sdk.where('ownerId', '==', uid));
      return (await sdk.getDocsFromServer(q)).docs;
    }
    async function revokeInvites() {
      return action(async () => {
        const { uid, version } = requireUser();
        await enqueue(async () => {
          const docs = await ownInvites(uid); assertCurrent(uid, version);
          for (let i = 0; i < docs.length; i += 400) {
            const refs = docs.slice(i, i + 400);
            await sdk.runTransaction(db, async tx => { assertCurrent(uid, version); for (const doc of refs) tx.delete(doc.ref); });
          }
          message('Invitation links were revoked. Existing friendships stay connected.');
        });
      });
    }
    async function createInvite() {
      return action(async () => {
        const { uid, version } = requireUser();
        return enqueue(async () => {
          const previous = await ownInvites(uid); assertCurrent(uid, version);
          // A normal profile has one link. Bound rotation; cleanup can remove larger legacy sets.
          if (previous.length > 400) throw fault('metron/invite-limit', 'Revoke your existing invitation links before creating another.');
          const token = random();
          await sdk.runTransaction(db, async tx => {
            const profile = await tx.get(path('metronProfiles', uid)); assertCurrent(uid, version);
            if (!profile.exists()) throw fault('metron/profile', 'Refresh your Friends profile first.');
            for (const doc of previous) tx.delete(doc.ref);
            tx.set(path('metronInvites', token), {
              ownerId: uid, ownerName: profile.data().name, createdAt: sdk.serverTimestamp(),
              expiresAt: sdk.Timestamp.fromMillis(clock() + 7 * 86400000 - 60000)
            });
          });
          assertCurrent(uid, version);
          const url = new URL(options.baseURL); url.hash = 'friend=' + token; url.search = '';
          message('Invitation ready. It expires in 7 days; creating a new link revokes the old one.');
          return url.href;
        });
      });
    }
    async function requestFriend(token) {
      return action(async () => {
        const { uid, version } = requireUser();
        const invitation = await readInvitation(token, uid, version);
        if (invitation.ownerId === uid) throw fault('metron/self', 'This is your invitation. Send it to a friend.');
        return enqueue(async () => {
          await sdk.runTransaction(db, async tx => {
            const forward = path('metronConnections', uid + '~' + invitation.ownerId);
            const reverse = path('metronConnections', invitation.ownerId + '~' + uid);
            const [a, b, invite, profile] = await Promise.all([
              tx.get(forward), tx.get(reverse), tx.get(path('metronInvites', token)), tx.get(path('metronProfiles', uid))
            ]);
            assertCurrent(uid, version);
            if (a.exists() || b.exists()) throw fault('metron/connected', 'You already have a connection or pending request with this friend. Check your requests.');
            if (!invite.exists() || timestamp(invite.data().expiresAt) <= clock() || !profile.exists()) throw fault('metron/invite', 'That invitation is no longer available. Ask for a new link.');
            const target = invite.data();
            tx.set(forward, { fromUid: uid, toUid: target.ownerId, members: [uid, target.ownerId],
              fromName: profile.data().name, toName: target.ownerName, status: 'pending', inviteToken: token,
              createdAt: sdk.serverTimestamp(), updatedAt: sdk.serverTimestamp() });
          });
          assertCurrent(uid, version); pendingInvite = ''; state.invite = null; state.pendingInviteToken = '';
          message('Friend request sent. You will connect when your friend accepts.');
        });
      });
    }
    async function acceptFriend(id) {
      return action(async () => {
        const { uid, version } = requireUser();
        await enqueue(() => sdk.runTransaction(db, async tx => {
          const ref = path('metronConnections', id), doc = await tx.get(ref); assertCurrent(uid, version);
          if (!doc.exists() || doc.data().toUid !== uid || doc.data().status !== 'pending') throw fault('metron/request', 'This request is no longer waiting for your approval.');
          tx.update(ref, { status: 'accepted', updatedAt: sdk.serverTimestamp() });
        }));
        message('Friend added. Each of you chooses whether to share times.');
      });
    }
    async function removeFriend(id) {
      return action(async () => {
        const { uid, version } = requireUser();
        await enqueue(() => sdk.runTransaction(db, async tx => {
          const ref = path('metronConnections', id), doc = await tx.get(ref); assertCurrent(uid, version);
          if (!doc.exists()) return;
          if (!doc.data().members.includes(uid)) throw fault('metron/request', 'This connection does not belong to you.');
          tx.delete(ref);
        }));
        message('Connection removed. Shared times are no longer accessible through it.');
      });
    }
    async function deleteSharedData() {
      return action(async () => {
        const { uid, version } = requireUser();
        write(consentKey(uid), '0'); state.deviceSharing = false;
        await enqueue(async () => {
          await sdk.runTransaction(db, async tx => {
            // Remove the profile first so new requests/invites cannot appear
            // while the remaining connection documents are being removed.
            const ref = path('metronProfiles', uid); assertCurrent(uid, version);
            tx.delete(ref);
            tx.delete(path('metronSummaries', uid));
          });
          const [invites, connections] = await Promise.all([
            ownInvites(uid), sdk.getDocsFromServer(sdk.query(sdk.collection(db, 'metronConnections'), sdk.where('members', 'array-contains', uid)))
          ]);
          assertCurrent(uid, version);
          const docs = [...invites, ...connections.docs];
          for (let i = 0; i < docs.length; i += 400) {
            const chunk = docs.slice(i, i + 400);
            await sdk.runTransaction(db, async tx => { assertCurrent(uid, version); for (const doc of chunk) tx.delete(doc.ref); });
          }
          write(ENABLED, '0'); await sdk.signOut(auth);
          message('Friends data deleted. Your local planner is unchanged.');
        });
      });
    }
    async function refresh() {
      if (!bootPromise && !shouldResume() && state.phase === 'idle') return;
      if (!bootPromise) await init();
      if (authUser && (!profileReady || state.errorCode)) await userChanged(authUser);
      else if (authUser) { state.message = ''; state.errorCode = ''; emit(); }
      if (state.deviceSharing) { lastPublished = ''; await sync(); }
      attachFriends();
    }
    function shouldResume() { return read(ENABLED) === '1'; }
    function dispose() {
      disposing = true; generation++; stopUserWatchers(); authUnsubscribe?.(); listeners.clear();
    }
    return {
      init, signIn, signOut, setProfile, createInvite, revokeInvites, requestFriend, acceptFriend, removeFriend, deleteSharedData,
      refresh, changed, sync, snapshot, dispose, shouldResume, hasInvitation: () => !!pendingInvite,
      subscribe(fn) { listeners.add(fn); fn(snapshot()); return () => listeners.delete(fn); },
      setActive(value) { active = !!value; attachFriends(); },
      setVisible(value) { visible = !!value; attachFriends(); },
      clockChanged(day) { if (day !== lastDay) { lastDay = day; changed(); } }
    };
  }
  return { createController, errorMessage };
});
