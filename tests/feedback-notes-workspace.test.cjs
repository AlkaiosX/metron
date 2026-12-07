'use strict';
/* Optional feedback notes through the actual local app. Network requests are
   rejected; native dialogs/download plumbing are stubbed, not app behavior. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, requestInterceptor, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const BASE = 'https://alkaiosx.github.io/metron/';
const ORIGIN = new URL(BASE).origin;
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const START = new Date('2026-12-09T12:00:00').getTime();
const DAY = '2026-12-09';
const plain = value => JSON.parse(JSON.stringify(value));
const turn = () => new Promise(resolve => setImmediate(resolve));
const rating = value => `[data-completion-rating="${value}"]`;
const reason = value => `[data-break-reason="${value}"]`;

function localResources(requests, outside) {
  return { interceptors: [requestInterceptor(request => {
    const parsed = new URL(request.url);
    if (parsed.origin !== ORIGIN || !parsed.pathname.startsWith('/metron/')) {
      outside.push({ kind:'resource', url:request.url });
      throw new Error('External resource forbidden in local notes regression.');
    }
    const relative = decodeURIComponent(parsed.pathname.slice('/metron/'.length));
    const file = path.resolve(ROOT, relative);
    if (!file.startsWith(ROOT + path.sep)) throw new Error('Resource left the repository.');
    requests.push(relative);
    const type = file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript'
      : file.endsWith('.jpeg') ? 'image/jpeg' : file.endsWith('.png') ? 'image/png' : 'application/octet-stream';
    return new Response(fs.readFileSync(file), { status:200, headers:{'content-type':type} });
  })] };
}

async function until(check, message) {
  const deadline = Date.now() + 2000;
  while (!check()) {
    if (Date.now() >= deadline) assert.fail(message);
    await new Promise(resolve => setTimeout(resolve, 10));
  }
}

function seed(f, options = {}) {
  f.w.__notesSeed = options;
  f.eval(`(() => {
    const s=window.__notesSeed;
    window.MetronCompletionFeedback.lock(); window.MetronBreakControls.lock();
    currentDate=dateKey(); const d=getDay();
    d.blocks=[
      {id:'focus',title:'First focus',type:'writing',minutes:5,startMinute:720},
      {id:'next',title:'Next focus',type:'analysis',minutes:5,startMinute:725}
    ].map(b=>({...freshBlock(b),...b}));
    d.selectedId='focus'; state.timer=null; state.entryTimer=null;
    state.breakFlow={active:null,ready:null,history:[]};
    state.assistant=MetronPlannerEngine.normalize({consent:{enabled:s.learning===true,updatedAt:Date.now()}});
    state.planner.days[currentDate]=[];
    if(s.existingNote!==undefined)state.assistant=MetronPlannerEngine.upsert(state.assistant,{
      id:'earlier-feedback',date:currentDate,scope:'interval',targetId:'focus',parentId:'focus',
      title:'First focus',rating:0,tags:[],note:s.existingNote,context:null,updatedAt:Date.now()
    });
    save();renderDaily();window.MetronUX.refresh();delete window.__notesSeed;
  })()`);
}

async function finish(f, timed = false) {
  if (timed) { f.click('#minimalToggle'); f.advance(5*60000); }
  else f.click('#minimalFinish');
  await until(() => f.q('#completionFeedbackDialog')?.open, 'new work completion opens required feedback');
  assert.ok(f.pending());
  assert.equal(f.q('#completionFeedbackDialog').querySelectorAll('[data-completion-rating]').length, 3);
}

async function answer(f, score) {
  f.click(rating(score));
  await until(() => !f.pending() && !f.q('#completionFeedbackDialog').open, 'rating saves this completion');
}

function completionNote(f, note) {
  f.click('#completionFeedbackOther');
  assert.equal(f.q('#completionFeedbackNotePanel').hidden, false);
  f.input('#completionFeedbackNote', note);
}

async function openBreak(f) {
  f.click('#manualBreakButton');
  await until(() => f.flow().active?.phase === 'resting', 'BREAK freezes the timer');
  assert.equal(f.state().timer, null);
  f.click('#breakContinueButton');
  await until(() => f.q('#breakReasonDialog')?.open, 'Continue opens break reasons');
  assert.equal(f.flow().active.phase, 'reason');
}

function breakNote(f, note) {
  f.click(reason('other'));
  assert.equal(f.q('#breakOtherPanel').hidden, false);
  f.input('#breakOtherNote', note);
}

async function saveBreak(f) {
  f.click('#breakOtherContinue');
  await until(() => !f.flow().active, 'explicit Save & continue ends this break');
}

function storageEvent(f, record) {
  const oldValue=f.w.localStorage.getItem('metron.local.record');
  f.w.localStorage.setItem('metron.local.record',record);
  f.w.dispatchEvent(new f.w.StorageEvent('storage',{
    key:'metron.local.record',oldValue,newValue:record,storageArea:f.w.localStorage,url:BASE
  }));
}

async function readDownload(f, index=f.downloads.length-1) {
  assert.ok(f.downloads[index], 'the actual export handler created its Blob');
  const text=await new Promise((resolve,reject)=>{
    const reader=new f.w.FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;
    reader.readAsText(f.downloads[index]);
  });
  return JSON.parse(text);
}

test('a completion note stays optional and needs a rating; Unicode and markup are saved as local text', async t => {
  const f=await fixture(t);seed(f);await finish(f,true);
  assert.equal(f.q('#completionFeedbackNotePanel').hidden,true);
  assert.equal(f.w.MetronCompletionFeedback.hasDraft(),false);
  const note='Ήταν δύσκολο μετά το φαγητό 🍽️\n<img src=x onerror="window.notesExecuted=true">';
  completionNote(f,'  '+note+'  ');
  assert.equal(f.q('#completionFeedbackNote').maxLength,1000);
  assert.equal(f.w.MetronCompletionFeedback.hasDraft(),true);
  f.advance(60000);
  assert.equal(f.block('focus').completionFeedback.rating,null,'text does not replace the required rating');
  assert.equal(f.state().timer,null);assert.equal(f.state().entryTimer,null);
  assert.equal(f.block('focus').trackedMs,5*60000);
  await answer(f,-1);
  assert.equal(f.block('focus').completionFeedback.note,note);
  assert.equal(f.saved().data.days[DAY].blocks[0].completionFeedback.note,note);
  assert.equal(f.w.MetronCompletionFeedback.hasDraft(),false);
  assert.equal(f.state().assistant.consent.enabled,false);
  assert.deepEqual(f.state().assistant.feedback,[]);
  assert.deepEqual(plain(f.eval('MetronPlannerEngine.observations(state.assistant)')),[]);
  assert.equal(f.state().timer,null,'rating never starts the next timer');
  assert.equal(f.block('focus').trackedMs,5*60000);
  assert.equal(f.w.notesExecuted,undefined);
  assert.equal(JSON.stringify(f.summary()).includes(note),false);
  for(const key of ['note','completionFeedback','breakHistory','breakFlow'])assert.equal(JSON.stringify(f.summary()).includes('"'+key+'"'),false);
  assert.equal(f.w.MetronFriends.snapshot().phase,'idle');
});

test('an existing learning note survives a quick rating, and deliberate clearing removes both copies', async t => {
  for(const clear of [false,true])await t.test(clear?'explicit clear':'unchanged note',async t=>{
    const f=await fixture(t);seed(f,{learning:true,existingNote:'Keep this earlier note'});await finish(f);
    assert.equal(f.w.MetronCompletionFeedback.hasDraft(),false);
    if(clear){
      f.click('#completionFeedbackOther');
      assert.equal(f.q('#completionFeedbackNote').value,'Keep this earlier note');
      f.input('#completionFeedbackNote','');f.q('#completionFeedbackNote').blur();
      assert.equal(f.w.MetronCompletionFeedback.hasDraft(),true,'clearing a prefilled note is an unsaved change');
    }
    await answer(f,1);
    assert.equal(f.block('focus').completionFeedback.note,clear?'':'Keep this earlier note');
    assert.equal(f.state().assistant.feedback.length,1,'re-rating does not duplicate an interval');
    assert.equal(f.state().assistant.feedback[0].note,clear?'':'Keep this earlier note');
    assert.equal(f.state().assistant.feedback[0].context,null,'notes never invent observed timing');
    assert.deepEqual(plain(f.eval('MetronPlannerEngine.observations(state.assistant)')),[]);
    assert.equal(f.block('focus').trackedMs,0);
  });
});

test('Other waits for an explicit save, while five preset break reasons still need one tap', async t => {
  const f=await fixture(t);seed(f);f.click('#minimalToggle');f.advance(30000);
  await openBreak(f);const active=f.flow().active,remaining=f.block('focus').remainingMs;
  breakNote(f,'  Ξαφνική δουλειά ☎️  ');
  assert.equal(f.q('#breakOtherNote').maxLength,1000);
  f.advance(180000);
  assert.equal(f.flow().active.token,active.token);
  assert.equal(f.state().timer,null);assert.equal(f.flow().history.length,0);
  assert.equal(f.block('focus').remainingMs,remaining);
  await saveBreak(f);
  assert.equal(f.flow().history[0].reason,'other');
  assert.equal(f.flow().history[0].note,'Ξαφνική δουλειά ☎️');
  assert.equal(f.flow().history[0].durationMs,180000);
  assert.equal(f.state().timer.deadline-f.state().timer.startedAt,remaining);
  assert.equal(f.block('focus').trackedMs,30000);
  assert.equal(f.w.MetronBreakControls.hasDraft(),false);
  for(const value of ['food','phone','urgent','tired','unknown']){
    await openBreak(f);const count=f.flow().history.length;
    f.click(reason(value));
    await until(()=>!f.flow().active,'preset reason resumes in one tap: '+value);
    assert.equal(f.flow().history.length,count+1);
    assert.equal(f.flow().history.at(-1).reason,value);
    assert.equal(f.flow().history.at(-1).note,'');
    assert.equal(f.state().timer.deadline-f.state().timer.startedAt,remaining);
  }
  await openBreak(f);breakNote(f,'   ');await saveBreak(f);
  assert.equal(f.flow().history.at(-1).reason,'other');
  assert.equal(f.flow().history.at(-1).note,'','a blank optional note is allowed');
  assert.deepEqual(f.state().assistant.feedback,[]);
  assert.equal(f.summary().today.focusMs,30000);
});

test('Back to reasons keeps an Other draft, but another reason and Back to break do not save it', async t => {
  const f=await fixture(t);seed(f);f.click('#minimalToggle');f.advance(30000);await openBreak(f);
  const remaining=f.block('focus').remainingMs;
  breakNote(f,'Unsent reason');f.click('#breakOtherBack');
  assert.equal(f.flow().active.phase,'reason');assert.equal(f.state().timer,null);
  f.click(reason('other'));assert.equal(f.q('#breakOtherNote').value,'Unsent reason');
  f.click('#breakOtherBack');f.click(reason('food'));
  await until(()=>!f.flow().active,'preset resumes after returning from Other');
  assert.equal(f.flow().history[0].reason,'food');assert.equal(f.flow().history[0].note,'');
  await openBreak(f);breakNote(f,'Discard on cancel');f.click('#breakReasonCancel');
  assert.equal(f.flow().active.phase,'resting');assert.equal(f.state().timer,null);
  assert.equal(f.flow().history.length,1);assert.equal(f.block('focus').remainingMs,remaining);
  f.click('#breakContinueButton');await until(()=>f.q('#breakReasonDialog').open,'reopen reasons');
  f.click(reason('other'));assert.equal(f.q('#breakOtherNote').value,'');
  assert.equal(f.w.MetronBreakControls.hasDraft(),false);
});

test('failed completion and break saves retain typed notes through local recovery and retry exactly once', async t => {
  for(const kind of ['completion','break'])await t.test(kind,async t=>{
    const f=await fixture(t);seed(f,{learning:true});
    if(kind==='completion')await finish(f,true);
    else {f.click('#minimalToggle');f.advance(30000);await openBreak(f);}
    const note='Unsaved '+kind+' note';
    if(kind==='completion')completionNote(f,note);else breakNote(f,note);
    const record=f.w.localStorage.getItem('metron.local.record'),tracked=f.block('focus').trackedMs;
    f.storage.fail=true;f.click(kind==='completion'?rating(0):'#breakOtherContinue');
    assert.equal(f.state().timer,null);assert.equal(f.state().entryTimer,null);
    assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
    assert.equal(f.block('focus').trackedMs,tracked);
    assert.equal(f.q(kind==='completion'?'#completionFeedbackNote':'#breakOtherNote').value,note);
    assert.ok(f.q(kind==='completion'?'#completionFeedbackError':'#breakReasonError').textContent.trim());
    assert.equal(f.state().assistant.feedback.length,0);assert.equal(f.flow().history.length,0);
    assert.equal(f.w.ThesisCloud.pending,true);
    f.storage.fail=false;
    f.click(kind==='completion'?'#completionFeedbackRecovery':'#breakReasonRecovery');
    f.click('#cloudRetry');f.click('#cloudClose');
    await until(()=>f.q(kind==='completion'?'#completionFeedbackDialog':'#breakReasonDialog').open,'same dialog returns after recovery');
    assert.equal(f.q(kind==='completion'?'#completionFeedbackNote':'#breakOtherNote').value,note);
    assert.equal(f.w.ThesisCloud.pending,false);
    if(kind==='completion'){
      assert.equal(f.block('focus').completionFeedback.rating,null);
      await answer(f,0);assert.equal(f.block('focus').completionFeedback.note,note);
      assert.equal(f.state().assistant.feedback.length,1);assert.equal(f.state().timer,null);
    }else{
      await saveBreak(f);assert.equal(f.flow().history.length,1);assert.equal(f.flow().history[0].note,note);
      assert.equal(f.state().timer.deadline-f.state().timer.startedAt,270000);
    }
    assert.equal(f.block('focus').trackedMs,tracked);
  });
});

test('a failed Back to break save retains its draft and never resumes work', async t => {
  const f=await fixture(t);seed(f);f.click('#minimalToggle');f.advance(30000);await openBreak(f);
  breakNote(f,'Keep me if cancel fails');const active=f.flow().active;
  f.storage.fail=true;f.click('#breakReasonCancel');
  assert.equal(f.flow().active.token,active.token);assert.equal(f.flow().active.phase,'reason');
  assert.equal(f.q('#breakOtherNote').value,'Keep me if cancel fails');
  assert.equal(f.state().timer,null);assert.equal(f.flow().history.length,0);
  f.storage.fail=false;f.click('#breakReasonRecovery');f.click('#cloudRetry');f.click('#cloudClose');
  await until(()=>f.q('#breakReasonDialog').open,'failed cancellation remains recoverable');
  assert.equal(f.q('#breakOtherNote').value,'Keep me if cancel fails');
  f.click('#breakReasonCancel');
  assert.equal(f.flow().active.phase,'resting');assert.equal(f.state().timer,null);
  assert.equal(f.w.MetronBreakControls.hasDraft(),false);
});

test('blurred note drafts, including an intentional clear, block incoming cross-tab replacement', async t => {
  for(const kind of ['completion','completion-clear','break'])await t.test(kind,async t=>{
    const first=await fixture(t);seed(first,kind==='completion-clear'?{learning:true,existingNote:'Original note'}:{});
    if(kind==='break'){first.click('#minimalToggle');first.advance(30000);await openBreak(first);}
    else await finish(first);
    const initial=first.w.localStorage.getItem('metron.local.record');
    const other=await fixture(t,{record:initial,now:first.clock.now});
    if(kind==='break'){
      await until(()=>other.q('#breakReasonDialog').open,'second tab sees pending reasons');
      other.click(reason('phone'));await until(()=>!other.flow().active,'second tab saves a reason');
    }else{
      await until(()=>other.q('#completionFeedbackDialog').open,'second tab sees pending completion');
      await answer(other,1);
    }
    const text=kind==='completion-clear'?'':'My unsaved draft';
    if(kind==='break')breakNote(first,text);else completionNote(first,text);
    const field=first.q(kind==='break'?'#breakOtherNote':'#completionFeedbackNote');
    field.focus();field.blur();
    assert.equal(first.document.activeElement.closest('input,textarea,select'),null);
    const before=first.state();
    storageEvent(first,other.w.localStorage.getItem('metron.local.record'));
    await turn();
    assert.deepEqual(first.state(),before,'external record must not replace a blurred draft owner');
    assert.equal(field.value,text);assert.equal(first.w.ThesisCloud.pending,true);
    first.click(kind==='break'?'#breakOtherContinue':rating(-1));
    assert.deepEqual(first.state(),before,'conflicting saves cannot apply the draft to the remote record');
    assert.equal(first.state().timer,null);assert.equal(first.state().entryTimer,null);
  });
});

test('stale workspace owners and tokens cannot attach old notes to another completion or break', async t => {
  for(const kind of ['completion','break'])for(const mutation of ['owner','token'])await t.test(kind+' '+mutation,async t=>{
    const f=await fixture(t);seed(f);
    if(kind==='completion'){await finish(f);completionNote(f,'Old completion draft');}
    else {f.click('#minimalToggle');f.advance(30000);await openBreak(f);breakNote(f,'Old break draft');}
    if(mutation==='owner')f.eval('state=normalizeState(JSON.parse(JSON.stringify(state)))');
    else f.eval(kind==='completion'?'getDay().blocks[0].completionFeedback.token="new-completion-token"':'state.breakFlow.active.token="new-break-token"');
    const before=f.state(),record=f.w.localStorage.getItem('metron.local.record');
    f.click(kind==='completion'?rating(0):'#breakOtherContinue');
    assert.deepEqual(f.state(),before);assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
    assert.equal(f.state().timer,null);assert.equal(f.flow().history.length,0);
    const module=kind==='completion'?f.w.MetronCompletionFeedback:f.w.MetronBreakControls;
    module.openPending();
    if(kind==='completion'){
      f.click('#completionFeedbackOther');assert.equal(f.q('#completionFeedbackNote').value,'');
      await answer(f,0);assert.equal(f.block('focus').completionFeedback.note,'');
    }else{
      f.click(reason('other'));assert.equal(f.q('#breakOtherNote').value,'');
      await saveBreak(f);assert.equal(f.flow().history[0].note,'');
    }
  });
});

test('normalization bounds imported notes and discards malformed or non-Other break text', async t => {
  const f=await fixture(t);seed(f);await finish(f);completionNote(f,'  '+ 'α'.repeat(1100)+'  ');await answer(f,0);
  assert.equal(f.block('focus').completionFeedback.note,'α'.repeat(1000),'UI submission is normalized, not only maxlength-constrained');
  f.eval('selectBlock("next")');f.click('#minimalToggle');f.advance(30000);await openBreak(f);
  breakNote(f,'  '+'β'.repeat(1100)+'  ');await saveBreak(f);
  assert.equal(f.flow().history[0].note,'β'.repeat(1000));
  const raw=f.state();
  raw.days[DAY].blocks[0].completionFeedback.note={unexpected:'object'};
  raw.breakFlow.history[0].note=['not','text'];
  f.w.__notesRaw=raw;
  let normalized=plain(f.eval('normalizeState(window.__notesRaw)'));
  assert.equal(normalized.days[DAY].blocks[0].completionFeedback.note,'');
  assert.equal(normalized.breakFlow.history[0].note,'');
  raw.breakFlow.history[0].reason='food';raw.breakFlow.history[0].note='Do not attach hidden Other text';
  raw.days[DAY].blocks[0].completionFeedback.rating=null;
  raw.days[DAY].blocks[0].completionFeedback.answeredAt=0;
  raw.days[DAY].blocks[0].completionFeedback.note='A note is not a rating';
  f.w.__notesRaw=raw;normalized=plain(f.eval('normalizeState(window.__notesRaw)'));delete f.w.__notesRaw;
  assert.equal(normalized.breakFlow.history[0].note,'');
  assert.equal(normalized.days[DAY].blocks[0].completionFeedback.rating,null);
  assert.equal(normalized.days[DAY].blocks[0].completionFeedback.answeredAt,0);
});

test('saved completion and break notes survive reload and an actual workspace export and restore', async t => {
  const f=await fixture(t);seed(f);await finish(f,true);completionNote(f,'Completion note');await answer(f,1);
  f.eval('selectBlock("next")');f.click('#minimalToggle');f.advance(30000);await openBreak(f);
  breakNote(f,'Break note');f.advance(120000);await saveBreak(f);
  const reloaded=await fixture(t,{record:f.w.localStorage.getItem('metron.local.record'),now:f.clock.now});
  assert.equal(reloaded.block('focus').completionFeedback.note,'Completion note');
  assert.equal(reloaded.flow().history[0].note,'Break note');
  reloaded.eval('exportWorkspace()');const backup=await readDownload(reloaded);
  assert.equal(backup.days[DAY].blocks[0].completionFeedback.note,'Completion note');
  assert.equal(backup.breakFlow.history[0].note,'Break note');
  const target=await fixture(t,{now:f.clock.now});seed(target);
  target.w.__notesBackup=JSON.stringify(backup);
  const restore=target.eval('importWorkspace({target:{files:[{size:window.__notesBackup.length,text:async()=>window.__notesBackup}],value:"notes-backup.json"}})');
  await until(()=>target.q('#confirmDialog').open,'actual import asks before replacing a workspace');
  target.click('#confirmAccept');await restore;delete target.w.__notesBackup;
  assert.equal(target.block('focus').completionFeedback.note,'Completion note');
  assert.equal(target.flow().history[0].note,'Break note');
  assert.equal(target.state().timer,null);assert.equal(target.state().entryTimer,null);
  assert.equal(target.block('focus').trackedMs,5*60000);assert.equal(target.block('next').trackedMs,30000);
  assert.equal(target.saved().data.breakFlow.history[0].note,'Break note');
});

test('learning-off notes appear as escaped text in history, export with planner data, and can be removed locally', async t => {
  const f=await fixture(t);seed(f);await finish(f,true);
  const workNote='Ελληνική σημείωση\n<img data-notes-payload src=x onerror="window.notesExecuted=true">';
  const restNote='Call interrupted lunch <script data-notes-payload>window.notesExecuted=true</script>';
  completionNote(f,workNote);await answer(f,-1);
  const marker=f.block('focus').completionFeedback;
  f.eval('selectBlock("next")');f.click('#minimalToggle');f.advance(30000);await openBreak(f);
  breakNote(f,restNote);f.advance(120000);await saveBreak(f);
  const breakRow=f.flow().history[0],tracked=f.summary().today.focusMs;
  f.w.MetronAI.open('history');
  await until(()=>f.q('.ai-local-notes [data-local-note-delete]'),'history exposes local-only completion notes');
  assert.equal([...f.q('#aiBody').querySelectorAll('.ai-saved-note')].filter(el=>el.textContent===workNote).length,1);
  assert.equal([...f.q('#aiBody').querySelectorAll('.ai-saved-note')].filter(el=>el.textContent===restNote).length,1);
  assert.equal(f.q('#aiBody [data-notes-payload]'),null,'note text cannot become executable DOM');
  assert.equal(f.w.notesExecuted,undefined);
  f.click('[data-ai-tab="privacy"]');f.click('#aiExportLearning');
  const exported=await readDownload(f);
  assert.equal(exported.data.consent.enabled,false);assert.deepEqual(exported.data.feedback,[]);
  assert.deepEqual(exported.breakHistory,[breakRow]);
  assert.deepEqual(exported.localCheckInNotes,[{
    date:DAY,blockId:'focus',title:'First focus',rating:-1,note:workNote,answeredAt:marker.answeredAt,token:marker.token
  }]);
  f.click('[data-ai-tab="history"]');
  const remove=f.q(`[data-local-note-delete="${marker.token}"]`);
  assert.equal(remove.dataset.noteDate,DAY);assert.equal(remove.dataset.noteBlock,'focus');
  remove.click();await until(()=>f.q('#confirmDialog').open,'local-note deletion is reviewable');f.click('#confirmAccept');
  await until(()=>f.block('focus').completionFeedback.note==='','local note is removed');
  assert.equal(f.block('focus').completionFeedback.rating,-1,'deleting text preserves the saved rating');
  assert.equal(f.block('focus').done,true);assert.equal(f.pending(),null);
  assert.equal(f.q(`[data-local-note-delete="${marker.token}"]`),null);
  assert.equal(f.flow().history[0].note,restNote);
  f.click(`[data-break-delete="${breakRow.token}"]`);f.click('#confirmAccept');
  await until(()=>f.flow().history.length===0,'break history deletion also removes its note');
  assert.equal(f.summary().today.focusMs,tracked);assert.deepEqual(f.state().assistant.feedback,[]);
  assert.equal(JSON.stringify(f.summary()).includes('notes-payload'),false);
});

test('learning notes are shown once, advanced edits mirror them, and deletion removes both copies', async t => {
  const f=await fixture(t);seed(f,{learning:true});await finish(f,true);
  completionNote(f,'Original mirrored note');await answer(f,0);
  const entry=f.state().assistant.feedback[0],tracked=f.block('focus').trackedMs;
  assert.equal(f.state().assistant.feedback.length,1);
  assert.equal(entry.note,'Original mirrored note');assert.equal(entry.context.duration,5);
  assert.equal(entry.context.previousKnown,false);assert.equal(entry.context.previous,null);
  assert.deepEqual(entry.tags,[],'free text is not silently converted into causes or labels');
  const beforeAnalysis=plain(f.eval('MetronPlannerEngine.analyze(state.assistant)'));
  f.w.__noteFreeHistory=f.state().assistant;
  f.w.__noteFreeHistory.feedback[0].note='';
  const withoutText=plain(f.eval('MetronPlannerEngine.analyze(window.__noteFreeHistory)'));delete f.w.__noteFreeHistory;
  assert.equal(beforeAnalysis.ratings,1);assert.equal(withoutText.ratings,1);
  assert.deepEqual(beforeAnalysis.insights,withoutText.insights,'notes do not create extra model evidence');
  f.w.MetronAI.open('history');
  await until(()=>f.q(`[data-edit-feedback="${entry.id}"]`),'existing learning history remains editable');
  assert.equal([...f.q('#aiBody').querySelectorAll('.ai-saved-note')].filter(el=>el.textContent===entry.note).length,1);
  assert.equal(f.q('.ai-local-notes [data-local-note-delete]'),null,'the mirrored marker is not rendered twice');
  f.click(`[data-edit-feedback="${entry.id}"]`);
  assert.equal(f.q('#aiFeedback').open,true);assert.equal(f.q('#aiFeedbackNote').value,entry.note);
  f.input('#aiFeedbackNote','  Edited from history 📝  ');
  const record=f.w.localStorage.getItem('metron.local.record');
  f.storage.fail=true;f.click('#aiFeedbackSave');
  assert.equal(f.q('#aiFeedback').open,true);assert.ok(f.q('#aiFeedbackError').textContent.trim());
  assert.equal(f.q('#aiFeedbackNote').value,'  Edited from history 📝  ');
  assert.equal(f.block('focus').completionFeedback.note,entry.note);
  assert.equal(f.state().assistant.feedback[0].note,entry.note);
  assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
  f.storage.fail=false;f.click('#cloudOpen');f.click('#cloudRetry');f.click('#cloudClose');
  assert.equal(f.q('#aiFeedbackNote').value,'  Edited from history 📝  ');
  f.click('#aiFeedbackSave');
  await until(()=>!f.q('#aiFeedback').open,'advanced editor saves the revision');
  assert.equal(f.block('focus').completionFeedback.note,'Edited from history 📝');
  assert.equal(f.state().assistant.feedback[0].note,'Edited from history 📝');
  assert.equal(f.state().assistant.feedback.length,1);assert.equal(f.block('focus').trackedMs,tracked);
  assert.equal([...f.q('#aiBody').querySelectorAll('.ai-saved-note')].filter(el=>el.textContent==='Edited from history 📝').length,1);
  f.click(`[data-delete-feedback="${entry.id}"]`);f.click('#confirmAccept');
  await until(()=>f.state().assistant.feedback.length===0,'deleting learning feedback removes the mirrored completion marker');
  assert.equal(f.block('focus').completionFeedback,undefined);
  assert.equal(f.q('.ai-local-notes [data-local-note-delete]'),null);
  assert.equal(f.block('focus').trackedMs,tracked);assert.equal(f.block('focus').done,true);
});

test('Erase planner data clears completion and break notes without changing calendar or recorded minutes', async t => {
  const f=await fixture(t);seed(f,{learning:true});await finish(f,true);
  completionNote(f,'Erase this focus note');await answer(f,1);
  f.eval('selectBlock("next")');f.click('#minimalToggle');f.advance(30000);await openBreak(f);
  breakNote(f,'Erase this break note');await saveBreak(f);
  const before=f.state(),tracked=f.summary().today.focusMs;
  f.w.MetronAI.open('privacy');f.click('#aiEraseLearning');f.click('#confirmAccept');
  await until(()=>!f.state().assistant.consent.enabled,'planner erasure switches optional learning off');
  assert.deepEqual(f.state().assistant.feedback,[]);assert.deepEqual(f.flow().history,[]);
  assert.equal(f.block('focus').completionFeedback,undefined);assert.equal(f.pending(),null);
  assert.deepEqual(f.state().days[DAY].blocks.map(b=>[b.id,b.title,b.minutes,b.done,b.trackedMs,b.remainingMs]),
    before.days[DAY].blocks.map(b=>[b.id,b.title,b.minutes,b.done,b.trackedMs,b.remainingMs]));
  assert.deepEqual(f.state().timer,before.timer);assert.equal(f.summary().today.focusMs,tracked);
  f.click('#aiExportLearning');const exported=await readDownload(f);
  assert.deepEqual(exported.localCheckInNotes,[]);assert.deepEqual(exported.breakHistory,[]);
  assert.equal(JSON.stringify(f.saved().data).includes('Erase this'),false);
});

test('failed or blocked feedback deletion and planner erasure keep the saved notes until recovery and retry', async t => {
  for(const action of ['delete entry','erase planner'])await t.test(action,async t=>{
    const f=await fixture(t);seed(f,{learning:true});await finish(f,true);
    completionNote(f,'Private focus note');await answer(f,-1);
    const entry=f.state().assistant.feedback[0];
    f.eval('selectBlock("next")');f.click('#minimalToggle');f.advance(30000);await openBreak(f);
    breakNote(f,'Private break note');await saveBreak(f);
    if(action==='erase planner'){
      // A recovered workspace can contain a pending completion. Erasure must
      // retain its required-answer gate, including on a failed transaction.
      f.click('#minimalFinish');await until(()=>f.pending(),'second completion is waiting for its rating');
      assert.ok(f.block('next').completionFeedback.timing);
    }
    f.w.MetronAI.open(action==='delete entry'?'history':'privacy');
    const selector=action==='delete entry'?`[data-delete-feedback="${entry.id}"]`:'#aiEraseLearning';
    const attempt=async()=>{
      f.click(selector);await until(()=>f.q('#confirmDialog').open,'destructive choice requires confirmation');
      f.click('#confirmAccept');await turn();
    };
    const before=f.state(),record=f.w.localStorage.getItem('metron.local.record'),pending=f.pending();
    f.storage.fail=true;await attempt();
    assert.equal(f.w.ThesisCloud.pending,true);
    assert.deepEqual(f.state(),before,'failed storage rolls back notes, ratings, timing and learning metadata');
    assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
    assert.equal(f.block('focus').completionFeedback.note,'Private focus note');
    assert.equal(f.flow().history[0].note,'Private break note');
    if(action==='delete entry')assert.ok(f.q(selector),'failure does not remove the visible history row');
    else assert.equal(f.q('#aiPrivacyConsent').checked,true,'failure does not claim that learning was erased');
    await attempt();
    assert.deepEqual(f.state(),before,'an unresolved save notice blocks another destructive attempt');
    assert.equal(f.w.localStorage.getItem('metron.local.record'),record);
    assert.deepEqual(f.pending(),pending);
    f.storage.fail=false;f.click('#cloudOpen');f.click('#cloudRetry');f.click('#cloudClose');
    assert.equal(f.w.ThesisCloud.pending,false);assert.deepEqual(f.state(),before);
    await attempt();
    assert.equal(f.state().assistant.feedback.length,0);assert.equal(f.block('focus').completionFeedback,undefined);
    assert.equal(f.block('focus').trackedMs,before.days[DAY].blocks[0].trackedMs);
    assert.equal(f.block('next').trackedMs,before.days[DAY].blocks[1].trackedMs);
    assert.deepEqual(f.state().timer,before.timer);
    if(action==='delete entry'){
      assert.equal(f.flow().history[0].note,'Private break note');
      assert.equal(f.q(selector),null);assert.equal(f.pending(),null);
    }else{
      assert.deepEqual(f.flow().history,[]);assert.equal(f.state().assistant.consent.enabled,false);
      assert.equal(f.pending().token,pending.token);assert.equal(f.pending().block.id,'next');
      assert.equal(f.pending().block.completionFeedback.rating,null);
      assert.equal(f.pending().block.completionFeedback.timing,undefined,'successful erasure drops optional timing but retains the gate');
      assert.equal(f.eval('guardBlockFeedback()'),false);assert.equal(f.state().timer,null);
      assert.equal(JSON.stringify(f.saved().data).includes('Private focus note'),false);
      assert.equal(JSON.stringify(f.saved().data).includes('Private break note'),false);
      await answer(f,0);assert.equal(f.state().timer,null);
    }
  });
});

async function fixture(t, options = {}) {
  const requests=[],outside=[],errors=[],cssWarnings=[],downloads=[];
  const clock={now:options.now??START},storage={fail:false};
  const virtualConsole=new VirtualConsole();
  virtualConsole.on('jsdomError',error=>{
    if(error.type==='css-parsing')cssWarnings.push(error.message);else errors.push(error.message);
  });
  const dom=new JSDOM(html,{
    url:BASE,runScripts:'dangerously',pretendToBeVisual:true,
    resources:localResources(requests,outside),virtualConsole,
    beforeParse(window){
      window.structuredClone=value=>structuredClone(value);
      const nativeSetItem=window.Storage.prototype.setItem;
      window.Storage.prototype.setItem=function(key,value){
        if(storage.fail&&key==='metron.local.record')throw new window.DOMException('Test storage failure','QuotaExceededError');
        return nativeSetItem.call(this,key,value);
      };
      window.URL.createObjectURL=blob=>{downloads.push(blob);return 'blob:'+BASE+'notes-'+downloads.length;};
      window.URL.revokeObjectURL=()=>{};window.HTMLAnchorElement.prototype.click=function(){};
      const NativeDate=window.Date;
      window.Date=class extends NativeDate{
        constructor(...args){super(...(args.length?args:[clock.now]));}
        static now(){return clock.now;}
      };
      window.addEventListener('error',event=>errors.push(event.error?.message||event.message));
      window.addEventListener('unhandledrejection',event=>errors.push(String(event.reason)));
      window.matchMedia=query=>({media:query,matches:false,onchange:null,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){},dispatchEvent(){return true;}});
      window.scrollTo=()=>{};window.HTMLElement.prototype.scrollIntoView=function(){};window.HTMLElement.prototype.scrollTo=function(){};
      window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
      window.HTMLDialogElement.prototype.close=function(){if(!this.open)return;this.removeAttribute('open');this.dispatchEvent(new window.Event('close'));};
      const rejectNetwork=(kind,url)=>{outside.push({kind,url:String(url)});return new Error('Network access forbidden in notes regression.');};
      window.fetch=url=>Promise.reject(rejectNetwork('fetch',url));
      window.XMLHttpRequest.prototype.open=function(method,url){throw rejectNetwork('xhr',url);};
      window.WebSocket=class{constructor(url){throw rejectNetwork('websocket',url);}};
      window.navigator.sendBeacon=url=>{rejectNetwork('beacon',url);return false;};
      if(options.record)window.localStorage.setItem('metron.local.record',options.record);
    }
  });
  const w=dom.window,document=w.document;
  t.after(()=>{w.close();assert.deepEqual(errors,[],'no uncaught app errors');assert.deepEqual(outside,[],'notes never trigger external requests');});
  await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(new Error('Local app did not finish loading.')),5000);
    w.addEventListener('load',()=>{clearTimeout(timeout);resolve();},{once:true});
  });
  await turn();assert.deepEqual(errors,[]);assert.ok(w.MetronUX);assert.ok(w.MetronCompletionFeedback);assert.ok(w.MetronBreakControls);
  const q=selector=>document.querySelector(selector);
  const click=selector=>{const node=q(selector);assert.ok(node,selector);node.click();};
  const input=(selector,value)=>{const node=q(selector);assert.ok(node,selector);node.value=value;node.dispatchEvent(new w.Event('input',{bubbles:true}));};
  return {w,document,q,click,input,storage,downloads,requests,outside,errors,cssWarnings,clock,
    eval:source=>w.eval(source),state:()=>plain(w.eval('state')),flow:()=>plain(w.eval('state.breakFlow')),
    pending:()=>plain(w.eval('pendingBlockFeedback()')||null),
    block:id=>plain(w.eval('state').days[DAY]?.blocks.find(b=>b.id===id)||null),
    saved:()=>JSON.parse(w.localStorage.getItem('metron.local.record')),
    summary:()=>plain(w.eval('MetronFriendsCore.buildSummary(state)')),
    advance(ms){clock.now+=ms;w.tick();}
  };
}
