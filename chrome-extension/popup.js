const URL='https://alkaiosx.github.io/metron/';
let tabId=null,timer=null;
const $=id=>document.getElementById(id);
async function find(){
 const tabs=await chrome.tabs.query({});
 return tabs.find(t=>t.url&&t.url.startsWith(URL)&&t.status==='complete')||
        tabs.find(t=>t.url&&t.url.startsWith(URL))||null;
}
function render(s){
 if(!s?.ok)return;
 $('connected').hidden=false;$('missing').hidden=true;
 $('block').textContent=s.title+(s.minutes?' · '+s.minutes:'');$('clock').textContent=s.digits;$('timerState').textContent=s.state;
 $('showup').textContent=s.showup;$('percent').textContent=s.percent;$('next').textContent=s.next?'Next · '+s.next:'';
 const n=Math.max(0,Math.min(100,parseFloat(s.percent)||0));$('fill').style.width=n+'%';
}
async function ask(type='state'){
 if(!tabId)return;
 try{render(await chrome.tabs.sendMessage(tabId,{source:'metron-mini',type}));}
 catch(e){$('missing').querySelector('p').textContent='Metron is open, but the widget bridge is not active. Reload the Metron tab once.';}
}
async function init(){
 const t=await find();if(!t)return;tabId=t.id;await ask();timer=setInterval(()=>ask(),1000);
}
$('toggle').addEventListener('click',()=>ask('toggle'));
$('finish').addEventListener('click',()=>ask('finish'));
$('open').addEventListener('click',async()=>{
 try{
  const existing=await find();
  if(existing){await chrome.tabs.update(existing.id,{active:true});if(existing.windowId!=null)await chrome.windows.update(existing.windowId,{focused:true});}
  else await chrome.tabs.create({url:URL,active:true});
  window.close();
 }catch(e){
  $('missing').querySelector('p').textContent='Chrome could not open Metron. Open '+URL+' manually, then reopen this widget.';
 }
});
window.addEventListener('unload',()=>clearInterval(timer));
init();