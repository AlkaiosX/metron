'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const P=require('../static/pace-core.js');
test('untrusted settings have a fixed shape and bounded dates and ranges',()=>{
 const bad=JSON.parse('{"mode":"__proto__","habit":99999,"until":"2025-02-29","trials":{"constructor":{},"2026-12-07":{"title":"Trial","status":"unknown"}},"balanced":{"start":"09:00","end":"08:00"}}');
 const p=P.normalize(bad);
 assert.deepEqual(p,P.normalize());
 assert.deepEqual(P.goalPrefs({min:100,target:50,label:'<i>unknown</i>'}),{pace:{min:0,target:50,label:'auto'}});
 assert.deepEqual(P.goalPrefs({min:-1,target:NaN,label:{}}),{});
});
test('a Max-out deadline is inclusive and the Balanced window is restored unchanged',()=>{
 const data={mode:'max',until:'2027-01-03',balanced:{start:'10:15',end:'16:00'}};
 assert.equal(P.profile(data,'2027-01-03').mode,'max');
 assert.equal(P.profile(data,'2027-01-04').mode,'balanced');
 assert.deepEqual(P.profile(data,'2027-01-04').balanced,data.balanced);
 assert.equal(P.profile({mode:'max'},'2026-12-01').mode,'balanced');
});
test('same-day duplicates stay separate, cross-day matching normalises Unicode and case, latest step can be cleared',()=>{
 const task={id:'a',text:'Research Ύλη'}, other={id:'b',text:' Research   Ύλη '};
 const s={goals:[task],step:{id:'a',text:'Open the chart'}};
 const days={'2026-12-12':{priorities:[task,other],goalSessions:[s]}};
 assert.equal(P.nextStep(days,'2026-12-12',other),'');
 assert.equal(P.nextStep(days,'2026-12-13',other),'','two possible sources cannot identify a repeat');
 assert.equal(P.nextStep(days,'2026-12-12',task),'Open the chart','same day uses the ID');
 days['2026-12-12'].priorities=[task];
 assert.equal(P.nextStep(days,'2026-12-13',{id:'c',text:'research ύλη'.normalize('NFD')}),'Open the chart');
 days['2026-12-13']={priorities:[other,{...other,id:'c'}]};
 assert.equal(P.nextStep(days,'2026-12-13',other),'','a repeated name at destination is ambiguous');
 delete days['2026-12-13'];
 days['2026-12-12'].goalSessions.push({...s,step:{id:'a',text:''}});
 assert.equal(P.nextStep(days,'2026-12-13',other),'');
 assert.equal(P.nextStep(days,'2026-12-10',task),'');
});
test('only scheduled days can be missed, rest days and completion are independent of time',()=>{
 const keys=Array.from({length:7},(_,i)=>'2026-12-'+(14+i)), days={};
 for (const [i,n] of [5,15,0,0,2,0].entries()){
   const goal={id:'item'+i,text:'Draft',pace:{min:5,target:15},done:i===4};
   days[keys[i]]={priorities:[goal],goalSessions:[{goals:[{id:goal.id,ms:n*60000}]}],habit:{mode:i===3?'rest':'work'}};
 }
 const [row]=P.consistency(days,keys,keys[5]);
 assert.deepEqual(row.cells.map(c=>c?.status),['minimum','target','missed','rest','worked','planned',undefined]);
 assert.ok(row.cells[4].done);assert.equal(row.cells[1].done,false);
});
