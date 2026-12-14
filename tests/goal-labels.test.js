'use strict';
// Local behavioural examples, not a model accuracy estimate.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { classify, stats } = require('../static/goal-labels.js');

function expectLabels(label, titles) {
  for (const text of titles) {
    const actual = classify(text);
    assert.equal(actual.label, label, JSON.stringify({text, actual}));
    if (label !== 'unknown') {
      assert.ok(actual.match.length > 0);
      assert.ok(Object.hasOwn(stats.byDomain, actual.domain));
    }
  }
}

test('Research, STEM and software titles can be in either language', () => {
  expectLabels('deep', [
    'Write paper', 'Writing a paper', 'Chapter 4', 'Revise the thesis', 'Systematic review',
    'Peer-review comments', 'Ph.D. research', 'Literature search', 'Grant proposal',
    'Experiment design', 'Methodology', 'Signal processing', 'Solve equations', 'STEM',
    'Numerical analysis', 'Finite-element analysis', 'Biomechanics', 'Mesh convergence',
    'Machine learning', 'Update Python code', 'C++', 'C#', 'Regression tests', 'Debug solver',
    'Ανάλυση δεδομένων', 'Πειραματικός σχεδιασμός', 'Μελέτη άρθρου', 'Συγγραφή διατριβής',
    'Απόδειξη θεωρήματος', 'Μαθηματικά', 'Σύγκλιση πλέγματος', 'Κώδικας', 'Προγραμματισμός',
    'Πεπερασμένα στοιχεία', 'Στατιστική ανάλυση', 'Φυσική', 'Βιολογία', 'Χημεία'
  ]);
});

test('Legal analysis and routine legal administration use different cues', () => {
  expectLabels('deep', [
    'Legal opinion', 'Administrative law', 'Case law', 'Review contracts',
    'Draft a contract', 'Prepare for trial', 'Civil procedure', 'Legal memorandum',
    'Υπόμνημα', 'Έρευνα νομολογίας', 'Προετοιμασία δίκης', 'Διοικητικό δίκαιο',
    'Σύνταξη αγωγής', 'Δικόγραφο', 'Νομική γνωμοδότηση', 'Έλεγχος σύμβασης'
  ]);
  expectLabels('shallow', [
    'Court filing', 'Schedule a hearing', 'Client call re contract', 'Sign a contract',
    'Πληρωμή παραβόλου', 'Κατάθεση αγωγής', 'Γραμματεία δικαστηρίου', 'Ραντεβού με πελάτη'
  ]);
});

test('Email, admin, finance, meetings and everyday errands', () => {
  expectLabels('shallow', [
    'Emails', 'e-mail', 'Write an email', 'Reply to messages', 'Inbox zero', 'Slack',
    'Schedule meeting', 'Stand-up', 'Book tickets', 'Organise files', 'Admin',
    'Timesheets', 'Upload documents', 'Pay bills', 'Invoices', 'Groceries', 'Laundry',
    'Απάντηση σε μέιλ', 'Διοικητικά', 'Γραφειοκρατία', 'Καταχώριση', 'Τακτοποίηση εγγράφων',
    'Εκτύπωση', 'Τηλεφωνήματα', 'Συνάντηση', 'Προγραμματισμός ημέρας', 'Εισερχόμενα',
    'Τιμολόγια', 'Ψώνια', 'Σούπερ μάρκετ', 'Πλυντήριο', 'Μαγείρεμα'
  ]);
});

test('A specific action takes precedence over an unrelated subject or broad verb', () => {
  expectLabels('shallow', [
    'Email professor about writing a paper', 'Email re thesis', 'Read emails',
    'Send a legal memorandum', 'Reply to the law team', 'Write an e-mail about research',
    'Format thesis', 'Research meeting', 'Update calendar for STEM workshop',
    'Στείλε email για τη διατριβή', 'Διάβασμα email', 'Σύνταξη email για αγωγή',
    'Τηλέφωνο για σύμβαση', 'Αποστολή δικογράφου', 'Προγραμματισμός ραντεβού'
  ]);
  expectLabels('deep', [
    'Write a paper on email', 'Draft a contract for a meeting', 'Analyse email data',
    'Debug email parser', 'Data cleaning', 'Prepare legal opinion for client call',
    'Σύνταξη υπομνήματος για συνάντηση', 'Ανάλυσε emails'
  ]);
});

test('Multiple distinct tasks with opposing labels ask the user to decide', () => {
  for (const title of [
    'Write paper + reply to email', 'Coding & admin', 'Legal research / invoicing',
    'Python, meeting', 'Research then phone call', 'Ασκήσεις και email',
    'Σύνταξη αγωγής • τηλεφωνήματα', 'Έρευνα\nπληρωμές', 'Εκτύπωση και coding'
  ]) {
    assert.deepEqual(classify(title), { label:'unknown', match:'', domain:'Mixed' }, title);
  }
  expectLabels('deep', ['Research and writing', 'Κώδικας και προσομοίωση', 'C++ / Python']);
  expectLabels('shallow', ['Read and reply to emails', 'Εκτύπωση & αποστολή', 'Email plus admin']);
});

test('Technical actions outrank routine subject words inside a longer title, in both directions', () => {
  expectLabels('deep', [
    'This afternoon — design an algorithm for grouping messages',
    'Sprint 4: train a neural network for email classification',
    'Σχεδιασμός αλγορίθμου για ταξινόμηση τιμολογίων',
    'Αύριο — ανάπτυξη μοντέλου για τα εισερχόμενα',
    'Εκπαίδευση νευρωνικού δικτύου', 'Εξαγωγή εξισώσεων',
    'Review a tenancy agreement', 'Μελέτη μισθωτηρίου'
  ]);
  expectLabels('shallow', [
    'Check messages about algorithm design', 'Print rental agreement',
    'Μετά τον καφέ — εκτύπωση μισθωτηρίου', 'Pay the utility bill'
  ]);
});

test('Ambiguous review and conflicting alternatives need a choice', () => {
  expectLabels('unknown', [
    'Review', 'Programming or admin', 'Νομική έρευνα ή έλεγχος εισερχομένων',
    'Κώδικας Ή μηνύματα'.normalize('NFD')
  ]);
  expectLabels('deep', ['Review code', 'Literature review', 'Code review or debugging']);
  expectLabels('shallow', ['Review invoices', 'Να σταλεί με email η διατριβή']);
});

test('Greek accents, case, sigma, decomposed Unicode, mixed languages and punctuation', () => {
  expectLabels('deep', [
    'ΣΥΓΓΡΑΦΗ PAPER', 'Γράψιμο paper', 'ΑΝΑΛΥΣΗ ΔΕΔΟΜΕΝΩΝ', 'ΔΕΔΟΜΈΝΑ: ΑΝΆΛΥΣΗ',
    'συγγραφη διπλωματικης', 'ΚΩΔΙΚΑΣ', 'κώδικασ', 'ΚΩΔΙΚΑΣ'.normalize('NFD'),
    'ΑνάΛΥΣΗ ΔΕΔΟΜΈΝΩΝ'.normalize('NFD'), '💡 Case_Law', 'finite–ELEMENT analysis'
  ]);
  expectLabels('shallow', [
    'ΑΠΑΝΤΗΣΗ ΣΕ EMAILS', 'ΜΕΪΛ', 'ΦΩΤΟΤΥΠΙΕΣ', 'E‑MAIL', '📨 (EMAILS!)',
    'ＳＬＡＣＫ', 'Τηλέφωνο για simulations', 'ΑΠΑΝΤΗΣΗ ΣΕ ΜΗΝΥΜΑΤΑ'.normalize('NFD')
  ]);
});

test('Substrings, identifiers, empty inputs and unfamiliar titles remain unclassified', () => {
  for (const input of [
    undefined,null,0,{},[],true,'','   ','✨','Tuesday','Project X','Task 42','να το κάνω',
    'lawmaker', 'embedded', 'myemail', 'codeword', 'mailbox2', 'schedulingtool',
    'researcher', 'physically', 'Pythonic', 'μηχανικός', 'προγραμματισμός2', '1κώδικας', 'C'
  ]) {
    assert.deepEqual(classify(input), { label:'unknown', match:'', domain:'' });
  }
});

test('The explanation uses only matching words and keeps their original spelling', () => {
  assert.deepEqual(classify('Today: Σύνταξη αγωγής (Δευτέρα)'), { label:'deep', domain:'Law', match:'Σύνταξη αγωγής' });
  assert.deepEqual(classify('📝  EMAIL re thesis'), { label:'shallow', domain:'Communication', match:'EMAIL' });
  assert.deepEqual(classify('Revisit <em>DATA_ANALYSIS</em>'), { label:'deep', domain:'Data analysis', match:'DATA ANALYSIS' });
  assert.deepEqual(classify('Follow-up'), {label:'shallow', domain:'Communication', match:'Follow up'});
  assert.equal(classify('x'.repeat(300)+' email').label, 'unknown');
});

test('The normalised dictionary is counted once per phrase across domains', () => {
  assert.ok(stats.total > 1000 && stats.english > 400 && stats.greek > 400);
  assert.equal(stats.total, stats.deep + stats.shallow);
  assert.equal(stats.total, stats.english + stats.greek + stats.mixed);
  assert.equal(stats.total, Object.values(stats.byDomain).reduce((a,b)=>a+b,0));
  assert.ok(Object.isFrozen(stats) && Object.isFrozen(stats.byDomain));
});

test('The standalone browser script classifies exactly as CommonJS with no browser services', () => {
  const script = fs.readFileSync(require.resolve('../static/goal-labels.js'),'utf8');
  assert.doesNotMatch(script, /<\/script/i);
  const scope = vm.createContext({}, {codeGeneration:{strings:false,wasm:false}});
  vm.runInContext(script, scope, {timeout:1500});
  assert.deepEqual(Object.keys(scope), ['MetronGoalLabels']);
  for (const text of ['Συγγραφή paper','e-mails','admin και έρευνα','λ']) {
    assert.deepEqual(JSON.parse(JSON.stringify(scope.MetronGoalLabels.classify(text))), classify(text));
  }
  assert.equal(scope.MetronGoalLabels.stats.total, stats.total);
});
