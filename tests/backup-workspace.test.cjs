'use strict';
/* Synthetic workspaces, in-memory downloads and actual Web Crypto.
   These tests cover the app handlers and data, not a native file picker. */
const { webcrypto } = require('node:crypto');
const { TextEncoder, TextDecoder } = require('node:util');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, requestInterceptor, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const BASE = 'https://alkaiosx.github.io/metron/';
const ORIGIN = new URL(BASE).origin;
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const START = new Date('2026-12-09T12:00:00').getTime();
const plain = value => JSON.parse(JSON.stringify(value));
const turn = () => new Promise(resolve => setImmediate(resolve));

function localResources(requests, outside) {
  return { interceptors: [requestInterceptor(request => {
    const url = request.url;
    const parsed = new URL(url);
    if (parsed.origin !== ORIGIN || !parsed.pathname.startsWith('/metron/')) {
      outside.push({ kind: 'resource', url });
      throw new Error('Network access is forbidden in this regression fixture.');
    }
    const relative = decodeURIComponent(parsed.pathname.slice('/metron/'.length));
    const file = path.resolve(ROOT, relative);
    if (!file.startsWith(ROOT + path.sep)) throw new Error('Resource left the repository.');
    requests.push(relative);
    const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript'
      : file.endsWith('.jpeg') ? 'image/jpeg' : file.endsWith('.png') ? 'image/png' : 'application/octet-stream';
    return new Response(fs.readFileSync(file), { status: 200, headers: { 'content-type': type } });
  })] };
}

async function until(check, message) {
  const deadline = Date.now() + 5000;
  while (!check()) {
    if (Date.now() >= deadline) assert.fail(message);
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}



async function fixture(t, options = {}) {
  const requests = [], outside = [], errors = [], cssWarnings = [];
  const clock = { now: options.now ?? START };
  const storage = { fail: false };
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', error => {
    // CSS parsing is outside these behavioral checks; JS exceptions are always failures.
    if (error.type === 'css-parsing') cssWarnings.push(error.message);
    else errors.push(error.message);
  });
  const dom = new JSDOM(html, {
    url: BASE, runScripts: 'dangerously', pretendToBeVisual: true,
    resources: localResources(requests, outside), virtualConsole,
    beforeParse(window) {
      Object.defineProperty(window, 'crypto', {value: options.unavailable ? {getRandomValues:b=>webcrypto.getRandomValues(b)} : webcrypto, configurable:true});
      Object.assign(window,{TextEncoder,TextDecoder});
      window.structuredClone = value => structuredClone(value);
      const nativeSetItem = window.Storage.prototype.setItem;
      window.Storage.prototype.setItem = function (key, value) {
        if (storage.fail && key === 'metron.local.record') throw new window.DOMException('Test storage failure', 'QuotaExceededError');
        return nativeSetItem.call(this, key, value);
      };
      const NativeDate = window.Date;
      window.Date = class extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [clock.now])); }
        static now() { return clock.now; }
      };
      window.addEventListener('error', event => errors.push(event.error?.message || event.message));
      window.addEventListener('unhandledrejection', event => errors.push(String(event.reason)));
      window.matchMedia = query => ({ media: query, matches: false, onchange: null,
        addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } });
      window.scrollTo = () => {};
      window.HTMLElement.prototype.scrollIntoView = function () {};
      window.HTMLElement.prototype.scrollTo = function () {};
      window.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
      window.HTMLDialogElement.prototype.close = function () {
        if (!this.open) return;
        this.removeAttribute('open'); this.dispatchEvent(new window.Event('close'));
      };
      const rejectNetwork = (kind, url) => {
        outside.push({ kind, url: String(url) });
        return new Error('Network access is forbidden in this regression fixture.');
      };
      window.fetch = url => Promise.reject(rejectNetwork('fetch', url));
      window.XMLHttpRequest.prototype.open = function (method, url) { throw rejectNetwork('xhr', url); };
      window.WebSocket = class { constructor(url) { throw rejectNetwork('websocket', url); } };
      window.navigator.sendBeacon = url => { rejectNetwork('beacon', url); return false; };
      if (options.record) window.localStorage.setItem('metron.local.record', options.record);
    }
  });
  const w = dom.window, document = w.document;
  t.after(() => {
    w.close();
    assert.deepEqual(errors, [], 'no uncaught app errors or unimplemented platform calls');
    assert.deepEqual(outside, [], 'the local guest app made no network request');
  });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Local app did not finish loading.')), 5000);
    w.addEventListener('load', () => { clearTimeout(timeout); resolve(); }, { once: true });
  });
  await turn();
  assert.deepEqual(errors, [], 'all real scripts must initialize');
  assert.ok(w.MetronUX, 'the lazy Clarity script must finish loading');
  assert.ok(w.MetronCompletionFeedback, 'completion feedback must be loaded by the actual index');
  assert.ok(w.MetronGoals, 'goal planning must be loaded by the actual index');
  const files = [];
  w.URL.createObjectURL = blob => { files.push(blob);return 'blob:local-test'; };
  w.URL.revokeObjectURL = () => {};
  if (w.HTMLAnchorElement) w.HTMLAnchorElement.prototype.click = () => {};
  // Keep the mock independent of jsdom's Blob version.
  w.Blob = class {constructor(parts, opts){this.parts=parts;this.type=opts.type;} text(){return Promise.resolve(this.parts.join(''));}};
  w.eval("getDay().priorities=[{id:'p',text:'Exercise dataset 103',done:false}];save()");
  const q = selector => document.querySelector(selector);
  const click = selector => { const node = q(selector); assert.ok(node, selector); node.click(); };
  const input = (selector, value) => {
    const node = q(selector); assert.ok(node, selector); node.value = value;
    node.dispatchEvent(new w.Event('input', { bubbles: true }));
  };
  return { w, q, click, input, storage, files, clock, eval: source=>w.eval(source),
    record:()=>w.localStorage.getItem('metron.local.record') };
}
const password='Synthetic-2026-κιβώτιο';
function startImport(f,text,name='copy.metron.json'){
  f.w.__upload={files:[{size:new TextEncoder().encode(text).length,name,text:async()=>text}],value:name};
  const result=f.eval('importWorkspace({target:window.__upload})');
  return {result};
}
async function encrypt(f) {
  f.click('#backupEncrypt');f.input('#backupPassword',password);f.input('#backupConfirm',password);
  f.click('#backupSubmit');
  await until(()=>f.files.length===1,'one encrypted backup');
  assert.equal(f.q('#backupDialog').open,false);
  const text=await f.files[0].text();
  assert.ok(!text.includes('Exercise dataset'));assert.ok(!text.includes(password));
  assert.equal(JSON.parse(text).format,'metron.encrypted-backup');
  return text;
}
test('Plain JSON requires explicit confirmation, cancel never downloads',async t=>{
  const f=await fixture(t);f.click('#dataButton');f.click('#exportData');
  assert.equal(f.files.length,0);assert.match(f.q('#backupHelp').textContent,/readable/);
  f.click('#backupCancel');await turn();assert.equal(f.files.length,0);
  f.click('#exportData');f.click('#backupSubmit');
  await until(()=>f.files.length===1,'explicit plain download');
  assert.ok((await f.files[0].text()).includes('Exercise dataset'));
});
test('Mismatched passwords, dismissal and cancellation during encryption cannot release any file',async t=>{
  const f=await fixture(t);f.click('#dataButton');f.click('#backupEncrypt');
  f.input('#backupPassword',password);f.input('#backupConfirm',password+'!');
  f.click('#backupSubmit');assert.match(f.q('#backupError').textContent,/match/);
  f.click('#backupCancel');assert.equal(f.q('#backupPassword').value,'');
  f.click('#backupEncrypt');f.input('#backupPassword',password);f.input('#backupConfirm',password);
  f.click('#backupSubmit');f.click('#backupCancel');
  await new Promise(resolve=>setTimeout(resolve,300));
  assert.equal(f.files.length,0);assert.ok(!f.record().includes(password));
});
test('No crypto support leaves encryption blocked without changing to Plain JSON',async t=>{
  const f=await fixture(t,{unavailable:true});f.click('#dataButton');f.click('#backupEncrypt');
  assert.equal(f.q('#backupSubmit').disabled,true);assert.match(f.q('#backupError').textContent,/unavailable/);
  f.click('#backupCancel');await turn();assert.equal(f.files.length,0);
});
test('Wrong password leaves workspace untouched. Correct retry requires a second, explicit replacement confirmation',async t=>{
  const f=await fixture(t);f.click('#dataButton');
  const text=await encrypt(f);
  f.eval("getDay().priorities[0].text='Updated workspace';save()");
  const after=f.record(),attempt=startImport(f,text);
  await until(()=>f.q('#backupDialog').open,'unlock dialog');
  f.input('#backupPassword',password+'?');f.click('#backupSubmit');
  await until(()=>f.q('#backupError').textContent.length>0,'wrong password message');
  assert.equal(f.record(),after);assert.equal(f.q('#confirmDialog').open,false);
  f.input('#backupPassword',password);f.click('#backupSubmit');
  await until(()=>f.q('#confirmDialog').open,'replacement prompt');
  assert.equal(f.record(),after);assert.equal(f.q('#backupPassword').value,'');assert.equal(f.q('#backupConfirm').value,'');
  f.click('#confirmAccept');await attempt.result;
  assert.ok(f.record().includes('Exercise dataset'));assert.ok(!f.record().includes(password));
  assert.equal(f.w.__upload.value,'');
});
test('Unlock cancellation and a workspace change during import both preserve current work',async t=>{
  const f=await fixture(t);f.click('#dataButton');const text=await encrypt(f),before=f.record();
  const first=startImport(f,text);
  await until(()=>f.q('#backupDialog').open,'unlock');f.click('#backupCancel');await first.result;
  assert.equal(f.record(),before);
  const second=startImport(f,text);
  await until(()=>f.q('#backupDialog').open,'unlock');f.input('#backupPassword',password);f.click('#backupSubmit');
  f.eval("getDay().priorities[0].text='Newer edit';save()");
  await second.result;
  assert.ok(f.record().includes('Newer edit'));assert.equal(f.q('#confirmDialog').open,false);
});
test('A protected filename cannot silently restore a plaintext workspace',async t=>{
  const f=await fixture(t);const prev=f.record();
  await startImport(f,JSON.stringify(JSON.parse(prev).data)).result;
  assert.equal(f.record(),prev);assert.equal(f.q('#confirmDialog').open,false);
  assert.match(f.q('#toast').textContent,/not an encrypted/);
});
test('Alternative export shortcuts open the encryption dialog',async t=>{
  const f=await fixture(t);f.click('#cloudOpen');f.click('#cloudDownload');
  assert.equal(f.q('#backupDialog').open,true);f.click('#backupCancel');f.click('#cloudClose');
  f.w.MetronPWA.open();f.click('#dmExportOffline');assert.equal(f.q('#backupDialog').open,true);
  f.click('#backupCancel');assert.equal(f.files.length,0);
});
test('Damaged ciphertext cannot replace a workspace or change a stored backup',async t=>{
  const f=await fixture(t);f.click('#dataButton');const prev=f.record();
  const box=JSON.parse(await encrypt(f));
  box.ciphertext=(box.ciphertext[0]==='B'?'C':'B')+box.ciphertext.slice(1);
  const a=startImport(f,JSON.stringify(box));
  await until(()=>f.q('#backupDialog').open,'unlock');f.input('#backupPassword',password);f.click('#backupSubmit');
  await until(()=>f.q('#backupError').textContent.length>0,'altered ciphertext is rejected');
  assert.equal(f.record(),prev);assert.equal(f.q('#confirmDialog').open,false);
  f.click('#backupCancel');await a.result;assert.equal(f.files.length,1);
});
test('Restoring an encrypted backup respects cancellation at the replacement prompt',async t=>{
  const f=await fixture(t);f.click('#dataButton');
  const text=await encrypt(f);
  f.eval("getDay().priorities[0].text='Keep this work';save()");
  const prev=f.record(),attempt=startImport(f,text,'renamed.json');
  await until(()=>f.q('#backupDialog').open,'unlock');f.input('#backupPassword',password);f.click('#backupSubmit');
  await until(()=>f.q('#confirmDialog').open,'replacement prompt');
  f.click('#confirmCancel');await attempt.result;assert.equal(f.record(),prev);
});
test('The restore clock guard runs after decryption and keeps both workspaces intact',async t=>{
  const f=await fixture(t);f.click('#dataButton');
  const raw=f.eval('backupSnapshot()');
  raw.days['2026-12-09'].goalSessions=[{completedAt:START+60001}];
  const box=await f.w.MetronBackupCrypto.seal(raw,password);
  const before=f.record(),attempt=startImport(f,JSON.stringify(box));
  await until(()=>f.q('#backupDialog').open,'unlock');f.input('#backupPassword',password);f.click('#backupSubmit');
  await attempt.result;
  assert.equal(f.record(),before);assert.equal(f.q('#confirmDialog').open,false);
  assert.match(f.q('#toast').textContent,/device clocks/);
});
test('Damaged local storage needs a separate recovery warning before requesting any plaintext files',async t=>{
  const f=await fixture(t,{record:'incomplete fixture'});
  const before=f.record();f.click('#cloudOpen');f.click('#cloudRetry');
  assert.equal(f.q('#backupDialog').open,true);assert.match(f.q('#backupHelp').textContent,/unencrypted/);
  f.click('#backupCancel');await turn();
  assert.equal(f.files.length,0);assert.equal(f.record(),before);
});
