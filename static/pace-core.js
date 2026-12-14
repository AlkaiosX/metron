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
  // An ID identifies a particular day's goal. Only identical titles connect different
  // dates. Never move a time allocation or completion flag between IDs.
  function uniqueTitle(day,title) {
    return (day?.priorities || []).filter(g => name(g.text) === title).length === 1;
  }
  function matches(day, snapshot, key, date, goal, destination) {
    if (key === date) return snapshot.id === goal.id;
    const title=name(goal.text);
    const origin=day?.priorities?.find(g=>g.id===snapshot.id);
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
        if (key!==date && name(origin?.text||g.text)===title &&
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
    const rows = new Map();
    keys.forEach((key,i) => {
      const day = days[key];
      if (!day?.priorities?.length) return;
      const totals = new Map(), occurrences = new Map();
      for (const s of day.goalSessions || []) for (const g of s.goals) totals.set(g.id,(totals.get(g.id)||0)+g.ms);
      for (const g of day.priorities) {
        const n = name(g.text), order = occurrences.get(n) || 0;
        occurrences.set(n,order+1);
        const id = order + '|' + n;
        if (!rows.has(id)) rows.set(id, {title:g.text, cells:keys.map(() => null)});
        const min = g.pace?.min, target = g.pace?.target, ms = totals.get(g.id)||0;
        const status = day.habit?.mode === 'rest' && !ms && !g.done ? 'rest' :
          target && ms >= target * 60000 ? 'target' :
          min && ms >= min * 60000 ? 'minimum' :
          ms > 0 ? 'worked' : g.done ? 'done' : key < today ? 'missed' : 'planned';
        rows.get(id).cells[i] = {status, ms, done:g.done, id:g.id};
      }
    });
    return [...rows.values()];
  }
  return {modes, normalize, profile, goalPrefs, matches, stepInfo, nextStep, consistency};
});
