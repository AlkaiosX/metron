/* Local activity observations describe prospective focus-timer intervals.
   This pure, bounded model never reads or changes credited workspace time. */
(function(root){
 'use strict';
 const VERSION=1,RETENTION_MS=30*86400000,MAX_SEGMENTS=10000,MAX_RECORDS=10000,MAX_BATCH=500,MAX_INTERVAL_MS=720*60000;
 const idOK=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
 const stampOK=value=>Number.isSafeInteger(value)&&value>0&&Number.isFinite(new Date(value).getTime());
 const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
 const dateKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
 function dayBounds(key){
  if(typeof key!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(key)||key<'1900-01-01'||key>'2200-12-31')return null;
  const [year,month,day]=key.split('-').map(Number),start=new Date(year,month-1,day),end=new Date(year,month-1,day+1);
  return dateKey(start)===key&&end>start?{start:start.getTime(),end:end.getTime()}:null;
 }
 function fresh(epoch){return {v:VERSION,epoch:idOK(epoch)?epoch:'activity-empty',segments:[],records:[]};}
 function hostname(value){
  if(typeof value!=='string'||value.length>254)return null;
  const domain=value.trim().toLowerCase().replace(/\.$/,'');
  if(!domain||domain.length>253||domain.split('.').some(part=>!part||part.length>63||!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(part)))return null;
  return domain;
 }
 function label(value,fallback){
  if(typeof value!=='string')return fallback.slice(0,80);
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,80).replace(/[\uD800-\uDBFF]$/,'')||fallback.slice(0,80);
 }
 function segment(raw,now){
  if(!object(raw)||!idOK(raw.id)||!idOK(raw.runId)||!idOK(raw.blockId)||!dayBounds(raw.date)||!stampOK(raw.startedAt)||!stampOK(raw.deadline)||raw.startedAt>now+60000||raw.deadline<=raw.startedAt)return null;
  const timerStartedAt=raw.timerStartedAt===undefined?raw.startedAt:raw.timerStartedAt;
  if(!stampOK(timerStartedAt)||timerStartedAt>raw.startedAt||raw.deadline-timerStartedAt>MAX_INTERVAL_MS)return null;
  const endedAt=raw.endedAt===null?null:stampOK(raw.endedAt)&&raw.endedAt>=raw.startedAt&&raw.endedAt<=raw.deadline&&raw.endedAt<=now+60000?raw.endedAt:undefined;
  if(endedAt===undefined||(endedAt??raw.deadline)<=now-RETENTION_MS)return null;
  return {id:raw.id,runId:raw.runId,date:raw.date,blockId:raw.blockId,timerStartedAt,startedAt:raw.startedAt,deadline:raw.deadline,endedAt};
 }
 function record(raw,segments,now){
  if(!object(raw)||!idOK(raw.id)||!idOK(raw.segmentId)||!stampOK(raw.startedAt)||!stampOK(raw.endedAt)||raw.endedAt<=raw.startedAt||raw.startedAt>now+60000||raw.endedAt>now+60000||raw.endedAt-raw.startedAt>MAX_INTERVAL_MS)return null;
  const parent=segments.get(raw.segmentId);if(!parent)return null;
  const startedAt=Math.max(raw.startedAt,parent.startedAt,now-RETENTION_MS),endedAt=Math.min(raw.endedAt,parent.endedAt??parent.deadline,parent.deadline,now);
  if(endedAt<=startedAt)return null;
  const out={id:raw.id,segmentId:parent.id,startedAt,endedAt,kind:raw.kind};
  if(raw.kind==='app'){
   if(typeof raw.appId!=='string'||!/^[A-Za-z0-9._-]{1,160}$/.test(raw.appId))return null;
   out.appId=raw.appId;out.label=label(raw.label,raw.appId);
  }else if(raw.kind==='site'){
   const domain=hostname(raw.domain);if(!domain||raw.appId!==undefined&&raw.appId!=='com.google.Chrome')return null;
   out.appId='com.google.Chrome';out.domain=domain;out.label=domain;
  }else if(!['idle','locked','unavailable','excluded'].includes(raw.kind))return null;
  return out;
 }
 function normalize(raw,now=Date.now(),epoch='activity-empty'){
  const out=fresh(object(raw)&&raw.v===VERSION&&idOK(raw.epoch)?raw.epoch:epoch);
  if(!object(raw)||raw.v!==VERSION||!idOK(raw.epoch))return out;
  const ids=new Set(),runs=new Map();let priorEnd=0;
  const candidates=(Array.isArray(raw.segments)?raw.segments.slice(-MAX_SEGMENTS*2):[]).map(item=>segment(item,now)).filter(Boolean).sort((a,b)=>a.startedAt-b.startedAt||a.id.localeCompare(b.id));
  for(const item of candidates){
   // A run has one immutable source block. Overlapping timer segments in a
   // malformed backup are discarded, never turned into extra focus time.
   const source=item.date+'|'+item.blockId;
   if(ids.has(item.id)||runs.has(item.runId)&&runs.get(item.runId)!==source||item.startedAt<priorEnd)continue;
   ids.add(item.id);runs.set(item.runId,source);out.segments.push(item);priorEnd=item.endedAt??item.deadline;
  }
  out.segments=out.segments.slice(-MAX_SEGMENTS);
  const bySegment=new Map(out.segments.map(item=>[item.id,item])),seen=new Set(),records=[];
  for(const item of Array.isArray(raw.records)?raw.records.slice(-MAX_RECORDS*2):[]){
   if(!object(item)||seen.has(item.id))continue;
   const next=record(item,bySegment,now);if(!next)continue;seen.add(next.id);records.push(next);
  }
  records.sort((a,b)=>a.startedAt-b.startedAt||a.id.localeCompare(b.id));
  const cursors=new Map();
  for(const item of records){
   // Earliest interval wins. A site and its browser application can therefore
   // never account for the same millisecond, including malformed/replayed input.
   const startedAt=Math.max(item.startedAt,cursors.get(item.segmentId)||0);
   if(item.endedAt<=startedAt)continue;
   out.records.push({...item,startedAt});cursors.set(item.segmentId,item.endedAt);
  }
  out.records=out.records.slice(-MAX_RECORDS);
  return out;
 }
 function forTimer(history,timer){
  if(!timer)return null;
  return (history?.segments||[]).find(item=>item.endedAt===null&&item.date===timer.date&&item.blockId===timer.blockId&&item.timerStartedAt===timer.startedAt&&item.deadline===timer.deadline)||null;
 }
 function startSegment(history,raw,now=Date.now()){
  const next=normalize(history,now),item=segment({...raw,endedAt:null},now);
  if(!item||next.segments.some(s=>s.id===item.id))return next;
  next.segments=next.segments.map(s=>s.endedAt===null?{...s,endedAt:Math.max(s.startedAt,Math.min(s.deadline,item.startedAt))}:s);
  next.segments.push(item);return normalize(next,now);
 }
 function closeSegment(history,timer,endedAt,now=Date.now()){
  const next=normalize(history,now),current=forTimer(next,timer);if(!current)return next;
  next.segments=next.segments.map(item=>item.id===current.id?{...item,endedAt:Math.max(item.startedAt,Math.min(item.deadline,endedAt,now))}:item);
  return normalize(next,now);
 }
 function append(history,raw,now=Date.now()){
  const next=normalize(history,now),bySegment=new Map(next.segments.map(item=>[item.id,item])),ids=new Set(next.records.map(item=>item.id));
  if(!Array.isArray(raw)||raw.length>MAX_BATCH)return {history:next,accepted:0,rejected:Array.isArray(raw)?raw.length:1,valid:false};
  let accepted=0,rejected=0;
  for(const item of raw){
   const value=record(item,bySegment,now);
   if(!value){rejected++;continue;}
   accepted++;
   if(ids.has(value.id))continue;
   ids.add(value.id);next.records.push(value);
  }
  return {history:normalize(next,now),accepted,rejected,valid:true};
 }
 function rowFor(item){
  if(item.kind==='app')return {key:'app:'+item.appId,label:item.label,kind:'app'};
  if(item.kind==='site')return {key:'site:'+item.domain,label:item.domain,kind:'site'};
  const labels={idle:'No input detected',locked:'Screen locked',excluded:'Excluded activity',unavailable:'Activity unavailable'};
  return {key:item.kind,label:labels[item.kind],kind:item.kind};
 }
 function report(history,{date,runId}={},now=Date.now()){
  const next=normalize(history,now),bounds=date===undefined?null:dayBounds(date),invalid=date!==undefined&&!bounds||runId!==undefined&&!idOK(runId);
  const out={v:VERSION,epoch:next.epoch,date:date??null,runId:runId??null,totalMs:0,observedMs:0,unavailableMs:0,rows:[],segmentCount:0,recordCount:0,startedAt:null,endedAt:null};
  if(invalid)return out;
  const ranges=new Map(),rows=new Map();
  const add=(description,ms)=>{if(ms<=0)return;const old=rows.get(description.key);if(old)old.ms+=ms;else rows.set(description.key,{...description,ms});};
  for(const item of next.segments){
   if(runId!==undefined&&item.runId!==runId)continue;
   const start=Math.max(item.startedAt,bounds?.start??0,now-RETENTION_MS),end=Math.min(item.endedAt??item.deadline,item.deadline,now,bounds?.end??Infinity);
   if(end<=start)continue;
   ranges.set(item.id,{start,end});out.totalMs+=end-start;out.segmentCount++;
   out.startedAt=out.startedAt===null?start:Math.min(out.startedAt,start);out.endedAt=out.endedAt===null?end:Math.max(out.endedAt,end);
  }
  for(const item of next.records){
   const range=ranges.get(item.segmentId);if(!range)continue;
   const ms=Math.max(0,Math.min(item.endedAt,range.end)-Math.max(item.startedAt,range.start));if(!ms)continue;
   out.recordCount++;
   if(item.kind!=='unavailable'){out.observedMs+=ms;add(rowFor(item),ms);}
  }
  out.unavailableMs=Math.max(0,out.totalMs-out.observedMs);
  add({key:'unavailable',label:'Activity unavailable',kind:'unavailable'},out.unavailableMs);
  out.rows=[...rows.values()].sort((a,b)=>b.ms-a.ms||a.key.localeCompare(b.key));
  return out;
 }
 function runs(history,date,now=Date.now()){
  const next=normalize(history,now),bounds=dayBounds(date);if(!bounds)return [];
  const byRun=new Map();
  for(const item of next.segments){
   const start=Math.max(item.startedAt,bounds.start,now-RETENTION_MS),end=Math.min(item.endedAt??item.deadline,item.deadline,bounds.end,now);if(end<=start)continue;
   const old=byRun.get(item.runId);
   if(old){old.totalMs+=end-start;old.startedAt=Math.min(old.startedAt,item.startedAt);}else byRun.set(item.runId,{id:item.runId,date:item.date,blockId:item.blockId,startedAt:item.startedAt,totalMs:end-start});
  }
  return [...byRun.values()].sort((a,b)=>b.startedAt-a.startedAt||a.id.localeCompare(b.id));
 }
 const api={VERSION,RETENTION_MS,MAX_SEGMENTS,MAX_RECORDS,MAX_BATCH,idOK,dayBounds,hostname,fresh,normalize,forTimer,startSegment,closeSegment,append,report,runs};
 root.MetronActivityCore=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
