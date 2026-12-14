/* Password-protected Metron JSON, format 1. No persistence or external services. */
(function (root) {
  'use strict';
  const MAGIC = 'metron.encrypted-backup', MAX_DATA = 12 * 1024 * 1024;
  const MAX_FILE = 4 * Math.ceil((MAX_DATA + 16) / 3) + 1024;
  const header = Object.freeze({ format: MAGIC, version: 1, kdf: 'PBKDF2-SHA256', iterations: 600000, cipher: 'AES-256-GCM' });
  const encoder = () => new TextEncoder();
  const available = () => !!(root.crypto?.subtle && root.crypto?.getRandomValues &&
    root.TextEncoder && root.TextDecoder && root.btoa && root.atob);
  const unsupported = 'Encryption unavailable here. Use an up-to-date browser on HTTPS or a supported local copy.';
  const damaged = 'Unsupported or damaged encrypted backup. Keep the original file.';
  const cannotOpen = 'Could not unlock this backup. Check your password and the original file.';
  const tooLarge = 'The backup is too large (maximum 12 MB before encryption).';
  function passwordProblem(pass) {
    if (typeof pass !== 'string' || pass.length > 1024) return 'Use at most 1,024 characters.';
    if (!pass.trim() || Array.from(pass).length < 12) return 'Choose a password with at least 12 characters.';
    if (/[\r\n\uD800-\uDFFF]/u.test(pass)) return 'Use a single line of valid text.';
    return '';
  }
  function base64(bytes) {
    let binary = '';
    for (let i=0; i<bytes.length; i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
    return root.btoa(binary);
  }
  function bytes(s, min, max=min) {
    if (typeof s !== 'string' || s.length % 4 || s.length > 4*Math.ceil(max/3) ||
        s.length < 4*Math.ceil(min/3) || /[^A-Za-z0-9+/=]/.test(s)) throw Error(damaged);
    let binary;
    try { binary = root.atob(s); } catch { throw Error(damaged); }
    if (binary.length < min || binary.length > max || root.btoa(binary) !== s) throw Error(damaged);
    const out = new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++) out[i]=binary.charCodeAt(i);
    return out;
  }
  function encrypted(value) {
    return !!(value && typeof value === 'object' &&
      (Object.hasOwn(value,'format') || Object.hasOwn(value,'ciphertext')));
  }
  function parse(box) {
    if (!box || typeof box !== 'object' || Array.isArray(box) || Object.keys(box).length !== 8 ||
        Object.keys(header).some(k => !Object.hasOwn(box,k) || box[k] !== header[k]) ||
        ['salt','iv','ciphertext'].some(k=>!Object.hasOwn(box,k))) throw Error(damaged);
    return {salt:bytes(box.salt,16), iv:bytes(box.iv,12), ciphertext:bytes(box.ciphertext,17,MAX_DATA+16)};
  }
  async function derive(pass,salt,usage) {
    const err=passwordProblem(pass);
    if(err)throw Error(err);
    const data=encoder().encode(pass);
    let material;
    try { material=await root.crypto.subtle.importKey('raw',data,'PBKDF2',false,['deriveKey']); }
    finally { data.fill(0); }
    return root.crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:header.iterations,salt},
      material,{name:'AES-GCM',length:256},false,[usage]);
  }
  function params(iv) {
    return {name:'AES-GCM',iv,tagLength:128,additionalData:encoder().encode(JSON.stringify(header))};
  }
  async function seal(value,pass) {
    if(!available())throw Error(unsupported);
    const raw=JSON.stringify(value);
    if(typeof raw!=='string')throw Error('No workspace to export.');
    if(raw.length>MAX_DATA)throw Error(tooLarge);
    const data=encoder().encode(raw);
    try {
      if(data.length>MAX_DATA)throw Error(tooLarge);
      const salt=root.crypto.getRandomValues(new Uint8Array(16));
      const iv=root.crypto.getRandomValues(new Uint8Array(12));
      const key=await derive(pass,salt,'encrypt');
      const encrypted=await root.crypto.subtle.encrypt(params(iv),key,data);
      return {...header,salt:base64(salt),iv:base64(iv),ciphertext:base64(new Uint8Array(encrypted))};
    } finally { data.fill(0); }
  }
  async function open(box,pass) {
    if(!available())throw Error(unsupported);
    const {salt,iv,ciphertext}=parse(box);
    let clear;
    try {
      const key=await derive(pass,salt,'decrypt');
      clear=new Uint8Array(await root.crypto.subtle.decrypt(params(iv),key,ciphertext));
      return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(clear));
    } catch { throw Error(cannotOpen); }
    finally { clear?.fill(0); }
  }
  const api=Object.freeze({available,encrypted,seal,open,passwordProblem,unsupported,MAX_FILE,MAX_DATA});
  if (typeof module==='object' && module.exports) module.exports=api;
  else root.MetronBackupCrypto=api;
})(globalThis);
