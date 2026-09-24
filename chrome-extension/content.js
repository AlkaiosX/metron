(()=>{'use strict';
function txt(id){return document.getElementById(id)?.textContent?.trim()||'';}
function visible(el){return !!el && !el.hidden && getComputedStyle(el).display!=='none';}
function summary(){
 const plan=[...document.querySelectorAll('#minimalPlan [role="listitem"],#minimalPlan > *')].filter(visible).map(x=>x.textContent.replace(/\s+/g,' ').trim()).filter(Boolean).slice(0,8);
 return {
  ok:true,title:txt('minimalBlockName')||txt('timerTitle')||'Metron',
  minutes:txt('minimalBlockMinutes'),digits:txt('minimalDigits')||txt('timerDigits')||'--:--',
  state:txt('minimalState')||txt('timerState')||'',
  showup:txt('minimalShowup')||txt('showingUpAmount')||'0m',
  focus:txt('minimalFocusHours')||'0',percent:txt('minimalPercent')||txt('timePercent')||'0%',
  next:plan[1]||plan[0]||''
 };
}
chrome.runtime.onMessage.addListener((m,_s,send)=>{
 if(!m||m.source!=='metron-mini')return;
 if(m.type==='state'){send(summary());return;}
 const map={toggle:'minimalToggle',finish:'minimalFinish',reset:'minimalReset'};
 const el=document.getElementById(map[m.type]);
 if(el){el.click();setTimeout(()=>send(summary()),60);return true;}
 send({ok:false,error:'Metron control is not available on this page.'});
});
})();