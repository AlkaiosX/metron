'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test, describe, before, beforeEach, afterEach, after } = require('node:test');
const { initializeTestEnvironment } = require('@firebase/rules-unit-testing');
const firestore = require('firebase/firestore');
const { createController, errorMessage } = require('../static/friends.js');

test('Friends errors explain cancelled login, offline operation and service limits', () => {
  assert.match(errorMessage({ code: 'auth/popup-closed-by-user' }), /cancelled/i);
  assert.match(errorMessage({ code: 'auth/network-request-failed' }), /local planner still works/i);
  assert.match(errorMessage({ code: 'resource-exhausted' }), /local timer and plans still work/i);
  assert.equal(errorMessage({ code: 'metron/test', message: 'Specific detail' }), 'Specific detail');
});

const endpoint = process.env.FIRESTORE_EMULATOR_HOST;
if (endpoint && !/^(127\.0\.0\.1|localhost):[0-9]+$/.test(endpoint)) {
  throw new Error('Controller integration tests require a local Firestore emulator.');
}

describe('Friends controller with real Firestore rules and an Auth callback stub', {
  skip: !endpoint ? 'Run npm run test:rules for Firestore integration coverage.' : false
}, () => {
  let env;
  const clients = [];
  let nextToken = 1;
  firestore.setLogLevel('silent');

  function summary(focusMs = 1800000) {
    return {
      today: { date: '2026-12-06', focusMs, manualMs: 600000, entryMs: 120000 },
      week: { start: '2026-11-30', end: '2026-12-06', focusMs: focusMs * 2, manualMs: 600000, entryMs: 240000 },
      active: null,
      timezone: 'Europe/London'
    };
  }

  function storage() {
    const values = new Map();
    return { values, getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)) };
  }

  async function until(check, detail = 'listener state', timeout = 6000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      if (await check()) return;
      await new Promise(resolve => setTimeout(resolve, 15));
    }
    assert.fail('Timed out waiting for ' + (typeof detail === 'function' ? detail() : detail));
  }

  function client(uid, opts = {}) {
    const instance = env.authenticatedContext(uid).firestore();
    const auth = { currentUser: null };
    const callbacks = new Set();
    const timers = new Map();
    const persistent = opts.storage || storage();
    let currentSummary = opts.summary || summary();
    let online = true;
    let timerId = 0;
    let nextTransactionGate = null;
    const writes = [];
    let onProfile, delayedProfile;
    const sdk = {
      ...firestore,
      onSnapshot(ref, ...args) {
        if (ref.path === 'metronProfiles/' + uid) onProfile = args[1];
        return firestore.onSnapshot(ref, ...args);
      },
      async getDocFromServer(ref) {
        const doc = await firestore.getDocFromServer(ref);
        if (delayedProfile && ref.path === 'metronProfiles/' + uid) {
          const stale = delayedProfile;
          delayedProfile = null;
          onProfile(stale);
        }
        return doc;
      },
      getApps: () => [],
      initializeApp: () => ({ name: 'metron-friends' }),
      getAuth: () => auth,
      getFirestore: () => instance,
      browserLocalPersistence: 'local', inMemoryPersistence: 'memory',
      setPersistence: async () => {},
      onAuthStateChanged: (_auth, fn) => {
        callbacks.add(fn);
        queueMicrotask(() => { if (callbacks.has(fn)) fn(auth.currentUser); });
        return () => callbacks.delete(fn);
      },
      GoogleAuthProvider: class { setCustomParameters() {} },
      signInWithPopup: async () => {
        const user = { uid, displayName: opts.name || uid.toUpperCase() };
        auth.currentUser = user;
        for (const fn of callbacks) fn(user);
        return { user };
      },
      signOut: async () => {
        auth.currentUser = null;
        for (const fn of callbacks) fn(null);
      },
      runTransaction: async (db, update) => {
        if (nextTransactionGate) {
          const gate = nextTransactionGate; nextTransactionGate = null;
          gate.enter(); await gate.wait;
        }
        let attemptWrites = [];
        const result = await firestore.runTransaction(db, async tx => {
          attemptWrites = [];
          const proxy = {
            get: ref => tx.get(ref),
            set: (ref, ...args) => { attemptWrites.push({ path: ref.path, type: 'set' }); tx.set(ref, ...args); },
            update: (ref, ...args) => { attemptWrites.push({ path: ref.path, type: 'update' }); tx.update(ref, ...args); },
            delete: ref => { attemptWrites.push({ path: ref.path, type: 'delete' }); tx.delete(ref); }
          };
          return update(proxy);
        });
        writes.push(...attemptWrites);
        return result;
      }
    };
    const api = createController({
      config: { projectId: 'demo-metron-friends' },
      loadSdk: async () => sdk,
      storage: persistent,
      random: () => (nextToken++).toString(16).padStart(32, '0'),
      isOnline: () => online,
      getSummary: () => currentSummary,
      getName: () => opts.name || uid.toUpperCase(),
      baseURL: 'https://alkaiosx.github.io/metron/',
      // Background debounces are explicitly controlled; this is not a fake Firestore.
      setTimeout: fn => { timers.set(++timerId, fn); return timerId; },
      clearTimeout: id => timers.delete(id)
    });
    const result = {
      api, db: instance, writes, storage: persistent, timers,
      delayUntilProfileRead: doc => { delayedProfile = doc; },
      replayProfile: doc => onProfile(doc),
      summaryWrites: () => writes.filter(write => write.path === 'metronSummaries/' + uid && write.type === 'set').length,
      setSummary: data => { currentSummary = data; },
      setOnline: value => { online = value; },
      flushTimers: () => { const pending = [...timers.values()]; timers.clear(); for (const fn of pending) fn(); },
      holdNextTransaction: () => {
        let release, wasEntered = false;
        const wait = new Promise(resolve => { release = resolve; });
        nextTransactionGate = { enter: () => { wasEntered = true; }, wait };
        return { release, isEntered: () => wasEntered };
      }
    };
    clients.push(result);
    return result;
  }

  function tokenOf(url) { return new URLSearchParams(new URL(url).hash.slice(1)).get('friend'); }

  async function connect(alice, bob) {
    const link = await bob.api.createInvite();
    await alice.api.requestFriend(tokenOf(link));
    await until(() => bob.api.snapshot().connections.some(item => item.fromUid === 'alice'), 'Bob receives request');
    const pending = bob.api.snapshot().connections.find(item => item.fromUid === 'alice');
    assert.equal(pending.status, 'pending');
    await bob.api.acceptFriend(pending.id);
    await until(() => alice.api.snapshot().connections.some(item => item.status === 'accepted'), 'Alice receives acceptance');
    return pending.id;
  }

  before(async () => {
    const [host, port] = endpoint.split(':');
    env = await initializeTestEnvironment({
      projectId: 'demo-metron-friends',
      firestore: { host, port: Number(port), rules: readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8') }
    });
  });
  beforeEach(async () => { await env.clearFirestore(); });
  afterEach(() => { for (const current of clients.splice(0)) current.api.dispose(); });
  after(async () => { if (env) await env.cleanup(); });

  test('initial sign-in creates a non-sharing profile and never publishes time without opt-in', async () => {
    const alice = client('alice');
    await alice.api.signIn();
    assert.equal(alice.api.snapshot().phase, 'ready');
    assert.equal(alice.api.snapshot().profile.name, 'ALICE');
    assert.equal(alice.api.snapshot().profile.sharing, false);
    assert.equal(alice.api.snapshot().profile.sourceId, null);
    assert.equal(alice.api.snapshot().deviceSharing, false);
    assert.equal(alice.api.shouldResume(), true);
    alice.api.changed();
    await alice.api.sync();
    const saved = await firestore.getDocFromServer(firestore.doc(alice.db, 'metronSummaries', 'alice'));
    assert.equal(saved.exists(), false);
    assert.equal(alice.summaryWrites(), 0);
  });

  test('explicit opt-in shares exactly the summary, and unchanged sync does not rewrite it', async () => {
    const alice = client('alice');
    await alice.api.signIn();
    await alice.api.setProfile({ sharing: true });
    await until(() => alice.api.snapshot().ownSummary?.updatedAt > 0, 'server-backed own summary');
    assert.equal(alice.api.snapshot().deviceSharing, true, JSON.stringify(alice.api.snapshot()));
    const data = (await firestore.getDocFromServer(firestore.doc(alice.db, 'metronSummaries', 'alice'))).data();
    assert.deepEqual(Object.keys(data).sort(), ['active', 'sourceId', 'timezone', 'today', 'updatedAt', 'week']);
    assert.equal(data.today.focusMs, 1800000);
    assert.equal(alice.summaryWrites(), 1);
    await alice.api.sync();
    assert.equal(alice.summaryWrites(), 1, 'an unchanged summary must not consume another write');
    alice.setSummary(summary(2400000));
    await alice.api.sync();
    await until(() => alice.api.snapshot().ownSummary?.today.focusMs === 2400000, 'changed total');
    assert.equal(alice.summaryWrites(), 2);
  });

  test('an old profile during opt-in cannot cancel confirmed consent', async () => {
    const alice = client('alice');
    await alice.api.signIn();
    const ref = firestore.doc(alice.db, 'metronProfiles', 'alice');
    const before = await firestore.getDocFromServer(ref);
    assert.equal(before.data().sharing, false);
    alice.delayUntilProfileRead(before);
    await alice.api.setProfile({ sharing: true });
    assert.equal(alice.storage.getItem('metron.friends.share.alice'), '1');
    assert.equal(alice.api.snapshot().deviceSharing, true);
    alice.setSummary(summary(3000000));
    await alice.api.sync();
    const saved = await firestore.getDocFromServer(firestore.doc(alice.db, 'metronSummaries', 'alice'));
    assert.equal(saved.data().today.focusMs, 3000000);
  });

  test('late snapshots cannot undo a confirmed opt-in or opt-out', async () => {
    const alice = client('alice');
    await alice.api.signIn();
    const ref = firestore.doc(alice.db, 'metronProfiles', 'alice');
    const before = await firestore.getDocFromServer(ref);
    await alice.api.setProfile({ sharing: true });
    const enabled = await firestore.getDocFromServer(ref);
    alice.replayProfile(before);
    assert.equal(alice.api.snapshot().deviceSharing, true);
    assert.equal(alice.storage.getItem('metron.friends.share.alice'), '1');
    await alice.api.setProfile({ sharing: false });
    alice.replayProfile(enabled);
    assert.equal(alice.api.snapshot().profile.sharing, false);
    assert.equal(alice.storage.getItem('metron.friends.share.alice'), '0');
    assert.equal(alice.api.snapshot().deviceSharing, false);
    alice.setSummary(summary(4800000));
    await alice.api.sync();
    const saved = await firestore.getDocFromServer(firestore.doc(alice.db, 'metronSummaries', 'alice'));
    assert.equal(saved.exists(), false);
  });

  test('a friend invitation requires acceptance, then visible friend cards receive shared totals', async () => {
    const alice = client('alice'), bob = client('bob');
    await alice.api.signIn(); await bob.api.signIn();
    alice.api.setActive(true); bob.api.setActive(true);
    await alice.api.setProfile({ sharing: true });
    const link = await bob.api.createInvite();
    assert.match(link, /^https:\/\/alkaiosx\.github\.io\/metron\/#friend=[a-f0-9]{32}$/);
    await alice.api.requestFriend(tokenOf(link));
    await until(() => bob.api.snapshot().connections.length === 1, 'pending request');
    assert.equal(bob.api.snapshot().friends.length, 0);
    await bob.api.acceptFriend(bob.api.snapshot().connections[0].id);
    await until(() => bob.api.snapshot().friends[0]?.summary?.today.focusMs === 1800000, 'friend total');
    assert.equal(bob.api.snapshot().friends[0].name, 'ALICE');
    alice.setSummary(summary(3600000));
    await alice.api.sync();
    await until(() => bob.api.snapshot().friends[0]?.summary?.today.focusMs === 3600000, 'live updated summary');
    bob.api.setActive(false);
    assert.equal(bob.api.snapshot().friends.length, 0, 'leaving Friends unsubscribes friend data');
  });

  test('a time change during a slow upload is eventually published after that upload finishes', async () => {
    const alice = client('alice');
    await alice.api.signIn(); await alice.api.setProfile({ sharing: true });
    await until(() => alice.api.snapshot().ownSummary?.updatedAt > 0, 'initial summary');
    alice.setSummary(summary(2400000));
    const gate = alice.holdNextTransaction();
    const uploading = alice.api.sync();
    await until(gate.isEntered, () => 'slow transaction started: ' + JSON.stringify(alice.api.snapshot()));
    alice.setSummary(summary(3600000));
    alice.api.changed(); alice.flushTimers();
    gate.release(); await uploading;
    alice.flushTimers();
    await until(() => alice.api.snapshot().ownSummary?.today.focusMs === 3600000, 'newer total queued after slow write');
    const saved = (await firestore.getDocFromServer(firestore.doc(alice.db, 'metronSummaries', 'alice'))).data();
    assert.equal(saved.today.focusMs, 3600000);
  });

  test('opting out deletes the summary and clears it from a connected friend', async () => {
    const alice = client('alice'), bob = client('bob');
    await alice.api.signIn(); await bob.api.signIn();
    bob.api.setActive(true);
    await alice.api.setProfile({ sharing: true });
    await connect(alice, bob);
    await until(() => bob.api.snapshot().friends[0]?.summary, 'initial shared summary');
    await alice.api.setProfile({ sharing: false });
    await until(() => bob.api.snapshot().friends[0]?.sharing === false && bob.api.snapshot().friends[0]?.summary === null,
      () => 'opt-out reaches friend: ' + JSON.stringify(bob.api.snapshot()));
    assert.equal(alice.api.snapshot().deviceSharing, false);
    assert.equal((await firestore.getDocFromServer(firestore.doc(alice.db, 'metronSummaries', 'alice'))).exists(), false);
    const writes = alice.summaryWrites();
    alice.setSummary(summary(4800000)); await alice.api.sync();
    assert.equal(alice.summaryWrites(), writes);
    await alice.api.setProfile({ sharing: true });
    await until(() => bob.api.snapshot().friends[0]?.sharing === true && bob.api.snapshot().friends[0]?.summary?.today.focusMs === 4800000,
      () => 'sharing resumes after opt-in: ' + JSON.stringify(bob.api.snapshot()));
  });

  test('removing a friend removes the card and revokes subsequent reads', async () => {
    const alice = client('alice'), bob = client('bob');
    await alice.api.signIn(); await bob.api.signIn();
    bob.api.setActive(true);
    await alice.api.setProfile({ sharing: true });
    const id = await connect(alice, bob);
    await until(() => bob.api.snapshot().friends[0]?.summary, 'friend summary before removal');
    await alice.api.removeFriend(id);
    await until(() => bob.api.snapshot().connections.length === 0 && bob.api.snapshot().friends.length === 0, 'friend removal');
    await assert.rejects(firestore.getDocFromServer(firestore.doc(bob.db, 'metronSummaries', 'alice')), { code: 'permission-denied' });
  });

  test('choosing another device stops old-device uploads and preserves new-device totals', async () => {
    const first = client('alice'), second = client('alice', { summary: summary(4200000) });
    await first.api.signIn(); await second.api.signIn();
    await first.api.setProfile({ sharing: true });
    await until(() => first.api.snapshot().deviceSharing, 'first source selected');
    await second.api.setProfile({ sharing: true });
    await until(() => second.api.snapshot().deviceSharing && !first.api.snapshot().deviceSharing, 'source switch');
    first.setSummary(summary(6000000)); await first.api.sync();
    const saved = (await firestore.getDocFromServer(firestore.doc(second.db, 'metronSummaries', 'alice'))).data();
    assert.equal(saved.today.focusMs, 4200000);
    assert.equal(saved.sourceId, second.storage.getItem('metron.friends.device'));
    assert.equal(first.storage.getItem('metron.friends.share.alice'), '0');
  });

  test('invitation rotation revokes the old token, and explicit revocation removes the new token', async () => {
    const alice = client('alice'), bob = client('bob');
    await alice.api.signIn(); await bob.api.signIn();
    const oldToken = tokenOf(await bob.api.createInvite());
    const newToken = tokenOf(await bob.api.createInvite());
    assert.notEqual(oldToken, newToken);
    await assert.rejects(alice.api.requestFriend(oldToken), { code: 'metron/invite' });
    await bob.api.revokeInvites();
    await assert.rejects(alice.api.requestFriend(newToken), { code: 'metron/invite' });
  });

  test('deleting Friends data removes profile, totals, invites and connections, then signs out', async () => {
    const alice = client('alice'), bob = client('bob');
    await alice.api.signIn(); await bob.api.signIn();
    await alice.api.setProfile({ sharing: true });
    await connect(alice, bob);
    await alice.api.createInvite();
    alice.storage.setItem('metron.local.record', 'local workspace sentinel');
    await alice.api.deleteSharedData();
    await until(() => alice.api.snapshot().phase === 'signed-out', 'cleanup sign-out');
    assert.equal(alice.api.snapshot().user, null);
    assert.equal(alice.api.snapshot().profile, null);
    assert.equal(alice.api.snapshot().ownSummary, null);
    assert.equal(alice.api.shouldResume(), false);
    assert.equal(alice.storage.getItem('metron.local.record'), 'local workspace sentinel');
    await env.withSecurityRulesDisabled(async context => {
      const db = context.firestore();
      assert.equal((await firestore.getDoc(firestore.doc(db, 'metronProfiles', 'alice'))).exists(), false);
      assert.equal((await firestore.getDoc(firestore.doc(db, 'metronSummaries', 'alice'))).exists(), false);
      assert.equal((await firestore.getDocs(firestore.query(firestore.collection(db, 'metronInvites'), firestore.where('ownerId', '==', 'alice')))).size, 0);
      assert.equal((await firestore.getDocs(firestore.query(firestore.collection(db, 'metronConnections'), firestore.where('members', 'array-contains', 'alice')))).size, 0);
    });
  });

  test('sign-out clears user state and offline actions preserve the local workspace', async () => {
    const alice = client('alice');
    await alice.api.signIn(); await alice.api.setProfile({ sharing: true });
    await alice.api.signOut();
    const snapshot = alice.api.snapshot();
    assert.equal(snapshot.phase, 'signed-out');
    for (const field of ['user', 'profile', 'ownSummary', 'invite']) assert.equal(snapshot[field], null);
    assert.deepEqual(snapshot.connections, []); assert.deepEqual(snapshot.friends, []);
    assert.equal(snapshot.deviceSharing, false);
    assert.equal(alice.api.shouldResume(), false);
    alice.setOnline(false);
    await assert.rejects(alice.api.createInvite(), { code: 'metron/offline' });
  });
  test('a held old-device sync cannot replace the new source after a switch, even with late callbacks',async()=>{
    const old = client('alice'), next = client('alice',{summary:summary(4500000)});
    await old.api.signIn(); await next.api.signIn();
    await old.api.setProfile({sharing:true});
    const oldProfile = await firestore.getDocFromServer(firestore.doc(old.db,'metronProfiles','alice'));
    const before = old.summaryWrites();
    old.setSummary(summary(2900000));
    const gate = old.holdNextTransaction(), task = old.api.sync();
    try {
      await until(gate.isEntered,'old sync queued');
      await next.api.setProfile({sharing:true});
      await until(()=>!old.api.snapshot().deviceSharing && next.api.snapshot().deviceSharing,'device transition');
      old.replayProfile(oldProfile);
      next.replayProfile(oldProfile);
      assert.equal(old.api.snapshot().deviceSharing,false);
      assert.equal(next.api.snapshot().deviceSharing,true);
      assert.equal(old.storage.getItem('metron.friends.share.alice'),'0');
      assert.equal(next.storage.getItem('metron.friends.share.alice'),'1');
    } finally { gate.release(); await task; }
    assert.equal(old.summaryWrites(),before);
    const saved=(await firestore.getDocFromServer(firestore.doc(next.db,'metronSummaries','alice'))).data();
    assert.equal(saved.today.focusMs,4500000);
    assert.equal(saved.sourceId,next.storage.getItem('metron.friends.device'));
  });
  test('revocation queued behind slow sync withdraws consent before the blocked sync can write',async()=>{
    const alice = client('alice');
    await alice.api.signIn();
    await alice.api.setProfile({sharing:true});
    const before=alice.summaryWrites();
    alice.setSummary(summary(2950000));
    const gate=alice.holdNextTransaction(), task=alice.api.sync();
    let revoke;
    try {
      await until(gate.isEntered,'old sync queued');
      revoke=alice.api.setProfile({sharing:false});
      assert.equal(alice.storage.getItem('metron.friends.share.alice'),'0');
    } finally {gate.release(); await task; await revoke;}
    assert.equal(alice.summaryWrites(),before);
    assert.equal(alice.api.snapshot().deviceSharing,false);
    assert.equal((await firestore.getDocFromServer(firestore.doc(alice.db,'metronSummaries','alice'))).exists(),false);
  });
  test('an opt-out from another device cannot be undone by stale callbacks or pending sync',async()=>{
    const old=client('alice'), next=client('alice');
    await old.api.signIn(); await next.api.signIn();
    await old.api.setProfile({sharing:true});
    const oldProfile=await firestore.getDocFromServer(firestore.doc(old.db,'metronProfiles','alice'));
    const before=old.summaryWrites();
    old.setSummary(summary(3050000));
    const gate=old.holdNextTransaction(),task=old.api.sync();
    try {
      await until(gate.isEntered,'old sync queued');
      await next.api.setProfile({sharing:false});
      await until(()=>!old.api.snapshot().deviceSharing,'remote revoke');
      old.replayProfile(oldProfile);
      assert.equal(old.api.snapshot().deviceSharing,false);
      assert.equal(old.api.snapshot().profile.sharing,false);
    } finally {gate.release(); await task;}
    assert.equal(old.summaryWrites(),before);
    assert.equal((await firestore.getDocFromServer(firestore.doc(old.db,'metronSummaries','alice'))).exists(),false);
  });
});
