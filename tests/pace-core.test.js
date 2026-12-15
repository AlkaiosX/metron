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
test('carry uses calendar dates over a year boundary, respects skipped plans and never fills in the gap',()=>{
 const days={
  '2026-12-30':{goalCarry:true,priorities:[{id:'one',text:'Proof'},{id:'two',text:'Emails'}]},
  '2026-12-31':{priorities:[{id:'other',text:'emails',done:true},{id:'x',text:'Review'}]},
  '2027-01-02':{priorities:[{id:'new',text:'New task'}]}
 };
 let id=0;
 const original=structuredClone(days);
 const day=P.carryGoals(days,'2027-01-01',()=>String(++id));
 assert.deepEqual(day.priorities.map(g=>g.text),['Proof','Review']);
 assert.deepEqual(day.priorities.map(g=>g.origin),['2026-12-30:one','2026-12-31:x']);
 assert.deepEqual(days,original);
 days['2027-01-01']=day;
 assert.equal(P.carryGoals(days,'2027-01-01',()=>String(++id)),null);
 assert.equal(id,2);
});
test('carry validates links and does not import untrusted goal settings, notes or time',()=>{
 const date='2026-12-15';
 for(const raw of [null,12,'2026-02-29:id','2026-12-15:id','2026-12-16:id','2026-12-14:<b>',{},'2026-12-14:'+'x'.repeat(101)]){
  assert.deepEqual(P.goalOrigin(raw,date),{});
 }
 assert.deepEqual(P.goalOrigin('2026-12-14:ok-1',date),{origin:'2026-12-14:ok-1'});
 const source={id:'a',text:'__proto__',trackedMs:12,note:'private',pace:{target:10,min:10000,label:'bad'}};
 const update=P.carryGoals({'2026-12-14':{priorities:[source]}},date,()=>'new');
 assert.deepEqual(update.priorities,[{id:'new',origin:'2026-12-14:a',text:'__proto__',done:false,pace:{min:0,target:10,label:'auto'}}]);
});
test('legacy unique titles join across weeks, while archived confirmed shares survive and are counted once',()=>{
 const days={};
 function add(date,id,text,ms,origin){
  const g={id,text,origin};
  days[date]={priorities:[g],goalSessions:[{goals:[{...g,ms}]}]};
 }
 add('2026-08-03','a','Έρευνα  και μελέτη',1250);
 add('2026-08-12','b',' έρευνα και μελέτη'.normalize('NFD'),1500);
 add('2026-10-12','c','Thesis',1750,'2026-08-12:b');
 add('2026-11-02','d','Methods',2500,'2026-08-12:b');
 days['2026-11-02'].priorities=[];
 const before=structuredClone(days);
 for(const [key,ms] of [['2026-08-03',1250],['2026-10-12',1750],['2026-11-02',2500]]){
  const rows=P.consistency(days,[key],'2026-12-15');
  assert.equal(rows.length,1);assert.equal(rows[0].cells[0].ms,ms);
  assert.equal(rows[0].totalMs,7000);
 }
 assert.deepEqual(days,before);
});
test('a renamed carry keeps its own time when another goal reuses the old title in either order',()=>{
 const keys=['2026-12-14','2026-12-15'];
 const original={id:'x',text:'Write chapter'};
 const carried={id:'y',text:'Write chapter 2',origin:'2026-12-14:x'};
 const fresh={id:'z',text:'Write chapter'};
 for(const priorities of [[fresh,carried],[carried,fresh]]){
  const days={
   [keys[0]]:{priorities:[original],goalSessions:[{goals:[{...original,ms:1500000}]}]},
   [keys[1]]:{priorities,goalSessions:[{goals:[{...carried,ms:1200000}]}]}
  };
  const rows=P.consistency(days,keys,keys[1]);
  assert.equal(rows.length,2);
  assert.equal(rows.find(r=>r.cells[1].id==='y').totalMs,2700000);
  assert.equal(rows.find(r=>r.cells[1].id==='z').totalMs,0);
  days[keys[0]].goalSessions[0].step={id:'x',text:'Check Figure 4'};
  assert.equal(P.nextStep(days,keys[1],carried),'Check Figure 4');
  assert.equal(P.nextStep(days,keys[1],fresh),'');
 }
});
