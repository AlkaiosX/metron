(() => {
 'use strict';
 let promptEvent=null,offlineReady=false;
 async function register(){if(!('serviceWorker' in navigator)||location.protocol==='file:')return;try{await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});await navigator.serviceWorker.ready;offlineReady=true;}catch(_){} }
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEvent=e;});
 function open(){
  if(!document.getElementById('dmOfflineDialog'))document.body.insertAdjacentHTML('beforeend',`<dialog class="dm-dialog" id="dmOfflineDialog" aria-labelledby="dmOfflineTitle"><div class="dialog-header"><div><span class="eyebrow">LOCAL-FIRST</span><h2 id="dmOfflineTitle">Install Metron.</h2></div><button class="icon-btn" id="dmOfflineClose" aria-label="Close">×</button></div><div class="dialog-body"><p class="form-note">Metron stores your plans, notes, feedback and learning history in this browser. Optional Friends uses Google sign-in and Firebase to share your chosen name and recorded times. Friends needs an internet connection. <a href="./privacy.html" target="_blank" rel="noopener noreferrer">Privacy details</a></p><div class="dm-offline-status" id="dmOfflineStatus" role="status"></div><div class="dm-offline-actions"><button class="btn primary" id="dmInstall">Install Metron</button><button class="btn" id="dmPersistStorage">Request durable storage</button><button class="btn" id="dmExportOffline">Export backup</button></div><p class="form-note">Clearing site data removes local progress. Use Data & backup to move your workspace to another device. Installation requires HTTPS (GitHub Pages is sufficient); the standalone planner also works directly from disk.</p><p class="form-note" id="dmStorageMessage" role="status"></p></div><div class="dialog-footer"><button class="btn" id="dmOfflineDone">Done</button></div></dialog>`);
  const d=document.getElementById('dmOfflineDialog'), close=()=>d.close();
  document.getElementById('dmOfflineClose').onclick=close;document.getElementById('dmOfflineDone').onclick=close;
  document.getElementById('dmInstall').disabled=!promptEvent;document.getElementById('dmInstall').onclick=async()=>{if(!promptEvent)return;const p=promptEvent;promptEvent=null;await p.prompt();await p.userChoice;};
  document.getElementById('dmPersistStorage').onclick=async()=>{let ok=false;try{ok=await navigator.storage?.persist?.();}catch(_){}document.getElementById('dmStorageMessage').textContent=ok?'Persistent storage granted. Keep backups: clearing browser data can still remove local data.':'This browser did not grant persistent storage. Regular exports remain important.';};
  document.getElementById('dmExportOffline').onclick=()=>window.MetronBackupUI?.protect();
  document.getElementById('dmOfflineStatus').textContent=location.protocol==='file:'?'Standalone local edition. Your data stays in this browser.':offlineReady?'Offline app files are ready on this device.':'Open once online to prepare offline installation.';
  d.showModal();
 }
 window.MetronPWA={open};window.DaymarkPWA=window.MetronPWA;register();
})();
