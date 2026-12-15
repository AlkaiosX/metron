/* Local, deterministic preferences. No migrations of existing plans or timer records. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MetronPaceCore = api;
})(globalThis, function () {
  'use strict';
  const modes = {
    balanced: ['Balanced', 'Choose work hours. At closing time, leave the rest for another day.'],
    max: ['Max-out', 'Use longer sessions until a deadline. Return to Balanced the next day.'],
    habit: ['Habit', 'Build consistency with a small daily minimum and a gentle start.']
  };
  const time = v => typeof v === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
  const minutes = (n, fallback = 0) => Number.isInteger(n) && n > 0 && n <= 1440 ? n : fallback;
  const name = s => String(s || '').trim().normalize('NFC').replace(/\s+/gu,' ').toLowerCase();
  const validDay = k => typeof k === 'string' && /^(19|20|21|22)\d\d-\d\d-\d\d$/.test(k) &&
    k <= '2200-12-31' && Number.isFinite(Date.parse(k)) && new Date(k).toISOString().slice(0,10) === k;
  function range(v, start, end) {
    return time(v?.start) && time(v.end) && v.start < v.end ? {start:v.start, end:v.end} : {start,end};
  }
  function normalize(raw) {
    const until = validDay(raw?.until) ? raw.until : '';
    const trials = {};
    for (const [k,v] of Object.entries(raw?.trials || {}).slice(-320)) {
      if (!validDay(k) || new Date(k).getUTCDay() !== 1 || typeof v?.title !== 'string' || !v.title.trim() ||
          !['active','keep','adjust','drop'].includes(v.status)) continue;
      trials[k] = {title:v.title.trim().slice(0,180),status:v.status};
    }
    return {
      mode: raw?.mode === 'max' && until ? 'max' : raw?.mode === 'habit' ? 'habit' : 'balanced',
      balanced: range(raw?.balanced,'09:00','17:00'), max:range(raw?.max,'08:00','19:00'),
      until, habit:minutes(raw?.habit,15), trials, configured:raw?.configured === true
    };
  }
  function profile(raw, date) {
    const p = normalize(raw);
    if (p.mode === 'max' && date > p.until) p.mode = 'balanced';
    return p;
  }
  function goalPrefs(raw) {
    const target = minutes(raw?.target);
    const min = minutes(raw?.min);
    const label = ['deep','shallow','unknown'].includes(raw?.label) ? raw.label : 'auto';
    if (!target && !min && label === 'auto') return {};
    return {pace:{min:target && min > target ? 0 : min, target, label}};
  }
  // A daily ID owns that day's allocations. A carried goal retains the first
  // date and ID for reporting, even if its title changes in a later Plan.
  function goalOrigin(raw, date) {
    if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}:[-\w]{1,100}$/.test(raw)) return {};
    const first = raw.slice(0,10);
    return first < date && validDay(first) ? {origin:raw} : {};
  }
  const identity = (date, goal) => goal.origin || date + ':' + goal.id;

  // Run once on entry to a real day. A future plan is only a destination
  // when its date arrives. Never manufacture missed days during an absence.
  function carryGoals(days, date, newId) {
    const today = days[date];
    if (today?.goalCarry || !validDay(date)) return null;
    const earlier = Object.keys(days).filter(k=>k<date).sort();
    const last = earlier.findLastIndex(k=>days[k].goalCarry);
    // On first use of this version, start from the last saved Plan only.
    const sources = earlier.slice(last < 0 ? earlier.findLastIndex(k=>days[k].priorities?.length) : last);
    const active = new Map();
    for (const key of sources) {
      // Fold preplanned days visited only in the calendar into this one
      // pass. Later entries replace earlier settings, including completion.
      const positions = new Map();
      for (const goal of days[key].priorities || []) {
        const title = name(goal.text), n = positions.get(title) || 0;
        positions.set(title,n+1);
        const slot = n + '|' + title, previous = active.get(slot);
        if (goal.done) active.delete(slot);
        else active.set(slot,{goal,origin:goal.origin || previous?.origin || identity(key,goal)});
      }
    }
    if (!active.size && !today) return null;
    const priorities = [...(today?.priorities || [])];
    // Pair equal names one for one, preserving intentionally separate
    // same-day goals as well as today's manual settings and order.
    const available = new Map();
    priorities.forEach((g,i)=>{
      const title = name(g.text);
      if (!available.has(title)) available.set(title,[]);
      available.get(title).push(i);
    });
    let overflow = 0;
    for (const {goal,origin} of active.values()) {
      const i = available.get(name(goal.text))?.shift();
      if (i !== undefined) {
        if (!priorities[i].origin) priorities[i] = {...priorities[i],origin};
      } else if (priorities.length < 50) {
        priorities.push({id:newId(),text:goal.text,done:false,origin,...goalPrefs(goal.pace)});
      } else overflow++;
    }
    return {priorities,goalCarry:true,...(overflow ? {goalOverflow:overflow} : {})};
  }
  function uniqueTitle(day,title) {
    return (day?.priorities || []).filter(g => name(g.text) === title).length === 1;
  }
  function matches(day, snapshot, key, date, goal, destination) {
    if (key === date) return snapshot.id === goal.id;
    const title=name(goal.text);
    const origin=day?.priorities?.find(g=>g.id===snapshot.id);
    if (goal.origin && key>=goal.origin.slice(0,10)) return !!origin && identity(key,origin)===goal.origin;
    if (origin && destination?.priorities?.some(g=>g.origin===identity(key,origin))) return false;
    return !!origin && name(origin.text)===title && uniqueTitle(day,title) &&
      (!destination || uniqueTitle(destination,title));
  }
  function stepInfo(days, date, goal) {
    const title=name(goal.text);
    for (const key of Object.keys(days).filter(k => k <= date).sort().reverse()) {
      const day=days[key];
      for (let i=(day.goalSessions?.length||0)-1; i>=0; --i) {
        const session=day.goalSessions[i];
        if (!session.step) continue;
        const g=session.goals.find(x=>x.id===session.step.id);
        if (!g) continue;
        const origin=day.priorities?.find(x=>x.id===g.id);
        if (!goal.origin && key!==date && name(origin?.text||g.text)===title &&
            !matches(day,g,key,date,goal,days[date])) return null;
        if (matches(day,g,key,date,goal,days[date])) {
          return session.step.text ? {text:session.step.text, date:key, finished:origin?.done===true} : null;
        }
      }
    }
    return null;
  }
  function nextStep(days, date, goal) {
    return stepInfo(days,date,goal)?.text || '';
  }
  function consistency(days, keys, today) {
    const visible = new Set(), byOrigin = new Map(), byTitle = new Map();
    const columns = new Map(keys.map((k,i)=>[k,i]));
    for (const key of Object.keys(days).sort()) {
      const day = days[key], i = columns.get(key);
      const totals = new Map(), items = new Map((day.priorities||[]).map(g=>[g.id,g]));
      // The confirmed shares are the only source of time. A removed goal
      // still has a local snapshot, but can no longer be carried forward.
      for (const s of day.goalSessions || []) for (const g of s.goals) {
        if (!Number.isFinite(g.ms) || g.ms<=0) continue;
        totals.set(g.id,(totals.get(g.id)||0)+g.ms);
        if (!items.has(g.id)) items.set(g.id,g);
      }
      const counts=new Map(), reserved=new Set();
      for (const g of items.values()) {
        const title=name(g.text);
        counts.set(title,(counts.get(title)||0)+1);
        // A new task may reuse a carried goal's old title. Resolve explicit
        // links first so dragging either task cannot reassign past work.
        if (g.origin && byOrigin.has(g.origin)) reserved.add(byOrigin.get(g.origin));
      }
      const used=new Set();
      for (const g of items.values()) {
        const title=name(g.text), origin=identity(key,g);
        let row=byOrigin.get(origin);
        // Legacy records did not store links. Match only unambiguous titles,
        // never the position of two equally named goals in a reordered list.
        if (!row && !g.origin && counts.get(title)===1 && !reserved.has(byTitle.get(title))) row=byTitle.get(title);
        if (!row || used.has(row)) row={totalMs:0};
        used.add(row);
        byOrigin.set(key+':'+g.id,row);
        if (!byOrigin.has(origin)) byOrigin.set(origin,row);
        if (row.name!==title && byTitle.get(row.name)===row) byTitle.delete(row.name);
        row.name=title;
        if (counts.get(title)===1) byTitle.set(title,row);
        else byTitle.delete(title);
        const ms=totals.get(g.id)||0;
        row.totalMs+=ms;
        if (i===undefined) continue;
        if (!row.cells) {row.cells=keys.map(()=>null);visible.add(row);}
        row.title=g.text;
        const min=g.pace?.min, target=g.pace?.target;
        const status = day.habit?.mode === 'rest' && !ms && !g.done ? 'rest' :
          target && ms >= target * 60000 ? 'target' :
          min && ms >= min * 60000 ? 'minimum' :
          ms > 0 ? 'worked' : g.done ? 'done' : key < today ? 'missed' : 'planned';
        row.cells[i]={status,ms,done:!!g.done,id:g.id};
      }
    }
    return Array.from(visible,({title,cells,totalMs})=>({title,cells,totalMs}));
  }
  return {modes, normalize, profile, goalPrefs, goalOrigin, carryGoals, matches, stepInfo, nextStep, consistency};
});
