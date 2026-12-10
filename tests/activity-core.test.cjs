'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const A=require('../static/activity-core.js');
const START=new Date('2026-12-09T12:00:00').getTime(),MINUTE=60000;
const segment=(overrides={})=>({id:'segment-1',runId:'run-1',date:'2026-12-09',blockId:'block-1',timerStartedAt:START,startedAt:START,deadline:START+MINUTE,endedAt:START+MINUTE,...overrides});
const history=(segments=[segment()],records=[])=>({v:1,epoch:'epoch-1',segments,records});
const app=(overrides={})=>({id:'record-1',segmentId:'segment-1',startedAt:START,endedAt:START+10000,kind:'app',appId:'com.example.Editor',label:'Editor',...overrides});

test('clips observations to exact saved timer boundaries and never counts an overlapping browser twice',()=>{
 const first=A.append(history(),[app({startedAt:START-1000,endedAt:START+40000})],START+2*MINUTE);
 const result=A.append(first.history,[app({label:'Changed duplicate'}),app({id:'overlap',startedAt:START+30000,endedAt:START+70000,kind:'site',appId:'com.google.Chrome',domain:'EXAMPLE.ORG'})],START+2*MINUTE);
 const report=A.report(result.history,{runId:'run-1'},START+2*MINUTE);
 assert.equal(result.accepted,2);
 assert.deepEqual(result.history.records.map(r=>[r.startedAt-START,r.endedAt-START]),[[0,40000],[40000,60000]]);
 assert.equal(report.totalMs,MINUTE);assert.equal(report.observedMs,MINUTE);assert.equal(report.unavailableMs,0);
 assert.deepEqual(report.rows,[{key:'app:com.example.Editor',label:'Editor',kind:'app',ms:40000},{key:'site:example.org',label:'example.org',kind:'site',ms:20000}]);
 assert.deepEqual(A.append(result.history,[app({startedAt:START-1000,endedAt:START+40000})],START+2*MINUTE).history,result.history);
});

test('uncovered intervals and explicit failures remain unavailable; inactivity is a separate observation',()=>{
 const {history:next}=A.append(history(),[
  app(),app({id:'idle',startedAt:START+20000,endedAt:START+30000,kind:'idle',domain:'private.example',label:'Secret title'}),
  app({id:'failed',startedAt:START+30000,endedAt:START+40000,kind:'unavailable'}),
  app({id:'excluded',startedAt:START+40000,endedAt:START+45000,kind:'excluded'}),
  app({id:'locked',startedAt:START+45000,endedAt:START+50000,kind:'locked'})
 ],START+MINUTE);
 const report=A.report(next,{},START+MINUTE),rows=new Map(report.rows.map(r=>[r.kind,r]));
 assert.equal(report.totalMs,MINUTE);assert.equal(report.observedMs,30000);assert.equal(report.unavailableMs,30000);
 assert.equal(rows.get('idle').label,'No input detected');assert.equal(rows.get('idle').ms,10000);
 assert.equal(report.rows.reduce((sum,row)=>sum+row.ms,0),report.totalMs);
 for(const r of next.records.filter(r=>r.kind!=='app'))assert.deepEqual(Object.keys(r).sort(),['endedAt','id','kind','segmentId','startedAt']);
});

test('rejects unknown segments, malformed timestamps and unsafe metadata rather than creating claims',()=>{
 const rejected=[
  app({id:'unknown',segmentId:'unknown'}),app({id:'fraction',endedAt:START+1.5}),app({id:'reverse',endedAt:START-1}),
  app({id:'future',endedAt:START+2*MINUTE+60001}),app({id:'bad id'}),app({id:'bad-app',appId:'file:///private.txt'}),
  app({id:'url',kind:'site',appId:'com.google.Chrome',domain:'https://example.org/private?q=secret'}),
  app({id:'path',kind:'site',appId:'com.google.Chrome',domain:'example.org/private'}),
  app({id:'port',kind:'site',appId:'com.google.Chrome',domain:'example.org:8443'}),
  app({id:'browser',kind:'site',appId:'com.other.Browser',domain:'example.org'}),app({id:'kind',kind:'window'})
 ];
 const result=A.append(history(),rejected,START+2*MINUTE);
 assert.equal(result.accepted,0);assert.equal(result.rejected,rejected.length);assert.deepEqual(result.history.records,[]);
 assert.equal(A.append(history(),new Array(A.MAX_BATCH+1).fill(app()),START+2*MINUTE).valid,false);
 assert.equal(A.hostname('a'.repeat(64)+'.example'),null);assert.equal(A.hostname('Example.org.'),'example.org');
 const allowed=A.append(history(),[app({appId:'_example.App'})],START+2*MINUTE);
 assert.equal(allowed.accepted,1);assert.equal(allowed.history.records[0].appId,'_example.App','workspace accepts the collector’s complete app identifier alphabet');
});

test('normalizes backups idempotently, bounds history and removes overlap and conflicting run identity',()=>{
 const source=history([
  segment(),segment({id:'overlapping',startedAt:START+30000}),
  segment({id:'other-block',blockId:'other',timerStartedAt:START+MINUTE,startedAt:START+MINUTE,deadline:START+2*MINUTE,endedAt:START+2*MINUTE})
 ],[app(),{...app(),id:'extra',windowTitle:'must not survive',url:'https://private.example/path'}]);
 const next=A.normalize(source,START+2*MINUTE);
 assert.deepEqual(next.segments.map(s=>s.id),['segment-1']);
 assert.deepEqual(A.normalize(next,START+2*MINUTE),next);
 assert.equal(JSON.stringify(next).includes('must not survive'),false);
 assert.deepEqual(A.normalize({v:99,epoch:'epoch-1',segments:source.segments},START,'new-epoch'),A.fresh('new-epoch'));
 const count=A.MAX_SEGMENTS+5,segments=[],records=[];
 for(let i=0;i<count;i++){
  segments.push(segment({id:'s-'+i,runId:'r-'+i,timerStartedAt:START+i*2,startedAt:START+i*2,deadline:START+i*2+1,endedAt:START+i*2+1}));
  records.push(app({id:'a-'+i,segmentId:'s-'+i,startedAt:START+i*2,endedAt:START+i*2+1}));
 }
 const bounded=A.normalize(history(segments,records),START+MINUTE);
 assert.equal(bounded.segments.length,A.MAX_SEGMENTS);assert.equal(bounded.records.length,A.MAX_RECORDS);
 assert.equal(A.report(bounded,{},START+MINUTE).totalMs,A.MAX_SEGMENTS);
 assert.deepEqual(A.normalize(source,START+A.RETENTION_MS+3*MINUTE).segments,[]);
});

test('reports actual local calendar intersections, including runs crossing midnight and daylight changes',()=>{
 const previousTZ=process.env.TZ;process.env.TZ='America/New_York';
 try{
  const start=new Date('2026-12-09T23:59:30').getTime(),end=start+2*MINUTE;
  const source=history([segment({timerStartedAt:start,startedAt:start,deadline:end,endedAt:end})],[app({startedAt:start,endedAt:end})]);
  assert.equal(A.report(source,{date:'2026-12-09'},end).totalMs,30000);
  assert.equal(A.report(source,{date:'2026-12-10'},end).totalMs,90000);
  assert.equal(A.report(source,{runId:'run-1'},end).totalMs,2*MINUTE);
  assert.equal(A.runs(source,'2026-12-10',end)[0].id,'run-1');
  const spring=A.dayBounds('2026-03-08'),autumn=A.dayBounds('2026-11-01');
  assert.equal(spring.end-spring.start,23*3600000);assert.equal(autumn.end-autumn.start,25*3600000);
  assert.equal(A.dayBounds('2026-02-30'),null);
 }finally{if(previousTZ===undefined)delete process.env.TZ;else process.env.TZ=previousTZ;}
});

test('live coverage stops at now or its natural deadline and preserves an unchanged timer when a new epoch begins',()=>{
 const timer={date:'2026-12-09',blockId:'block-1',startedAt:START,deadline:START+MINUTE};
 const next=A.startSegment(A.fresh('new-epoch'),segment({id:'after-clear',runId:'after-clear-run',startedAt:START+20000,endedAt:null}),START+20000);
 assert.equal(A.forTimer(next,timer).id,'after-clear');
 assert.equal(A.report(next,{},START+30000).totalMs,10000);
 assert.equal(A.report(next,{},START+2*MINUTE).totalMs,40000);
 const closed=A.closeSegment(next,timer,START+45000,START+45000);
 assert.equal(A.forTimer(closed,timer),null);assert.equal(A.report(closed,{},START+2*MINUTE).totalMs,25000);
 assert.deepEqual(timer,{date:'2026-12-09',blockId:'block-1',startedAt:START,deadline:START+MINUTE});
});
