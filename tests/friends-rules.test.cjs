'use strict';

const { readFileSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { before, beforeEach, after, test } = require('node:test');
const { initializeTestEnvironment, assertFails, assertSucceeds } = require('@firebase/rules-unit-testing');
const { doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, query, where,
  writeBatch, serverTimestamp, Timestamp, setLogLevel } = require('firebase/firestore');

// Never fall back to production: these tests deliberately attack their own emulator data.
const endpoint = process.env.FIRESTORE_EMULATOR_HOST;
if (!endpoint || !/^(127\.0\.0\.1|localhost):[0-9]+$/.test(endpoint)) {
  throw new Error('Run through the local Firestore emulator (npm run test:rules).');
}
const [host, port] = endpoint.split(':');
const projectId = 'demo-metron-friends';
const TOKENS = {
  alice: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  bob: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  mallory: 'cccccccccccccccccccccccccccccccc'
};
const NAMES = { alice: 'Alice', bob: 'Bob', mallory: 'Mallory' };
const SOURCE = 'dddddddddddddddddddddddddddddddd';
const OTHER_SOURCE = 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
let env;
setLogLevel('silent');

function db(uid) {
  return uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore();
}

function profile(name, sharing = true, sourceId = SOURCE) {
  return { name, sharing, sourceId: sharing ? sourceId : null, updatedAt: serverTimestamp() };
}

function invitation(ownerId, overrides = {}) {
  return {
    ownerId, ownerName: NAMES[ownerId], createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + 3600000), ...overrides
  };
}

function connection(fromUid = 'alice', toUid = 'bob', overrides = {}) {
  return {
    fromUid, toUid, members: [fromUid, toUid],
    fromName: NAMES[fromUid], toName: NAMES[toUid],
    status: 'pending', inviteToken: TOKENS[toUid],
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...overrides
  };
}

function summary(overrides = {}) {
  return {
    today: { date: '2026-12-06', focusMs: 1800000, manualMs: 600000, entryMs: 120000 },
    week: { start: '2026-11-30', end: '2026-12-06', focusMs: 7200000, manualMs: 600000, entryMs: 240000 },
    active: null, timezone: 'Europe/London', sourceId: SOURCE, updatedAt: serverTimestamp(), ...overrides
  };
}

async function seed(pathname, data) {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), pathname), data);
  });
}

async function requestFriend(from = 'alice', to = 'bob') {
  await assertSucceeds(setDoc(doc(db(to), 'metronInvites', TOKENS[to]), invitation(to)));
  await assertSucceeds(setDoc(doc(db(from), 'metronConnections', `${from}~${to}`), connection(from, to)));
}

async function acceptFriend(from = 'alice', to = 'bob') {
  await requestFriend(from, to);
  await assertSucceeds(updateDoc(doc(db(to), 'metronConnections', `${from}~${to}`), {
    status: 'accepted', updatedAt: serverTimestamp()
  }));
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: {
      host, port: Number(port),
      rules: readFileSync(path.join(__dirname, '..', 'firestore.rules'), 'utf8')
    }
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const batch = writeBatch(context.firestore());
    for (const [uid, name] of Object.entries(NAMES)) {
      batch.set(doc(context.firestore(), 'metronProfiles', uid), profile(name));
    }
    await batch.commit();
  });
});

after(async () => { if (env) await env.cleanup(); });

test('unauthenticated clients cannot read or write any Metron collection', async () => {
  await requestFriend();
  await setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary());
  for (const pathname of [
    'metronProfiles/alice', `metronInvites/${TOKENS.bob}`,
    'metronConnections/alice~bob', 'metronSummaries/alice'
  ]) {
    await assertFails(getDoc(doc(db(), pathname)));
    await assertFails(setDoc(doc(db(), pathname), { injected: true }));
  }
});

test('a user creates and edits only their own bounded profile', async () => {
  await assertSucceeds(setDoc(doc(db('carol'), 'metronProfiles', 'carol'), profile('Carol', false)));
  await assertSucceeds(updateDoc(doc(db('carol'), 'metronProfiles', 'carol'), {
    name: 'C', updatedAt: serverTimestamp()
  }));
  await assertFails(setDoc(doc(db('mallory'), 'metronProfiles', 'alice'), profile('Mallory')));
  await assertFails(updateDoc(doc(db('alice'), 'metronProfiles', 'alice'), { email: 'private@example.com' }));
  await assertFails(setDoc(doc(db('alice'), 'metronProfiles', 'alice'), profile(' ')));
  await assertFails(setDoc(doc(db('alice'), 'metronProfiles', 'alice'), profile('x'.repeat(41))));
  await assertFails(setDoc(doc(db('alice'), 'metronProfiles', 'alice'), {
    ...profile('Alice'), updatedAt: Timestamp.fromMillis(1)
  }));
});

test('profiles cannot be enumerated, and strangers cannot get them', async () => {
  await assertSucceeds(getDoc(doc(db('alice'), 'metronProfiles', 'alice')));
  await assertFails(getDoc(doc(db('mallory'), 'metronProfiles', 'alice')));
  await assertFails(getDocs(collection(db('alice'), 'metronProfiles')));
  await assertFails(getDocs(query(collection(db('alice'), 'metronProfiles'), where('sharing', '==', true))));
});

test('invitation owner creates a scoped expiring token; a signed-in holder can preview it', async () => {
  await assertSucceeds(setDoc(doc(db('bob'), 'metronInvites', TOKENS.bob), invitation('bob')));
  const preview = await assertSucceeds(getDoc(doc(db('alice'), 'metronInvites', TOKENS.bob)));
  assert.equal(preview.data().ownerName, 'Bob');
  await assertFails(setDoc(doc(db('alice'), 'metronInvites', TOKENS.mallory), invitation('bob')));
  await assertFails(setDoc(doc(db('bob'), 'metronInvites', 'guessable'), invitation('bob')));
  await assertFails(setDoc(doc(db('alice'), 'metronInvites', TOKENS.alice), invitation('alice', { ownerName: 'Bob' })));
});

test('expired or overlong invitations cannot be created and expired links cannot be used', async () => {
  await assertFails(setDoc(doc(db('bob'), 'metronInvites', TOKENS.bob), invitation('bob', {
    expiresAt: Timestamp.fromMillis(Date.now() - 1000)
  })));
  await assertFails(setDoc(doc(db('bob'), 'metronInvites', TOKENS.bob), invitation('bob', {
    expiresAt: Timestamp.fromMillis(Date.now() + 8 * 86400000)
  })));
  await seed(`metronInvites/${TOKENS.bob}`, invitation('bob', {
    createdAt: Timestamp.fromMillis(Date.now() - 7200000),
    expiresAt: Timestamp.fromMillis(Date.now() - 3600000)
  }));
  await assertSucceeds(getDoc(doc(db('bob'), 'metronInvites', TOKENS.bob)));
  await assertFails(getDoc(doc(db('alice'), 'metronInvites', TOKENS.bob)));
  await assertFails(setDoc(doc(db('alice'), 'metronConnections', 'alice~bob'), connection()));
});

test('invitation enumeration, mutation and deletion by another user are denied', async () => {
  await setDoc(doc(db('bob'), 'metronInvites', TOKENS.bob), invitation('bob'));
  await assertFails(getDocs(collection(db('alice'), 'metronInvites')));
  await assertFails(getDocs(query(collection(db('alice'), 'metronInvites'), where('ownerId', '==', 'bob'))));
  const owned = await assertSucceeds(getDocs(query(collection(db('bob'), 'metronInvites'), where('ownerId', '==', 'bob'))));
  assert.equal(owned.size, 1);
  await assertFails(updateDoc(doc(db('bob'), 'metronInvites', TOKENS.bob), { ownerName: 'New name' }));
  await assertFails(deleteDoc(doc(db('alice'), 'metronInvites', TOKENS.bob)));
  await assertSucceeds(deleteDoc(doc(db('bob'), 'metronInvites', TOKENS.bob)));
  await assertFails(setDoc(doc(db('alice'), 'metronConnections', 'alice~bob'), connection()));
});

test('friend requests require a valid target invitation and cannot grant instant access', async () => {
  await assertFails(setDoc(doc(db('alice'), 'metronConnections', 'alice~bob'), connection()));
  await setDoc(doc(db('bob'), 'metronInvites', TOKENS.bob), invitation('bob'));
  await assertFails(setDoc(doc(db('alice'), 'metronConnections', 'alice~bob'), connection('alice', 'bob', { status: 'accepted' })));
  await assertSucceeds(setDoc(doc(db('alice'), 'metronConnections', 'alice~bob'), connection()));
  await setDoc(doc(db('bob'), 'metronSummaries', 'bob'), summary());
  await assertFails(getDoc(doc(db('alice'), 'metronProfiles', 'bob')));
  await assertFails(getDoc(doc(db('alice'), 'metronSummaries', 'bob')));
});

test('connection identity, member list, names and invite target cannot be forged', async () => {
  await setDoc(doc(db('bob'), 'metronInvites', TOKENS.bob), invitation('bob'));
  const invalid = [
    { fromUid: 'mallory' }, { toUid: 'mallory' }, { members: ['alice', 'mallory'] },
    { fromName: 'Bob' }, { toName: 'Alice' }, { privateNote: 'must stay local' },
    { inviteToken: TOKENS.mallory }, { createdAt: Timestamp.fromMillis(1) }
  ];
  for (const changes of invalid) {
    await assertFails(setDoc(doc(db('alice'), 'metronConnections', 'alice~bob'), connection('alice', 'bob', changes)));
  }
  await assertFails(setDoc(doc(db('mallory'), 'metronConnections', 'alice~bob'), connection()));
  await assertFails(setDoc(doc(db('alice'), 'metronConnections', 'unrelated-id'), connection()));
});

test('only the requested recipient can accept, and acceptance preserves all identity fields', async () => {
  await requestFriend();
  const accept = { status: 'accepted', updatedAt: serverTimestamp() };
  await assertFails(updateDoc(doc(db('alice'), 'metronConnections', 'alice~bob'), accept));
  await assertFails(updateDoc(doc(db('mallory'), 'metronConnections', 'alice~bob'), accept));
  await assertFails(updateDoc(doc(db('bob'), 'metronConnections', 'alice~bob'), { ...accept, fromUid: 'mallory' }));
  await assertFails(updateDoc(doc(db('bob'), 'metronConnections', 'alice~bob'), { ...accept, fromName: 'Mallory' }));
  await assertSucceeds(updateDoc(doc(db('bob'), 'metronConnections', 'alice~bob'), accept));
  await assertFails(updateDoc(doc(db('bob'), 'metronConnections', 'alice~bob'), {
    status: 'pending', updatedAt: serverTimestamp()
  }));
});

test('participants can get missing connection IDs and query only their own connections', async () => {
  const missing = await assertSucceeds(getDoc(doc(db('alice'), 'metronConnections', 'alice~bob')));
  assert.equal(missing.exists(), false);
  await assertSucceeds(getDoc(doc(db('bob'), 'metronConnections', 'alice~bob')));
  await assertFails(getDoc(doc(db('mallory'), 'metronConnections', 'alice~bob')));
  await requestFriend();
  const own = await assertSucceeds(getDocs(query(collection(db('alice'), 'metronConnections'), where('members', 'array-contains', 'alice'))));
  assert.equal(own.size, 1);
  await assertFails(getDocs(collection(db('alice'), 'metronConnections')));
  await assertFails(getDocs(query(collection(db('mallory'), 'metronConnections'), where('members', 'array-contains', 'alice'))));
});

test('reverse requests are denied while an existing request or friendship remains', async () => {
  await requestFriend();
  await setDoc(doc(db('alice'), 'metronInvites', TOKENS.alice), invitation('alice'));
  await assertFails(setDoc(doc(db('bob'), 'metronConnections', 'bob~alice'), connection('bob', 'alice')));
  await assertSucceeds(deleteDoc(doc(db('bob'), 'metronConnections', 'alice~bob')));
  await assertSucceeds(setDoc(doc(db('bob'), 'metronConnections', 'bob~alice'), connection('bob', 'alice')));
});

test('simultaneous reciprocal requests never duplicate a connection and a collision can retry', async () => {
  await setDoc(doc(db('alice'), 'metronInvites', TOKENS.alice), invitation('alice'));
  await setDoc(doc(db('bob'), 'metronInvites', TOKENS.bob), invitation('bob'));
  const attempts = await Promise.allSettled([
    setDoc(doc(db('alice'), 'metronConnections', 'alice~bob'), connection('alice', 'bob')),
    setDoc(doc(db('bob'), 'metronConnections', 'bob~alice'), connection('bob', 'alice'))
  ]);
  const succeeded = attempts.filter(result => result.status === 'fulfilled').length;
  assert.ok(succeeded <= 1, 'both reciprocal requests must not commit');
  // The emulator can reject both competing security-rule reads under contention.
  // Retry a single direction only after both requests have settled.
  if (succeeded === 0) {
    await assertSucceeds(setDoc(doc(db('alice'), 'metronConnections', 'alice~bob'), connection('alice', 'bob')));
  }
  const mine = await getDocs(query(collection(db('alice'), 'metronConnections'), where('members', 'array-contains', 'alice')));
  assert.equal(mine.size, 1);
});

test('accepted friendship exposes the chosen profile and summary, not lists or unrelated data', async () => {
  await acceptFriend();
  await setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary());
  await assertSucceeds(getDoc(doc(db('bob'), 'metronProfiles', 'alice')));
  await assertSucceeds(getDoc(doc(db('bob'), 'metronSummaries', 'alice')));
  await assertFails(getDoc(doc(db('mallory'), 'metronSummaries', 'alice')));
  await assertFails(getDocs(collection(db('bob'), 'metronSummaries')));
  await assertFails(getDocs(collection(db('bob'), 'metronProfiles')));
  await assertFails(setDoc(doc(db('alice'), 'workspaces', 'alice'), { notes: 'local only' }));
});

test('either friend can revoke access by deleting their connection', async () => {
  await acceptFriend();
  await setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary());
  await assertFails(deleteDoc(doc(db('mallory'), 'metronConnections', 'alice~bob')));
  await assertSucceeds(deleteDoc(doc(db('alice'), 'metronConnections', 'alice~bob')));
  await assertFails(getDoc(doc(db('bob'), 'metronProfiles', 'alice')));
  await assertFails(getDoc(doc(db('bob'), 'metronSummaries', 'alice')));
});

test('opting out immediately prevents friend summary reads and further uploads', async () => {
  await acceptFriend();
  await setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary());
  await assertSucceeds(updateDoc(doc(db('alice'), 'metronProfiles', 'alice'), {
    sharing: false, sourceId: null, updatedAt: serverTimestamp()
  }));
  await assertFails(getDoc(doc(db('bob'), 'metronSummaries', 'alice')));
  await assertFails(setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary()));
  await assertSucceeds(getDoc(doc(db('bob'), 'metronProfiles', 'alice')));
  await assertSucceeds(getDoc(doc(db('alice'), 'metronSummaries', 'alice')));
  await assertSucceeds(deleteDoc(doc(db('alice'), 'metronSummaries', 'alice')));
});

test('sharing opt-in and first upload work in one atomic batch', async () => {
  await updateDoc(doc(db('alice'), 'metronProfiles', 'alice'), { sharing: false, sourceId: null, updatedAt: serverTimestamp() });
  const alice = db('alice'), batch = writeBatch(alice);
  batch.update(doc(alice, 'metronProfiles', 'alice'), { sharing: true, sourceId: SOURCE, updatedAt: serverTimestamp() });
  batch.set(doc(alice, 'metronSummaries', 'alice'), summary());
  await assertSucceeds(batch.commit());
});

test('turning sharing off and uploading in the same batch is denied', async () => {
  const alice = db('alice'), batch = writeBatch(alice);
  batch.update(doc(alice, 'metronProfiles', 'alice'), { sharing: false, sourceId: null, updatedAt: serverTimestamp() });
  batch.set(doc(alice, 'metronSummaries', 'alice'), summary());
  await assertFails(batch.commit());
});

test('a user cannot write or delete another user summary', async () => {
  await setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary());
  await assertFails(setDoc(doc(db('bob'), 'metronSummaries', 'alice'), summary()));
  await assertFails(deleteDoc(doc(db('bob'), 'metronSummaries', 'alice')));
});

test('only the selected device can upload after a source switch', async () => {
  await assertSucceeds(setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary()));
  await assertSucceeds(updateDoc(doc(db('alice'), 'metronProfiles', 'alice'), {
    sourceId: OTHER_SOURCE, updatedAt: serverTimestamp()
  }));
  await assertFails(setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary()));
  await assertSucceeds(setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary({ sourceId: OTHER_SOURCE })));
});

test('sharing profiles require one valid source and opt-out requires clearing it', async () => {
  await assertFails(setDoc(doc(db('alice'), 'metronProfiles', 'alice'), profile('Alice', true, null)));
  await assertFails(setDoc(doc(db('alice'), 'metronProfiles', 'alice'), profile('Alice', true, 'short')));
  await assertFails(updateDoc(doc(db('alice'), 'metronProfiles', 'alice'), {
    sharing: false, updatedAt: serverTimestamp()
  }));
  await assertSucceeds(setDoc(doc(db('alice'), 'metronProfiles', 'alice'), profile('Alice', false)));
});

test('summary schema rejects unexpected personal fields and malformed totals', async () => {
  await assertSucceeds(setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary()));
  for (const value of [-1, 604800001, 0.5, '100', null, NaN, Infinity]) {
    const data = summary();
    data.today.focusMs = value;
    await assertFails(setDoc(doc(db('alice'), 'metronSummaries', 'alice'), data));
  }
  await assertFails(setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary({ notes: 'private' })));
  const nested = summary(); nested.week.task = 'private';
  await assertFails(setDoc(doc(db('alice'), 'metronSummaries', 'alice'), nested));
  const malformedDate = summary(); malformedDate.today.date = '2026-13-40';
  await assertFails(setDoc(doc(db('alice'), 'metronSummaries', 'alice'), malformedDate));
  await assertFails(setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary({ updatedAt: Timestamp.fromMillis(1) })));
});

test('active focus and entry clocks are bounded and contain no task details', async () => {
  const startedAt = Date.now() - 1000;
  const active = { date: '2026-12-06', startedAt, deadline: startedAt + 1500000, type: 'focus' };
  await assertSucceeds(setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary({ active })));
  await assertSucceeds(setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary({
    active: { ...active, deadline: startedAt + 120000, type: 'entry' }
  })));
  for (const bad of [
    { ...active, title: 'Private thesis task' },
    { ...active, deadline: startedAt },
    { ...active, deadline: startedAt + 43200001 },
    { ...active, type: 'entry', deadline: startedAt + 120001 },
    { ...active, startedAt: Date.now() + 3600000, deadline: Date.now() + 7200000 },
    { ...active, type: 'break' }
  ]) {
    await assertFails(setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary({ active: bad })));
  }
});

test('profile deletion revokes time access even before orphaned summaries are cleaned', async () => {
  await acceptFriend();
  await setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary());
  await assertFails(deleteDoc(doc(db('bob'), 'metronProfiles', 'alice')));
  await assertSucceeds(deleteDoc(doc(db('alice'), 'metronProfiles', 'alice')));
  await assertFails(getDoc(doc(db('bob'), 'metronSummaries', 'alice')));
  await assertFails(setDoc(doc(db('alice'), 'metronSummaries', 'alice'), summary()));
  await assertSucceeds(deleteDoc(doc(db('alice'), 'metronSummaries', 'alice')));
});
