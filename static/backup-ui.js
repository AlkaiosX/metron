/* One local dialog. A cancelled or failed operation never submits a plaintext file. */
(function(){
 'use strict';
 const C=window.MetronBackupCrypto;
 const el=id=>document.getElementById(id);
 const existing=el('exportData'),row=existing.closest('.data-row');
 const actions=document.createElement('div');
 actions.className='backup-actions';
 actions.innerHTML='<button class="btn primary" type="button" id="backupEncrypt">Encrypt &amp; export</button>';
 row.classList.add('backup-row');
 row.querySelector('small').textContent='Protect your backup with a password. Timers are paused in the copy only.';
 row.appendChild(actions);
 existing.textContent='Plain JSON';
 existing.type='button';
 actions.appendChild(existing);
 el('importData').closest('.data-row').querySelector('small').textContent='Open encrypted or plain JSON. Confirm before replacing this workspace.';
 const d=document.createElement('dialog');
 d.id='backupDialog';
 d.setAttribute('aria-labelledby','backupHeading');
 d.setAttribute('aria-describedby','backupHelp');
 d.innerHTML=`
  <div class="modal-head"><h2 id="backupHeading">Encrypt backup</h2></div>
  <div class="modal-body">
   <p id="backupHelp"></p>
   <div id="backupFields">
    <label for="backupPassword">Password</label>
    <input id="backupPassword" type="password" autocomplete="off" spellcheck="false" autocapitalize="off" aria-describedby="backupHelp backupError">
    <div id="backupRepeat">
     <label for="backupConfirm">Confirm password</label>
     <input id="backupConfirm" type="password" autocomplete="off" spellcheck="false" autocapitalize="off" aria-describedby="backupError">
    </div>
   </div>
   <p id="backupError" role="alert"></p>
   <div class="backup-controls">
    <button class="btn" type="button" id="backupCancel">Cancel</button>
    <button class="btn primary" type="button" id="backupSubmit">Encrypt &amp; export</button>
   </div>
  </div>`;
 document.body.appendChild(d);
 const pass=el('backupPassword'),repeat=el('backupConfirm'),submit=el('backupSubmit'),
       error=el('backupError'),cancel=el('backupCancel');
 let job=null;
 const scrub=()=>{pass.value='';repeat.value='';};
 const outdated=()=>Error('The workspace changed. Close this dialog and try again.');
 function finish(value){
   const old=job;
   if(!old)return;
   job=null;
   scrub();
   error.textContent='';
   if(d.open)d.close();
   old.done(value);
 }
 function busy(on){
   const unavailable=job?.secret&&!C?.available();
   submit.disabled=pass.disabled=repeat.disabled=!!(on||unavailable);
   submit.textContent=on?(job.kind==='open'?'Unlocking…':'Encrypting…'):job.caption;
   submit.setAttribute('aria-busy',String(on));
 }
 function prompt(kind,input,filename){
   if(job||d.open)return Promise.resolve(null);
   const unlock=kind==='open', secret=kind==='seal'||unlock;
   const title=unlock?'Unlock backup':secret?'Encrypt backup':kind==='recovery'?'Export recovery files?':'Export without encryption?';
   const message=unlock?'Enter the password used to create this backup. You can review the replacement before anything changes.':
     secret?'Use at least 12 characters. Keep this password safe. Metron cannot reset it. Only the exported file is encrypted.':
     kind==='recovery'?'These recovery files contain unencrypted data. Anyone with access can read them. Save them only in a private location.':
     'This file includes goals, notes and activity records in readable text. Anyone with access can read them.';
   const caption=unlock?'Unlock':secret?'Encrypt & export':kind==='recovery'?'Export recovery files':'Export plain JSON';
   return new Promise(resolve=>{
     job={kind,input,filename,secret,caption,done:resolve};
     scrub();
     el('backupHeading').textContent=title;
     el('backupHelp').textContent=message;
     el('backupFields').hidden=!secret;
     el('backupRepeat').hidden=unlock;
     error.textContent=secret&&!C?.available()?(C?.unsupported||'Encryption unavailable. Reopen Metron and try again.'):'';
     busy(false);
     try {d.showModal();(secret&&!pass.disabled?pass:cancel).focus();}
     catch {finish(null);}
   });
 }
 function download(data,filename){
   const blob=new Blob([JSON.stringify(data)],{type:'application/json'});
   const url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download=filename;
   document.body.appendChild(a);
   try {a.click();} finally {a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
 }
 async function run(){
   const current=job;
   if(!current||submit.disabled)return;
   const {kind,input,filename}=current;
   if(!current.secret){finish(true);return;}
   if(kind==='seal'){
     const problem=C.passwordProblem(pass.value);
     if(problem){error.textContent=problem;pass.focus();return;}
     if(pass.value!==repeat.value){error.textContent='Passwords do not match.';repeat.value='';repeat.focus();return;}
   }
   if(!pass.value){error.textContent='Enter your password.';pass.focus();return;}
   busy(true);error.textContent='';
   try {
     const key=pass.value;
     scrub();
     if(kind==='open'){
       const unlocked=await C.open(input,key);
       if(job===current&&d.open)finish({data:unlocked});
     } else {
       const owner=state,snapshot=input();
       const box=await C.seal(snapshot,key);
       if(job!==current||!d.open)return;
       if(owner!==state)throw outdated();
       download(box,filename);
       finish(true);toast('Encrypted backup prepared. Keep your password safe.');
     }
   } catch(e) {
     if(job!==current||!d.open)return;
     busy(false);
     error.textContent=kind==='open'?'Could not unlock this backup. Check the password and file.':
       e?.message?.includes('12 MB')?'The backup exceeds 12 MB. No file was exported.':'Encryption or download failed. Close this dialog and try again.';
     pass.focus();
   }
 }
 cancel.addEventListener('click',()=>finish(null));
 d.addEventListener('cancel',e=>{e.preventDefault();finish(null);});
 d.addEventListener('close',()=>{if(!d.open)finish(null);});
 window.addEventListener('pagehide',()=>finish(null));
 submit.addEventListener('click',run);
 d.addEventListener('keydown',e=>{
   if(e.key==='Enter'&&(e.target===pass||e.target===repeat)&&!e.isComposing){
     e.preventDefault();
     if(job?.kind==='seal'&&e.target===pass)repeat.focus();else run();
   }
 });
 function protect(){
   return prompt('seal',backupSnapshot,'metron-backup-'+dateKey()+'.metron.json');
 }
 el('backupEncrypt').addEventListener('click',protect);
 window.MetronBackupUI=Object.freeze({
   protect,unlock:box=>prompt('open',box),
   plain:()=>prompt('plain'),recovery:()=>prompt('recovery'),
   busy:()=>!!job
 });
})();
