/* Pure program accounting for confirmed breaks and extra work. Timer totals
   stay outside this module; each ledger keeps its own exact intervals. */
(function(root){
 'use strict';
 const MAX_RECORDS=2000,MAX_DAYS=2000,MINUTE=60000,MAX_START=20159,MAX_END=20520;
 const idOK=value=>typeof value==='string'&&/^[-\w]{1,100}$/.test(value);
 const stampOK=value=>Number.isSafeInteger(value)&&value>0&&Number.isFinite(new Date(value).getTime());
 const ms=value=>Number.isSafeInteger(value)&&value>=0?value:0;
 const dateKey=date=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
 function dayBounds(key){
  if(typeof key!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(key)||key<'1900-01-01'||key>'2200-12-31')return null;
  const [year,month,day]=key.split('-').map(Number),start=new Date(year,month-1,day),end=new Date(year,month-1,day+1);
  return dateKey(start)===key&&end>start?{start:start.getTime(),end:end.getTime()}:null;
 }
 function normalizedRecord(raw,now=Date.now()){
  if(!raw||!idOK(raw.token)||!idOK(raw.eventToken)||!['manual','extension'].includes(raw.kind)||!stampOK(raw.startedAt)||!stampOK(raw.endedAt)||raw.endedAt<=raw.startedAt||raw.startedAt>now+MINUTE||raw.endedAt>now+MINUTE||!['before','inside'].includes(raw.placement))return null;
  return {token:raw.token,eventToken:raw.eventToken,kind:raw.kind,startedAt:raw.startedAt,endedAt:raw.endedAt,durationMs:raw.endedAt-raw.startedAt,blockId:idOK(raw.blockId)?raw.blockId:'',placement:raw.placement};
 }
 function normalizeLog(raw,date,now=Date.now()){
  if(!Array.isArray(raw))return [];
  if(raw.length>MAX_RECORDS)throw Error('This day contains too many recorded breaks.');
  const bounds=dayBounds(date);if(!bounds)return [];
  const seen=new Set(),out=[];
  for(const item of raw){
   const record=normalizedRecord(item,now);
   if(!record||record.startedAt<bounds.start||record.startedAt>=bounds.end||record.endedAt>bounds.end||seen.has(record.token))continue;
   seen.add(record.token);out.push(record);
  }
  return out;
 }
 function normalizedWorkRecord(raw,now=Date.now()){
  if(!raw||!idOK(raw.eventToken)||!idOK(raw.sourceBlockId)||!idOK(raw.completionToken)||!dayBounds(raw.sourceDate)||!stampOK(raw.startedAt)||!stampOK(raw.endedAt)||raw.endedAt<=raw.startedAt||raw.startedAt>now+MINUTE||raw.endedAt>now+MINUTE)return null;
  const date=dateKey(new Date(raw.startedAt)),bounds=dayBounds(date),token=raw.eventToken+'-'+date,blockId=raw.sourceDate===date?raw.sourceBlockId:'';
  if(raw.sourceDate>date||!bounds||raw.endedAt>bounds.end||raw.token!==token||raw.blockId!==blockId)return null;
  return {token,eventToken:raw.eventToken,startedAt:raw.startedAt,endedAt:raw.endedAt,durationMs:raw.endedAt-raw.startedAt,sourceDate:raw.sourceDate,sourceBlockId:raw.sourceBlockId,completionToken:raw.completionToken,title:typeof raw.title==='string'?raw.title.trim().slice(0,120):'',blockId};
 }
 function normalizeWorkLog(raw,date,now=Date.now()){
  if(!Array.isArray(raw))return [];
  if(raw.length>MAX_RECORDS)throw Error('This day contains too many recorded work intervals.');
  const bounds=dayBounds(date);if(!bounds)return [];
  const seen=new Set(),out=[];
  for(const item of raw){
   const record=normalizedWorkRecord(item,now);
   if(!record||record.startedAt<bounds.start||record.startedAt>=bounds.end||record.endedAt>bounds.end||seen.has(record.eventToken))continue;
   seen.add(record.eventToken);out.push(record);
  }
  return out;
 }
 function splitInterval(startedAt,endedAt){
  if(!stampOK(startedAt)||!stampOK(endedAt)||endedAt<startedAt)throw Error('Invalid break interval.');
  const parts=[];let cursor=startedAt;
  while(cursor<endedAt){
   if(parts.length>=MAX_DAYS)throw Error('This break spans too many calendar days.');
   const date=new Date(cursor),next=new Date(date.getFullYear(),date.getMonth(),date.getDate()+1).getTime();
   if(!Number.isFinite(next)||next<=cursor)throw Error('Invalid local break boundary.');
   const end=Math.min(endedAt,next);
   parts.push({date:dateKey(date),startedAt:cursor,endedAt:end,durationMs:end-cursor});cursor=end;
  }
  return parts;
 }
 function reflowProgram({day,records,slots,fixedIds=[],workedIds=[]}={},work=false){
  const logField=work?'workLog':'breakLog',extraField=work?'workExtraMs':'breakExtraMs',beforeField=work?'workBeforeMs':'breakBeforeMs';
  if(!day||!Array.isArray(day.blocks)||!Array.isArray(slots)||!Array.isArray(records))throw Error('The break schedule could not be checked.');
  const next=structuredClone(day),outSlots=structuredClone(slots),blocks=next.blocks;
  if(!Array.isArray(next[logField]))next[logField]=[];
  if(next[logField].length>MAX_RECORDS)throw Error(work?'This day contains too many recorded work intervals.':'This day contains too many recorded breaks.');
  const byBlock=new Map(),bySlot=new Map(),fixed=new Set(fixedIds),worked=new Set(workedIds),changed=new Set();
  blocks.forEach((block,index)=>{if(!idOK(block.id)||byBlock.has(block.id))throw Error('Invalid schedule block.');byBlock.set(block.id,index);});
  for(const slot of outSlots){
   if(!slot||!byBlock.has(slot.id)||bySlot.has(slot.id)||!Number.isInteger(slot.start)||!Number.isInteger(slot.end)||slot.start<0||slot.start>MAX_START||slot.end<slot.start||slot.end>MAX_END)throw Error('Invalid calendar slot for break accounting.');
   bySlot.set(slot.id,slot);
  }
  if(byBlock.size!==bySlot.size)throw Error('The break schedule has missing slots.');
  const seen=new Set(next[logField].map(record=>record.token));let overflow=false;
  const protectedBlock=block=>fixed.has(block.id)||worked.has(block.id)||!!block.lockedSlot||block.done===true;
  const addMs=(old,amount)=>{const total=ms(old)+amount;if(!Number.isSafeInteger(total))throw Error('Recorded break time is too large.');return total;};
  function shift(block,delta){
   const slot=bySlot.get(block.id),fitting=Math.max(0,Math.min(delta,MAX_START-slot.start,MAX_END-slot.end));
   if(fitting<delta)overflow=true;
   if(fitting){slot.start+=fitting;slot.end+=fitting;slot.anchored=true;block.startMinute=slot.start;changed.add(block.id);}
  }
  for(const raw of records){
   // The caller normalizes calendar dates against its clock. Reflow is a pure
   // projection and must not consult the wall clock a second time.
   const record=(work?normalizedWorkRecord:normalizedRecord)(raw,Number.isSafeInteger(raw?.endedAt)?raw.endedAt:0);
   if(!record)throw Error(work?'Invalid recorded work interval.':'Invalid recorded break.');
   if(seen.has(record.token))continue;
   if(next[logField].length>=MAX_RECORDS)throw Error(work?'This day has reached its recorded-work limit.':'This day has reached its recorded-break limit.');
   seen.add(record.token);next[logField].push(record);
   const index=byBlock.get(record.blockId);if(index===undefined)continue;
   const source=blocks[index],slot=bySlot.get(source.id),inside=work||record.placement==='inside',field=inside?extraField:beforeField;
   const before=ms(source[field]),after=addMs(before,record.durationMs);
   const peer=inside?ms(source[work?'breakExtraMs':'workExtraMs']):0;
   source[field]=after;let delta=Math.ceil((after+peer)/MINUTE)-Math.ceil((before+peer)/MINUTE);
   if(inside){
    const fitting=Math.max(0,Math.min(delta,MAX_END-slot.end));if(fitting<delta)overflow=true;
    if(fitting){slot.end+=fitting;if(source.lockedSlot)source.lockedSlot.end=slot.end;changed.add(source.id);}
    delta=fitting;
   }else if(protectedBlock(source))delta=0;
   else shift(source,delta);
   for(let i=index+1;i<blocks.length&&delta;i++){
    if(protectedBlock(blocks[i])){delta=0;break;}
    shift(blocks[i],delta);
   }
  }
  const conflicts=[];
  for(let i=0;i<outSlots.length;i++)for(let j=i+1;j<outSlots.length;j++){
   const a=outSlots[i],b=outSlots[j],start=Math.max(a.start,b.start),end=Math.min(a.end,b.end);
   if(start<end)conflicts.push({key:[a.id,b.id].sort().join('|'),a:a.id,b:b.id,start,end});
  }
  return {day:next,slots:outSlots,shiftedIds:[...changed],conflicts,overflow};
 }
 const reflow=options=>reflowProgram(options,false),reflowWork=options=>reflowProgram(options,true);
 const api={MAX_RECORDS,MAX_DAYS,normalizeLog,normalizeWorkLog,splitInterval,reflow,reflowWork};
 root.MetronBreakTimeCore=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
