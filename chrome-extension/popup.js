const URL='https://alkaiosx.github.io/metron/';
let tabId=null,timer=null;
async function find(){
 const tabs=await chrome.tabs.query({url:URL+'*'});return tabs.find(t=>t.status==='complete')||tabs[0]||null;
}
function render(s){
 if(!s?.ok)return;
 document.getElementById('connected').hidden=false;document.getElementById('missing').hidden=true;
 block.textContent=s.title+(s.minutes?' · '+s.minutes:'');clock.textContent=s.digits;timerState.textContent=s.state;
 showup.textContent=s.showup;percent.textContent=s.percent;next.textContent=s.next?'Next · '+s.next:'';
 const n=Math.max(0,Math.min(100,parseFloat(s.percent)||0));fill.style.width=n+'%';
}
async function ask(type='state'){
 if(!tabId)return;try{render(await chrome.tabs.sendMessage(tabId,{source:'metron-mini',type}));}catch(e){}
}
async function init(){
 const t=await find();if(!t)return;tabId=t.id;await ask();timer=setInterval(()=>ask(),1000);
}
toggle.addEventListener('click',()=>ask('toggle'));finish.addEventListener('click',()=>ask('finish'));
open.addEventListener('click',()=>chrome.tabs.create({url:URL}));
window.addEventListener('unload',()=>clearInterval(timer));init();