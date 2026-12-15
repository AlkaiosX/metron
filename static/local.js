/* Local-only adapter: no auth calls, cookies, analytics, or external requests. */
(function(){
 'use strict';
 window.MetronLocal=function(boot){
  const key='metron.local.record',legacyKey='daymark.local.record';
  try{if(!localStorage.getItem(key)&&localStorage.getItem(legacyKey))localStorage.setItem(key,localStorage.getItem(legacyKey));}catch(_){}let current=null,revision=0,hooks=null,ok=true,conflict=null,corrupt=null;
  function readRecord(){const raw=localStorage.getItem(key);if(!raw)return null;let r;try{r=JSON.parse(raw);if(!r||typeof r.data!=='object'||Array.isArray(r.data)||!Number.isInteger(r.revision)||r.revision<0)throw Error('Invalid local record');}catch(_){corrupt=raw;ok=false;return null;}return r;}
  try{const record=readRecord();if(record){current=record.data;revision=record.revision;}}catch(_){ok=false;}
  function status(){
   for(const id of ['saveStatus','cloudStatus']){const e=document.getElementById(id);if(!e)continue;const node=e.querySelector('.save-text');if(node)node.textContent=conflict?'Local edit conflict':ok?'Saved on this device':'Export a backup';e.dataset.state=ok&&!conflict?'saved':'warning';e.title='Local-only workspace. It does not sync to an account.';}
   const detail=document.getElementById('cloudDetails');if(detail)detail.textContent=corrupt!==null?'The previous local record is unreadable. It has NOT been overwritten. Export the damaged record and your current work before choosing to replace it.':conflict?'Another tab saved a different local workspace. Your current work is still in this tab. Export both copies before deciding which to keep.':ok?'This workspace is saved only on this device, not to an account. Export it before clearing browser data. Use Export backup to move your workspace to another device.':'Browser storage could not save your changes. Keep this tab open and export your work.';
  }
  function download(data,suffix){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='metron-'+suffix+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function show(){status();for(const id of ['cloudConflictActions','cloudRecovery','cloudReauth']){const x=document.getElementById(id);if(x)x.hidden=true;}const dialog=document.getElementById('cloudDialog');if(!dialog.open)dialog.showModal();}
  const maxHistoryDays=2000;
  function queue(data){
   // A write that cannot be reopened must not replace the last valid record.
   if(data?.days&&Object.keys(data.days).length>maxHistoryDays){ok=false;status();return;}
   if(ok&&JSON.stringify(data)===JSON.stringify(current)){status();return;}
   let saved;try{saved=readRecord();}catch(_){ok=false;}if(corrupt!==null){current=JSON.parse(JSON.stringify(data));status();return;}
   if(saved&&saved.revision!==revision&&JSON.stringify(saved.data)!==JSON.stringify(data)){current=JSON.parse(JSON.stringify(data));conflict=saved;show();return;}
   current=JSON.parse(JSON.stringify(data));if(conflict)return;
   try{const next=revision+1;localStorage.setItem(key,JSON.stringify({data:current,revision:next,updatedAt:Date.now()}));revision=next;ok=true;}catch(_){ok=false;}status();
  }
  function attach(cb){hooks=cb;
   const nameNote=document.getElementById('displayNameInput')?.nextElementSibling;if(nameNote?.classList.contains('form-note'))nameNote.textContent='Saved only in this device’s local workspace.';
   document.getElementById('cloudOpen').textContent='Local saving & recovery';
   for(const id of ['cloudOpen','cloudStatus'])document.getElementById(id)?.addEventListener('click',show);
   document.getElementById('cloudClose')?.addEventListener('click',()=>document.getElementById('cloudDialog').close());
   document.getElementById('cloudDownload')?.addEventListener('click',()=>window.MetronBackupUI?.protect());
   const retry=document.getElementById('cloudRetry');retry.textContent='Review / save locally';retry.addEventListener('click',async()=>{
    // Emergency recovery files can include unreadable raw data rather than
    // importable workspaces. Ask before requesting any plaintext download.
    if(corrupt!==null||conflict){
     const prior={corrupt,conflict,current};
     if(!await window.MetronBackupUI?.recovery())return;
     if(corrupt!==prior.corrupt||conflict!==prior.conflict||current!==prior.current){
      hooks?.notify('Workspace changed. Review recovery again.');return;
     }
    }
    if(corrupt!==null){download(corrupt,'damaged-record');download(current,'new-workspace');if(!confirm('Verify both recovery downloads first. Replace the unreadable local record with this workspace?'))return;localStorage.removeItem(key);corrupt=null;revision=0;}
    if(conflict){download(current,'this-tab');download(conflict.data,'other-tab');if(!confirm('Verify both recovery downloads first. Replace the local saved workspace with THIS tab’s version?'))return;revision=conflict.revision;conflict=null;}
    const data=current;current=null;queue(data);status();
   });
   for(const a of document.querySelectorAll('[data-cloud-leave],.cloud-account'))a.remove();
   window.addEventListener('storage',e=>{if(e.key!==key||!e.newValue)return;try{const r=JSON.parse(e.newValue);if(r.revision===revision)return;if(ok&&!conflict&&corrupt===null&&hooks.canApply()){const v=hooks.apply(r.data);current=JSON.parse(JSON.stringify(v));revision=r.revision;conflict=null;}else{conflict=r;hooks.notify('Another tab changed the local workspace. Open save status to review.');}status();}catch(_){}});
   window.addEventListener('beforeunload',e=>{if(!ok||conflict||corrupt!==null){e.preventDefault();e.returnValue='';}});
   status();
  }
  return {user:boot.user,maxHistoryDays,initialData:current,queue,attach,status,download,flush:async()=>ok&&!conflict,poll:async()=>{},get cacheOK(){return ok;},get pending(){return !ok||!!conflict;},get locked(){return false;},local:true};
 };
})();
