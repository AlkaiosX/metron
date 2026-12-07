'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const path=require('node:path');
const B=require('../static/break-time-core.js');
const date='2026-12-07',base=new Date(2026,11,7,10).getTime();
const block=(id,extra={})=>({id,type:'writing',minutes:50,remainingMs:3000000,trackedMs:0,done:false,startMinute:null,...extra});
const record=(token,blockId,durationMs=420000,placement='inside',extra={})=>({token,eventToken:'event-'+token,kind:'manual',startedAt:base,endedAt:base+durationMs,durationMs,blockId,placement,...extra});
function fixture(){
 const blocks=[block('focus',{trackedMs:1200000,remainingMs:1800000,lockedSlot:{start:540,end:590}}),block('rest',{type:'break',minutes:10,remainingMs:600000,startMinute:590}),block('next',{startMinute:600})];
 return {day:{blocks,breakLog:[]},slots:[{id:'focus',start:540,end:590,locked:true,anchored:false},{id:'rest',start:590,end:600,locked:false,anchored:true},{id:'next',start:600,end:650,locked:false,anchored:true}]};
}

test('break ledger validates local-day boundaries, recomputes duration and deduplicates without feedback retention',()=>{
 const midnight=new Date(2026,11,8).getTime(),start=new Date(2026,11,7,23,55).getTime();
 const valid=record('last','next',1,'before',{startedAt:start,endedAt:midnight,durationMs:999,note:'not schedule data'});
 const out=B.normalizeLog([valid,{...valid,endedAt:midnight-1},record('bad','','x'),{...valid,token:'wrong-day',startedAt:start-86400000},{...valid,token:'beyond',endedAt:midnight+1},{...valid,token:'future',startedAt:midnight,endedAt:midnight+1000}],date,midnight);
 assert.equal(out.length,1);assert.equal(out[0].durationMs,300000);assert.equal(out[0].endedAt,midnight);assert.equal('note' in out[0],false);
 assert.deepEqual(B.normalizeLog([valid],date,midnight+365*86400000),out,'schedule accounting has no feedback-retention cutoff');
 assert.deepEqual(B.normalizeLog([valid],date,start-120000),[],'future records are not manufactured');
 assert.equal(B.normalizeLog([{...valid,blockId:'<unsafe>'}],date,midnight)[0].blockId,'');
 assert.throws(()=>B.normalizeLog(Array(2001).fill(valid),date,midnight),/too many/);
});

test('interval splitting preserves exact milliseconds and assigns midnight to the prior final segment',()=>{
 const start=new Date(2026,11,7,23,59,59,500).getTime(),end=new Date(2026,11,8,0,0,1,125).getTime();
 const parts=B.splitInterval(start,end);
 assert.deepEqual(parts.map(p=>[p.date,p.durationMs]),[['2026-12-07',500],['2026-12-08',1125]]);
 assert.equal(parts.reduce((n,p)=>n+p.durationMs,0),end-start);assert.equal(parts[0].endedAt,parts[1].startedAt);
 assert.deepEqual(B.splitInterval(start,start),[]);
 assert.throws(()=>B.splitInterval(end,start),/Invalid/);
 assert.throws(()=>B.splitInterval(base,base+2001*86400000),/too many/);
});

test('local-day splitting respects both daylight-saving transitions',()=>{
 const modulePath=path.resolve(__dirname,'../static/break-time-core.js');
 const script=`const B=require(${JSON.stringify(modulePath)});const results=[[2026,2,29],[2026,9,25]].map(([y,m,d])=>{const start=new Date(y,m,d).getTime(),end=new Date(y,m,d+1).getTime();return B.splitInterval(start,end).map(p=>p.durationMs);});process.stdout.write(JSON.stringify(results));`;
 const out=JSON.parse(execFileSync(process.execPath,['-e',script],{env:{...process.env,TZ:'Europe/London'},encoding:'utf8'}));
 assert.deepEqual(out,[[23*3600000],[25*3600000]]);
});

test('an interrupted focus interval grows its schedule span and moves generated anchors without changing work',()=>{
 const input=fixture(),before=structuredClone(input),result=B.reflow({...input,records:[record('pause','focus')],workedIds:['focus']});
 assert.deepEqual(result.slots.map(s=>[s.start,s.end]),[[540,597],[597,607],[607,657]]);
 assert.equal(result.day.blocks[0].breakExtraMs,420000);assert.deepEqual(result.day.blocks[0].lockedSlot,{start:540,end:597});
 for(let i=0;i<before.day.blocks.length;i++)for(const key of ['minutes','remainingMs','trackedMs','done'])assert.equal(result.day.blocks[i][key],before.day.blocks[i][key]);
 assert.equal(result.day.blocks[1].startMinute,597);assert.equal(result.day.blocks[2].startMinute,607);
 assert.deepEqual(result.shiftedIds,['focus','rest','next']);assert.deepEqual(result.conflicts,[]);assert.equal(result.overflow,false);
 assert.deepEqual(input,before,'the projection never mutates its input');
});

test('scheduled-break extension adds to its default, and two30-second additions round once on that block',()=>{
 const input=fixture();input.day.blocks[1]={...input.day.blocks[1],done:true,remainingMs:0,trackedMs:600000,lockedSlot:{start:590,end:600}};
 const first=B.reflow({...input,records:[record('half-one','rest',30000,'inside',{kind:'extension'})],workedIds:['focus','rest']});
 const second=B.reflow({day:first.day,slots:first.slots,records:[record('half-two','rest',30000,'inside',{kind:'extension'})],workedIds:['focus','rest']});
 assert.equal(second.day.blocks[1].minutes,10);assert.equal(second.day.blocks[1].breakExtraMs,60000);assert.equal(second.day.blocks[1].trackedMs,600000);
 assert.deepEqual(second.slots.map(s=>[s.start,s.end]),[[540,590],[590,601],[601,651]]);
 const duplicate=B.reflow({day:second.day,slots:second.slots,records:[record('half-one','rest',30000,'inside',{kind:'extension'})]});
 assert.deepEqual(duplicate.day,second.day);assert.deepEqual(duplicate.slots,second.slots);assert.deepEqual(duplicate.shiftedIds,[]);
});

test('a pause before unstarted work moves it; a protected source records time without moving',()=>{
 const input=fixture(),r=record('before','rest',420000,'before');
 const moved=B.reflow({...input,records:[r]});
 assert.deepEqual(moved.slots.map(s=>[s.start,s.end]),[[540,590],[597,607],[607,657]]);assert.equal(moved.day.blocks[1].breakBeforeMs,420000);
 const protectedResult=B.reflow({...input,records:[r],fixedIds:['rest']});
 assert.deepEqual(protectedResult.slots,input.slots);assert.equal(protectedResult.day.blocks[1].breakBeforeMs,420000);assert.deepEqual(protectedResult.shiftedIds,[]);
});

test('locked, worked and pinned later blocks preserve anchors and stop delay propagation',()=>{
 for(const barrier of ['locked','worked','fixed']){
  const input=fixture();input.day.blocks.push(block('after',{startMinute:660}));input.slots.push({id:'after',start:660,end:710});
  const options=barrier==='fixed'?{fixedIds:['next']}:barrier==='worked'?{workedIds:['next']}:{};
  if(barrier==='locked')input.day.blocks[2].lockedSlot={start:600,end:650};
  const result=B.reflow({...input,...options,records:[record('pause-'+barrier,'focus')]});
  assert.deepEqual(result.slots.map(s=>[s.start,s.end]),[[540,597],[597,607],[600,650],[660,710]],barrier);
  assert.deepEqual(result.conflicts,[{key:'next|rest',a:'rest',b:'next',start:600,end:607}]);
 }
});

test('a source missing from this day records history without displacing an unrelated plan',()=>{
 const input=fixture(),result=B.reflow({...input,records:[record('old-day','missing')]});
 assert.equal(result.day.breakLog.length,1);assert.deepEqual(result.slots,input.slots);assert.deepEqual(result.day.blocks,input.day.blocks);
});

test('calendar overflow is bounded while exact duration is preserved and reported',()=>{
 const input={day:{blocks:[block('late',{lockedSlot:{start:20140,end:20515}}),block('later',{startMinute:20150})],breakLog:[]},slots:[{id:'late',start:20140,end:20515},{id:'later',start:20150,end:20200}]};
 const result=B.reflow({...input,records:[record('long','late',30*60000)]});
 assert.equal(result.overflow,true);assert.equal(result.day.blocks[0].breakExtraMs,30*60000);assert.equal(result.day.breakLog[0].durationMs,30*60000);
 assert.deepEqual(result.slots.map(s=>[s.start,s.end]),[[20140,20520],[20155,20205]]);
 for(const slot of result.slots){assert.ok(slot.start<20160);assert.ok(slot.end<=20520);}
});

test('record limits and malformed slots fail before modifying the caller',()=>{
 const input=fixture();input.day.breakLog=Array.from({length:2000},(_,i)=>record('existing-'+i,''));const before=structuredClone(input);
 assert.throws(()=>B.reflow({...input,records:[record('overflow','focus')]}),/limit/);assert.deepEqual(input,before);
 assert.throws(()=>B.reflow({...fixture(),records:[],slots:[{id:'focus',start:1.5,end:5}]}),/Invalid/);
 assert.throws(()=>B.reflow({...fixture(),records:[],slots:[]}),/missing/);
});
