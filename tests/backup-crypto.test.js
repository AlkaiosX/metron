'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const crypto=require('node:crypto');
const C=require('../static/backup-crypto.js');
const pass='test only: μοναδική φράση 🔐';
const value={app:'thesisday',version:4,days:{'2026-12-14':{title:'Synthetic only',note:'Προσωπική σημείωση',startedAt:1700000000000}}};
const box=C.seal(value,pass);
test('Encrypted backup round-trips UTF-8 data and exposes only the published envelope',async()=>{
 const b=await box;
 assert.deepEqual(Object.keys(b).sort(),['cipher','ciphertext','format','iterations','iv','kdf','salt','version']);
 assert.ok(C.encrypted(b));assert.equal(C.encrypted(value),false);
 assert.equal(JSON.stringify(b).includes('Synthetic only'),false);
 assert.equal(JSON.stringify(b).includes(pass),false);
 assert.equal(JSON.stringify(b).includes('Προσωπική'),false);
 assert.deepEqual(await C.open(JSON.parse(JSON.stringify(b)),pass),value);
});
test('A second export of the same workspace and password has a fresh salt and IV',async()=>{
 const b=await box,c=await C.seal(value,pass);
 for(const key of ['salt','iv','ciphertext'])assert.notEqual(b[key],c[key]);
 assert.equal(Buffer.from(b.salt,'base64').length,16);
 assert.equal(Buffer.from(b.iv,'base64').length,12);
});
test('Independent Node crypto decrypts the specified PBKDF2/AES-GCM format',async()=>{
 const {format,version,kdf,iterations,cipher,salt,iv,ciphertext}=await box;
 assert.equal(iterations,600000);
 const key=crypto.pbkdf2Sync(pass,Buffer.from(salt,'base64'),600000,32,'sha256');
 const raw=Buffer.from(ciphertext,'base64'),dec=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(iv,'base64'));
 dec.setAAD(Buffer.from(JSON.stringify({format,version,kdf,iterations,cipher})));
 dec.setAuthTag(raw.subarray(-16));
 const actual=Buffer.concat([dec.update(raw.subarray(0,-16)),dec.final()]);
 assert.deepEqual(JSON.parse(actual.toString()),value);
});
test('Wrong password, changed salt, nonce and ciphertext do not produce any workspace',async()=>{
 const b=await box;
 await assert.rejects(C.open(b,pass+'!'),/Could not unlock/);
 for(const k of ['salt','iv','ciphertext']){
   const raw=Buffer.from(b[k],'base64');raw[raw.length-1]^=1;
   await assert.rejects(C.open({...b,[k]:raw.toString('base64')},pass),/Could not unlock/);
 }
});
test('The format and cost are fixed, malformed files fail before expensive work',async()=>{
 const b=await box;
 for(const patch of [{version:2},{kdf:'another'},{cipher:'none'},{format:'x'},{iterations:999999999},{iterations:1},{iterations:'600000'},
    {extra:'field'},{salt:123},{iv:'not base64'},{ciphertext:'AAA='},{ciphertext:'A'.repeat(C.MAX_FILE)}])
   await assert.rejects(C.open({...b,...patch},pass),/damaged/);
});
test('Reject empty, short, invalid and excessive passwords without truncation',async()=>{
 for(const bad of ['',null,'short','                ','only six 👋','\uD800'.repeat(12),'a'.repeat(1025)]){
   assert.ok(C.passwordProblem(bad));await assert.rejects(C.seal(value,bad));
 }
 assert.equal(C.passwordProblem('🪁'.repeat(12)),'');
});
test('Workspace size is bounded in bytes before encryption',async()=>{
 await assert.rejects(C.seal('α'.repeat(C.MAX_DATA/2),pass),/12 MB/);
});
test('Unavailability never produces unencrypted data',async()=>{
 const ctx=vm.createContext({},{codeGeneration:{strings:false,wasm:false}});
 vm.runInContext(fs.readFileSync(require.resolve('../static/backup-crypto.js'),'utf8'),ctx);
 assert.equal(ctx.MetronBackupCrypto.available(),false);
 await assert.rejects(ctx.MetronBackupCrypto.seal(value,pass),/unavailable/);
 await assert.rejects(ctx.MetronBackupCrypto.open(await box,pass),/unavailable/);
});
