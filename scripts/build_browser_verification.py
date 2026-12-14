"""Build the standalone, disposable QA copy. Production files are never written."""
import argparse
import re
from pathlib import Path
from build_offline import build

PRELUDE = r"""
(() => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(String(key)) ?? null,
    setItem: (key, value) => values.set(String(key), String(value)),
    removeItem: key => values.delete(String(key)),
    clear: () => values.clear(),
    key: index => [...values.keys()][index] ?? null,
    get length() { return values.size; }
  };
  Object.defineProperty(window, 'localStorage', {value: storage});
  const NativeDate = window.Date;
  // Local time, independent of the test runner's time zone and the moment it starts.
  let instant = new NativeDate(2026, 11, 14, 12, 0, 0).getTime();
  window.Date = class extends NativeDate {
    constructor(...args) { super(...(args.length ? args : [instant])); }
    static now() { return instant; }
  };
  window.metronQA = Object.freeze({
    isolated: window.localStorage === storage,
    lateEvening() { instant = new NativeDate(2026, 11, 14, 22, 1, 0).getTime(); }
  });
})();
"""
TESTS = r"""
addEventListener('load', async () => {
  const panel = document.createElement('section');
  panel.id = 'qaResults';
  panel.setAttribute('role','status');
  panel.style.cssText = 'position:fixed;inset:0;overflow:auto;z-index:2147483647;background:white;color:#1b3526;font:16px/1.6 system-ui;padding:24px;white-space:pre-line';
  document.body.appendChild(panel);
  const el = id => document.getElementById(id);
  const results = ['Metron · Quick Plan and privacy checks', 'Test clock only · 12:00 and 22:01 · Temporary data', ''];
  const draw = () => { panel.textContent = results.join('\n'); };
  const ok = (pass, label) => {
    results.push((pass ? 'PASS ' : 'FAIL ') + label);
    draw();
    if (!pass) throw Error(label);
  };
  const change = (id, value) => {
    el(id).value = value;
    for (const event of ['input','change']) el(id).dispatchEvent(new Event(event,{bubbles:true}));
  };
  const plans = () => JSON.parse(localStorage.getItem('metron.local.record') || 'null')?.data?.planner?.days?.['2026-12-14'] || [];
  const submit = async label => {
    const dialog = el('qpDialog');
    // Chrome queues the close event. Wait before opening the same dialog again.
    const closed = new Promise(resolve => dialog.addEventListener('close', resolve, {once:true}));
    el('qpApply').click();
    ok(!dialog.open, label);
    let timer;
    try {
      await Promise.race([closed, new Promise((_,reject) => {
        timer = setTimeout(() => reject(Error('Dialog close event timed out')), 5000);
      })]);
    } finally { clearTimeout(timer); }
  };
  try {
    ok(window.metronQA?.isolated, 'Temporary synthetic workspace');
    ok(window.MetronPortable && window.MetronQuickPlan && window.MetronBackupCrypto, 'App modules loaded');
    ok(el('backupEncrypt') && el('priorityLabel') && el('minimalGoalLabel'), 'Web edition controls');
    ok(MetronFriends.snapshot().phase === 'idle', 'Friends idle');
    ok(MetronBackupCrypto.available(), 'Web Crypto ready');
    const pass = crypto.randomUUID(), record = {title:'Synthetic sample only'};
    const box = await MetronBackupCrypto.seal(record, pass);
    ok((await MetronBackupCrypto.open(box, pass)).title === record.title, 'Encrypted backup round trip');
    let rejected = false;
    try { await MetronBackupCrypto.open(box, crypto.randomUUID()); } catch { rejected = true; }
    ok(rejected, 'Incorrect passphrase refused');

    const before = plans().length;
    el('qpSlow').click();
    ok(el('qpDialog').open, 'Quick Plan ready');
    el('qpPlacementAfter').click();
    change('qpSlowLong','1');
    ok(!el('qpForm').checkValidity(), 'Native invalid field');
    change('qpPreset','balanced');
    ok(el('qpSlowLong').disabled && el('qpForm').checkValidity(), 'Inactive field excluded');
    const preview = MetronQuickPlan.snapshot().preview;
    ok(!el('qpApply').disabled && preview?.activity?.duration === 120, 'Two hours fit before midnight');
    await submit('Submit the valid plan');
    const first = plans().at(-1);
    ok(plans().length === before + 1 && first?.rhythm?.id === 'balanced' &&
      first.duration === 120 && first.start === preview.activity.start, 'Exactly one balanced plan saved');

    metronQA.lateEvening();
    el('qpTwoHours').click();
    el('qpPlacementAfter').click();
    const placement = MetronQuickPlan.snapshot().preview?.placement;
    ok(el('qpDialog').open && el('qpForm').checkValidity() && el('qpApply').disabled &&
      placement?.largestGapMinutes === 119 && /midnight/.test(el('qpPreview').textContent),
      '22:01 blocks a two-hour plan');
    const raw = localStorage.getItem('metron.local.record');
    el('qpApply').click();
    ok(el('qpDialog').open && localStorage.getItem('metron.local.record') === raw, 'Blocked submission leaves data unchanged');
    el('qpShortBlock').click();
    ok(!el('qpApply').disabled && plans().length === before + 1, 'Shorter preview waits for confirmation');
    await submit('Submit the shorter block');
    const final = plans(), last = final.at(-1);
    ok(final.length === before + 2 && last?.start === 1321 && last.duration === 25 &&
      final.some(item => item.id === first.id && item.duration === 120), '22:01–22:26 saved once and earlier plan preserved');
    results.push('', 'Finished in browser');
    panel.dataset.result = 'passed';
  } catch (error) {
    panel.dataset.result = 'failed';
    const status = el('qpApply')?.disabled ? 'disabled' : 'enabled';
    results.push('Stopped: ' + error.message, 'Submit button: ' + status);
    for (const id of ['qpError', 'qpPreview']) {
      const label = el(id)?.textContent.trim();
      if (label) results.push(label.slice(0,200));
    }
  } finally {
    document.querySelectorAll('dialog[open]').forEach(x => x.close());
    draw();
  }
}, {once:true});
"""

def verification():
    src = build()
    policy = """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data: blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">"""
    assert src.count('<head>') == src.count('</body>') == 1
    page = src.replace('<head>', '<head>' + policy + '<script>' + PRELUDE + '</script>', 1)
    page = page.replace('</body>', '<script>' + TESTS + '</script></body>', 1)
    scripts = lambda text: re.findall(r'<script>(.*?)</script>', text, re.S)
    assert scripts(page)[1:-1] == scripts(src)
    return page

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    target = parser.parse_args().output
    if target.name != 'BrowserVerification.html':
        parser.error('Choose an output path ending in BrowserVerification.html.')
    target.write_text(verification(), encoding='utf-8')
