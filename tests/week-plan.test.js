'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const createPlanner = require('../static/week-plan.js');
const core = require('../static/metron-core.js');
const breakTime = require('../static/break-time-core.js');
const source = '2026-03-26', fri = '2026-03-27', mon = '2026-03-30', tue = '2026-03-31';
const opts = {source,from:fri,to:tue,weekdays:[1,2,3,4,5],withGoals:true,mode:'copy'};
const next = (key,n) => {
  const d = new Date(key+'T12:00:00');
  d.setDate(d.getDate()+n);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
};

function fixture() {
  let seq = 0;
  const id = () => 'id-'+ ++seq;
  const newDay = (_,blocks) => ({timelineStart:'09:00',blocks,priorities:[],goalSessions:[],habit:{}});
  const newBlock = ({title,minutes,type}) => ({id:id(),title,minutes,type,done:false,trackedMs:0,remainingMs:minutes*60000});
  const day = newDay(null,[{...newBlock({title:'Draft',minutes:25,type:'writing'}),startMinute:555,activityId:'group'},
    {...newBlock({title:'Break',minutes:5,type:'break'}),startMinute:580,activityId:'group'}]);
  day.priorities = [{id:'g1',text:'Write',done:true,pace:{min:10,target:60,label:'deep'}}];
  const group = core.activity({id:'group',title:'Work',category:'work',duration:30,start:555,rhythm:{id:'pomodoro'},experimentId:'trial'});
  const owner = {days:{[source]:day},planner:{days:{[source]:[group]}}};
  const ctl = {owner,today:source,view:source,allow:true,success:true,saves:0,rollbacks:0};
  const planner = createPlanner({core,id, newDay,newBlock, next,
    valid:key=>typeof key==='string' && /^\d{4}-\d\d-\d\d$/.test(key) && next(key,0)===key,
    slots:d=>d.blocks.map(b=>({start:b.startMinute,end:b.startMinute+b.minutes})),
    current:()=>ctl.owner,today:()=>ctl.today,writable:()=>ctl.allow,
    viewDate:()=>ctl.view,showDate:key=>{const previous=ctl.view;ctl.view=key;return ()=>{ctl.view=previous;};},
    persist:()=>{ctl.saves++;ctl.savedView=ctl.view;return ctl.success;},recover:()=>{ctl.rollbacks++;}});
  return {owner,ctl,day,group,...planner};
}
test('repeat on selected weekdays over a DST weekend, without touching the timer or copying progress', () => {
  const f=fixture(), {owner,day}=f;
  owner.timer = {date:source,blockId:day.blocks[1].id};
  Object.assign(day.blocks[0],{done:true,trackedMs:123000,completionFeedback:{rating:1},intendedGoal:{id:'g1',text:'Write'}});
  day.goalSessions.push({token:'test'});
  const before=structuredClone(owner),p=f.preview(opts);
  assert.deepEqual(owner,before);
  assert.deepEqual(p.changed.map(r=>r.key),[fri,mon,tue]);
  assert.deepEqual(f.apply(opts,p),[fri,mon,tue]);
  assert.equal(f.ctl.saves,1);
  assert.deepEqual(owner.timer,before.timer);
  assert.deepEqual(day,before.days[source]);
  const result=owner.days[fri], b=result.blocks[0], a=owner.planner.days[fri][0];
  assert.equal(b.activityId,a.id);
  assert.equal(result.selectedId,b.id);
  assert.equal(a.experimentId,'');
  assert.equal(a.rhythm.id,'pomodoro');
  assert.notEqual(a.id,owner.planner.days[mon][0].id);
  assert.notEqual(b.id,day.blocks[0].id);
  assert.deepEqual(result.goalSessions,[]);
  assert.equal(b.trackedMs,0);
  assert.equal(b.done,false);
  assert.equal(b.intendedGoal,undefined);
  assert.equal(b.completionFeedback,undefined);
  assert.deepEqual(result.priorities[0].pace,day.priorities[0].pace);
  assert.notEqual(result.priorities[0].pace,day.priorities[0].pace);
  assert.equal(result.priorities[0].done,false);
  assert.notEqual(result.priorities[0].id,day.priorities[0].id);
  assert.ok(f.canUndo());
  f.revert();
  assert.deepEqual(owner,before);
  assert.ok(!f.canUndo());
});

test('repeat restores grouped starts after a confirmed ten-minute delay, leaving the source intact', () => {
  const f=fixture(), {owner,day,group}=f;
  group.start=540;
  day.blocks[0].startMinute=540;
  day.blocks[1].startMinute=565;
  const startedAt=new Date(source+'T09:25:00').getTime();
  const {day:delayed}=breakTime.reflow({day,slots:day.blocks.map(b=>({id:b.id,start:b.startMinute,end:b.startMinute+b.minutes})),
    records:[{token:'extra',eventToken:'e1',kind:'manual',placement:'inside',blockId:day.blocks[0].id,
      startedAt,endedAt:startedAt+600000}]});
  owner.days[source]=delayed;
  assert.equal(delayed.blocks[1].startMinute,575);
  const before=structuredClone(delayed), preview=f.preview(opts);
  assert.equal(preview.changed[0].schedule.time,'09:00–09:30');
  f.apply(opts,preview);
  assert.deepEqual(owner.days[source],before);
  const copy=owner.days[fri], parent=owner.planner.days[fri][0];
  assert.deepEqual(copy.blocks.map(b=>b.startMinute),[540,565]);
  assert.equal(copy.blocks[1].startMinute+copy.blocks[1].minutes,parent.start+parent.duration);
  assert.equal(copy.blocks[0].breakExtraMs || 0,0);
});

test('partial, detached and altered groups cannot be repeated or partially saved', () => {
  for (const change of [f=>f.day.blocks.pop(),f=>f.day.blocks[1].type='writing',
    f=>f.day.blocks[1].minutes++,f=>f.day.blocks[0].activityId='missing',f=>f.owner.planner.days[source]=[]]) {
    const f=fixture(), p=f.preview(opts);
    change(f);
    assert.throws(()=>f.preview(opts),/Incomplete activity/);
    assert.throws(()=>f.apply(opts,p),/Incomplete activity/);
    assert.equal(f.ctl.saves,0);
    assert.equal(f.preview({...opts,mode:'goals'}).changed.length,3);
  }
});

test('skip existing schedules and recorded work, preserve notes, merge only new goals', () => {
  const f=fixture(), {owner}=f;
  owner.days[fri]={blocks:[],priorities:[{text:' WRITE ',done:true,id:'kept'}],nextAction:'Private'};
  owner.days[mon]={blocks:[],priorities:[],workLog:[{}]};
  owner.days[tue]={blocks:[{minutes:25,remainingMs:1500000}],priorities:[]};
  const p=f.preview(opts);
  assert.deepEqual(p.changed.map(r=>r.key),[fri]);
  assert.equal(p.rows[1].reason,'Work already started');
  assert.equal(p.rows[2].reason,'Already planned');
  f.apply(opts,p);
  assert.equal(owner.days[fri].nextAction,'Private');
  assert.deepEqual(owner.days[fri].priorities,[{text:' WRITE ',done:true,id:'kept'}]);
  const goals={...opts,mode:'goals'}, original=structuredClone(owner.days[tue].blocks);
  assert.deepEqual(f.apply(goals,f.preview(goals)),[tue]);
  assert.deepEqual(owner.days[tue].blocks,original);
  assert.equal(owner.days[tue].priorities.length,1);
  assert.equal(f.preview(goals).changed.length,0);
});

test('workday defaults follow routine revisions, one-off workdays and explicit rest days',()=>{
  const f=fixture(), {owner}=f, sat=next(fri,1);
  owner.routine={schedule:[{from:source,days:[1,3,5]},{from:next(fri,7),days:[2,4]}]};
  owner.days[sat]={habit:{mode:'work'},blocks:[],priorities:[]};
  owner.days[mon]={habit:{mode:'rest'},blocks:[],priorities:[]};
  const to=next(fri,13), weekdays=f.workdays(fri,to);
  assert.deepEqual(weekdays,[2,3,4,5,6]);
  const dates={...opts,to,weekdays,respectRoutine:true};
  const expected=[fri,sat,next(fri,5),next(fri,11),next(fri,13)];
  assert.deepEqual(f.preview(dates).changed.map(r=>r.key),expected);
  assert.equal(f.preview(dates).rows.find(r=>r.key===next(sat,7)).reason,'Rest day');
  const p=f.preview(dates);
  owner.routine.schedule[1].days=[2];
  assert.throws(()=>f.apply(dates,p),/changed/);
  assert.equal(f.ctl.saves,0);
});

test('explicit rest stays protected in all modes including custom weekday selections',()=>{
  const f=fixture(), {owner}=f;
  owner.routine={schedule:[{from:source,days:[6,0]}]};
  const rest={habit:{mode:'rest'},blocks:[],priorities:[]};
  owner.days[mon]=structuredClone(rest);
  assert.deepEqual(f.workdays(fri,next(fri,13)),[6,0]);
  assert.deepEqual(f.preview(opts).changed,[]);
  for (const mode of ['copy','goals','move']) {
    const config={...opts,mode,shift:30,respectRoutine:false};
    assert.equal(f.preview(config).rows.find(r=>r.key===mon).reason,'Rest day');
  }
  const manual={...opts,weekdays:[1,2],respectRoutine:false};
  assert.deepEqual(f.apply(manual,f.preview(manual)),[tue]);
  assert.deepEqual(owner.days[mon],rest);
});

test('internal spaces and case do not duplicate an existing goal or change its target',()=>{
  const f=fixture(), {owner}=f;
  f.day.priorities[0].text='Thesis writing';
  const existing={id:'kept',text:' thesis   WRITING ',pace:{min:5,target:15,label:'deep'},done:true};
  owner.days[fri]={blocks:[],priorities:[structuredClone(existing)]};
  const goals={...opts,mode:'goals'};
  f.apply(goals,f.preview(goals));
  assert.deepEqual(owner.days[fri].priorities,[existing]);
  assert.equal(owner.days[mon].priorities.length,1);
});

test('bulk shift preserves IDs and durations, skips fixed, active and overnight dates', () => {
  const f=fixture(), {owner}=f;
  f.apply(opts,f.preview(opts));
  const move={...opts,mode:'move',shift:30};
  owner.planner.days[mon][0].fixed=true;
  owner.days[tue].blocks[1].startMinute=1430;
  const p=f.preview(move), old=structuredClone(owner);
  assert.deepEqual(p.changed.map(r=>r.key),[fri]);
  assert.match(p.rows[1].reason,/Fixed/);
  assert.match(p.rows[2].reason,/Outside/);
  f.apply(move,p);
  const a=owner.days[fri];
  assert.equal(a.timelineStart,'09:30');
  assert.equal(a.blocks[0].id,old.days[fri].blocks[0].id);
  assert.equal(a.blocks[0].startMinute,585);
  assert.equal(owner.planner.days[fri][0].start,585);
  assert.equal(a.blocks[1].minutes,5);
  f.revert();
  assert.deepEqual(owner,old);
  owner.entryTimer={date:fri};
  assert.equal(f.preview(move).changed.length,0);
});

test('preview and undo reject changed dates, workspace replacement and midnight rollover', () => {
  const f=fixture(), p=f.preview(opts);
  f.day.priorities[0].text='Revised';
  assert.throws(()=>f.apply(opts,p),/changed/);
  const fresh=f.preview(opts);
  f.ctl.owner=structuredClone(f.owner);
  assert.throws(()=>f.apply(opts,fresh),/changed/);
  f.ctl.owner=f.owner;
  f.apply(opts,fresh);
  f.ctl.today=fri;
  assert.throws(()=>f.revert(),/available/);
  f.ctl.today=source;
  f.owner.days[mon].progress='Do not lose this';
  assert.throws(()=>f.revert(),/available/);
  assert.equal(f.owner.days[mon].progress,'Do not lose this');
});

test('viewing a new goal date and the first care tick still allow undo to delete the date', () => {
  const f=fixture(), goals={...opts,mode:'goals'};
  f.apply(goals,f.preview(goals));
  f.ctl.view=fri;
  assert.deepEqual(f.owner.days[fri].care,{anchorMs:0,breakId:null});
  f.owner.days[fri].care={anchorMs:0,breakId:null};
  assert.ok(f.canUndo());
  f.revert();
  assert.equal(f.ctl.savedView,source);
  assert.equal(f.ctl.view,source);
  assert.equal(f.owner.days[fri],undefined);
  assert.equal(f.owner.days[mon],undefined);
});

test('undo rolls the view back on save failure and prefers a running timer on success', () => {
  const f=fixture(), yesterday=next(source,-1);
  f.owner.days[yesterday]=structuredClone(f.day);
  f.owner.timer={date:yesterday,blockId:f.day.blocks[0].id};
  const timer=structuredClone(f.owner.timer);
  f.apply(opts,f.preview(opts));
  f.ctl.view=fri;
  f.ctl.success=false;
  assert.throws(()=>f.revert(),/could not be saved/);
  assert.equal(f.ctl.view,fri);
  assert.equal(f.ctl.savedView,yesterday);
  assert.ok(f.canUndo());
  f.ctl.success=true;
  f.revert();
  assert.equal(f.ctl.view,yesterday);
  assert.equal(f.owner.days[fri],undefined);
  assert.deepEqual(f.owner.timer,timer);
});

test('workspace lock forgets the previous batch even if the same owner is restored', () => {
  const f=fixture();
  f.apply(opts,f.preview(opts));
  assert.ok(f.canUndo());
  const saved=structuredClone(f.owner);
  f.lock();
  assert.ok(!f.canUndo());
  assert.throws(()=>f.revert(),/available/);
  assert.deepEqual(f.owner,saved);
});

test('save failure is atomic for apply and undo', () => {
  const f=fixture(), p=f.preview(opts), old=structuredClone(f.owner);
  f.ctl.allow=false;
  assert.throws(()=>f.apply(opts,p),/local saving/);
  assert.equal(f.ctl.saves,0);
  f.ctl.allow=true;
  f.ctl.success=false;
  assert.throws(()=>f.apply(opts,p),/could not be saved/);
  assert.deepEqual(f.owner,old);
  assert.equal(f.ctl.rollbacks,1);
  f.ctl.success=true;
  f.apply(opts,p);
  const saved=structuredClone(f.owner);
  f.ctl.success=false;
  assert.throws(()=>f.revert(),/could not be saved/);
  assert.deepEqual(f.owner,saved);
  assert.ok(f.canUndo());
});

test('validate range, date, limits and offsets without mutation', () => {
  const f=fixture();
  for(const patch of [{source:'__proto__'},{from:source},{to:next(fri,84)},{weekdays:[]},
    {mode:'move',shift:0},{mode:'other'},{to:'2026-02-31'}]) assert.throws(()=>f.preview({...opts,...patch}));
  assert.equal(f.preview({...opts,to:next(fri,83)}).changed.length,60);
  f.owner.days[fri]={blocks:[],priorities:Array.from({length:50},(_,i)=>({text:'Work '+i}))};
  assert.match(f.preview(opts).rows[0].reason,/50/);
  f.owner.days=Object.assign(Object.fromEntries(Array.from({length:1998},(_,i)=>[next(source,-1-i),{}])),f.owner.days);
  assert.throws(()=>f.preview(opts),/history limit/);
  assert.equal(f.ctl.saves,0);
});
