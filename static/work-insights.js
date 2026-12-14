/* Local, read-only summaries. The goal ledger labels recorded work, never adds
   time. Optional interval feedback is read only while planner learning is on. */
(function (root) {
  'use strict';
  const WORK = new Set(['writing', 'analysis', 'reading', 'planning']);
  const list = x => Array.isArray(x) ? x : [];
  const ms = x => Number.isFinite(x) && x > 0 ? x : 0;
  const timestamp = key => Date.parse(key + 'T12:00:00Z');
  const shift = (key, n) => new Date(timestamp(key) + n * 86400000).toISOString().slice(0, 10);
  const valid = key => typeof key === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(key) &&
    key >= '1900-01-01' && key <= '2200-12-31' && Number.isFinite(timestamp(key)) && shift(key, 0) === key;
  const dayCount = n => n + (n === 1 ? ' day' : ' days');
  const blocks = day => [...list(day.blocks), ...list(day.replannedBlocks)].filter(b => WORK.has(b?.type));
  const id = (key, block, token) => key + '/' + block + '/' + token;
  const enabled = state => state?.assistant?.consent?.enabled === true;
  function journal(state, from, date) {
    const records = new Map();
    if (enabled(state)) for (const row of list(state.assistant.feedback).slice(-2000)) {
      if (row?.scope !== 'interval' || row.date < from || row.date > date || ![-1, 0, 1].includes(row.rating)) continue;
      records.set(id(row.date, row.targetId, ''), row);
    }
    return records;
  }
  function feedback(records, key, block, session) {
    const marker = block?.completionFeedback;
    if (!marker?.token || block.done === false || !ms(marker.completedAt) || !ms(marker.answeredAt) ||
        marker.answeredAt < marker.completedAt || (block.completedAt != null && block.completedAt !== marker.completedAt)) return null;
    if (session && (marker.token !== session.token || marker.completedAt !== session.completedAt)) return null;
    const row = records.get(id(key, block.id, ''));
    // A block can run more than once. Ignore a journal entry from an older run.
    return row && row.updatedAt >= marker.completedAt && row.rating === marker.rating ? row : null;
  }

  const tips = Object.freeze({
    unclear: ['Unclear next step', 'Write one concrete next step before you stop.'],
    large: ['Task too large', 'Start with two minutes on one small piece.'],
    distraction: ['Distractions', 'Silence notifications for the first block.'],
    energy: ['Low energy or overload', 'Try a shorter first block and keep the break.'],
    cue: ['Starting cue did not fit', 'Start right after a routine you already follow.'],
    other: ['Another obstacle', 'Leave the first file ready for your next start.']
  });
  const tags = {tired:'energy', too_long:'energy', distracted:'distraction', interrupted:'distraction',
    some_distraction:'distraction', unclear:'unclear'};
  function obstacle(state, date, match) {
    if (!valid(date)) return null;
    const days = new Map(), tagged = new Map(), records = journal(state, shift(date, -6), date);
    const add = (bag, name, key) => {
      if (!bag.has(name)) bag.set(name, new Set());
      bag.get(name).add(key);
    };
    for (let i = 0; i < 7; i++) {
      const key = shift(date, -i), day = state?.days?.[key];
      if (!day) continue;
      let related = !match;
      const addTags = row => {
        for (const tag of list(row?.tags)) if (Object.hasOwn(tags, tag)) add(tagged, tags[tag], key);
      };
      if (match) {
        const sources = new Map(blocks(day).map(b => [b.id, b]));
        for (const s of list(day.goalSessions)) {
          const goals = list(s?.goals).filter(g => ms(g?.ms) > 0);
          if (!goals.some(g => match(day, g, key))) continue;
          related = true;
          if (goals.length === 1 && records.size) addTags(feedback(records, key, sources.get(s.blockId), s));
        }
      } else if (records.size) {
        // A global reminder can use an answered interval even when the user
        // chose no goal or the block predates the allocation ledger.
        for (const block of blocks(day)) addTags(feedback(records, key, block));
      }
      const friction = day.habit?.friction;
      if (related && Object.hasOwn(tips, friction)) add(days, friction, key);
    }
    const bag = tagged.size ? tagged : days;
    // In a tie, prefer the most recently reported reason. One vote per date.
    const top = [...bag].sort((a, b) => b[1].size - a[1].size)[0];
    if (!top) return null;
    const [kind, dates] = top, [name, action] = tips[kind];
    const context = bag === tagged ? (match ? 'This goal’s check-ins' : 'Block check-ins') :
      (match ? 'Daily check-ins on days with this goal' : 'Daily check-ins');
    return {id:kind, action, days:dates.size, reason:context + ' · ' + name + ' on ' + dayCount(dates.size) + '.'};
  }

  // Compare local start hours in the last eight weeks. Give dates equal weight
  // within a window so a single long day cannot dominate the ranking.
  function bestHours(rows, on) {
    if (!on) return {peak:null, peakNote:'Enable planner learning for future deep-work ratings by start time.'};
    const bins = new Map();
    for (const row of rows) {
      const start = Math.floor(row.start / 120) * 2;
      if (!bins.has(start)) bins.set(start, []);
      bins.get(start).push(row);
    }
    const scores = [];
    for (const [start, items] of bins) {
      const days = new Map();
      for (const item of items) {
        const d = days.get(item.key) || {sum:0, n:0};
        d.sum += item.rating; d.n++;
        days.set(item.key, d);
      }
      if (items.length < 4 || days.size < 3) continue;
      const mean = [...days.values()].reduce((s, d) => s + d.sum / d.n, 0) / days.size;
      const hour = h => String(h).padStart(2, '0') + ':00';
      scores.push({label:hour(start) + '–' + hour(start + 2), count:items.length, days:days.size,
        great:items.filter(i => i.rating === 1).length, mean});
    }
    if (scores.length < 2) return {peak:null, peakNote:'Need 4 timed, deep-only ratings across 3 days in each of two start windows. ' +
      rows.length + ' eligible in 8 weeks.'};
    scores.sort((a, b) => b.mean - a.mean);
    const [peak, next] = scores;
    if (peak.mean - next.mean < 0.25) return {peak:null, peakNote:'Similar deep-work ratings across start windows · ' +
      rows.length + ' eligible blocks in 8 weeks.'};
    return {peak, peakNote:'Highest-rated deep starts · ' + peak.label + ' · ' + peak.count + ' blocks on ' +
      dayCount(peak.days) + ' in 8 weeks. Based on how the blocks felt.'};
  }

  const trials = Object.freeze({
    'deep-first':'Do one deep block before checking messages.',
    'one-goal':'Pick one small finish line for each day.',
    'next-step':'Leave a next step at the end of each workday.'
  });
  function experimentTitle(id) {
    if (typeof id !== 'string') return '';
    if (Object.hasOwn(tips, id)) return tips[id][1];
    return Object.hasOwn(trials, id) ? trials[id] : '';
  }
  function experiment(prior, issue) {
    const trial = (id, reason) => ({id, title:experimentTitle(id), reason});
    if (issue) return trial(issue.id, 'Last week · ' + issue.reason);
    if (prior.deepMs > 0 && prior.shallowMs > prior.deepMs && prior.days >= 2)
      return trial('deep-first', 'Last week had more shallow than deep time across ' + dayCount(prior.days) + ' of work.');
    if (prior.goals >= 2 && prior.done < prior.goals / 2)
      return trial('one-goal', 'Last week you marked ' + prior.done + ' of ' + prior.goals + ' goals done.');
    return trial('next-step', 'Try it for a week and compare the same weekdays.');
  }

  function recordedAdmin(day) {
    return [...list(day.blocks), ...list(day.replannedBlocks)]
      .reduce((n, b) => n + (b?.type === 'admin' ? ms(b.trackedMs) : 0), 0);
  }
  function report(state, date, labelFor, focusTime, adminTime = recordedAdmin) {
    if (!valid(date)) throw new RangeError('Choose a valid calendar date.');
    const monday = shift(date, -(new Date(timestamp(date)).getUTCDay() + 6) % 7);
    const previous = shift(monday, -7), from = shift(date, -55), days = state?.days || {};
    const records = journal(state, from, date), ratings = [], daily = new Map();
    // Post-bell work follows the local date in the work log, even when the
    // original goal session belongs to yesterday's checklist.
    const extras = new Map(), incoming = new Set();
    for (const key of Object.keys(days)) {
      if (key < previous) continue;
      for (const row of list(days[key]?.workLog)) {
        if (!row || !ms(row.durationMs) || row.sourceDate > key) continue;
        const k = id(row.sourceDate, row.sourceBlockId, row.completionToken);
        if (!extras.has(k)) extras.set(k, []);
        extras.get(k).push({key, ms:row.durationMs});
        if (key <= date && row.sourceDate < previous && valid(row.sourceDate)) incoming.add(row.sourceDate);
      }
    }
    for (let i = 0; i < 56; i++) incoming.add(shift(date, -i));
    for (let key = previous; key <= date; key = shift(key, 1)) {
      const day = days[key], goals = list(day?.priorities);
      const focusMs = day ? ms(focusTime(day, key)) : 0, adminMs = day ? ms(adminTime(day, key)) : 0;
      const totalMs = focusMs + adminMs;
      daily.set(key, {totalMs, focusMs, adminMs, deepMs:0, shallowMs:0, days:Number(totalMs > 0), goals:goals.length,
        done:goals.filter(g => g?.done === true).length, rated:0, great:0});
    }
    for (const key of incoming) {
      const day = days[key];
      if (!day || !day.goalSessions?.length) continue;
      const sources = new Map(blocks(day).map(b => [b.id, {block:b, left:ms(b.trackedMs)}]));
      const seen = new Set();
      for (const s of list(day.goalSessions)) {
        if (!s?.token || seen.has(s.token) || !ms(s.totalMs)) continue;
        seen.add(s.token);
        const origin = sources.get(s.blockId), pieces = extras.get(id(key, s.blockId, s.token)) || [];
        const timed = Math.min(origin?.left || 0, Math.max(0, s.totalMs - pieces.reduce((n, p) => n + p.ms, 0)));
        if (origin) origin.left -= timed;
        const row = feedback(records, key, origin?.block, s);
        if (!daily.has(key) && !pieces.length && !row) continue;
        const goals = list(s.goals);
        if (!goals.length || goals.length > 50 || goals.some(g => !ms(g?.ms))) continue;
        if (Math.abs(goals.reduce((n, g) => n + g.ms, 0) - s.totalMs) > 0.001) continue;
        const labels = goals.map(g => labelFor(day, g, key));
        if (timed || pieces.length) {
          let left = s.totalMs;
          for (const piece of [{key, ms:timed}, ...pieces]) {
            const target = daily.get(piece.key), amount = Math.min(left, piece.ms);
            left -= amount;
            if (!target || !amount) continue;
            goals.forEach((g, i) => {
              const share = amount * (g.ms / s.totalMs);
              if (labels[i] === 'deep') target.deepMs += share;
              if (labels[i] === 'shallow') target.shallowMs += share;
            });
          }
        }
        const c = row?.context;
        if (!timed || !labels.every(x => x === 'deep') || !c || c.category !== 'work' ||
          !['timer','confirmed'].includes(c.basis) || !Number.isInteger(c.start) || c.start < 0 ||
          !ms(c.duration) || c.start + c.duration > 1440) continue;
        ratings.push({key, start:c.start, rating:row.rating});
        if (daily.has(key)) {
          daily.get(key).rated++;
          if (row.rating === 1) daily.get(key).great++;
        }
      }
    }
    for (const d of daily.values()) {
      // Only focus time can be divided between goals. Explicit Admin blocks
      // are added as shallow work after applying each date's focus limit.
      d.deepMs = Math.min(d.focusMs, d.deepMs);
      d.shallowMs = d.adminMs + Math.min(d.focusMs - d.deepMs, d.shallowMs);
    }
    function sum(start, end) {
      const out = {totalMs:0, focusMs:0, adminMs:0, deepMs:0, shallowMs:0, days:0, goals:0, done:0, rated:0, great:0};
      for (const [key, d] of daily) {
        if (key < start || key > end) continue;
        for (const prop of Object.keys(out)) out[prop] += d[prop];
      }
      out.deepMs = Math.min(out.totalMs, out.deepMs);
      out.shallowMs = Math.min(out.totalMs - out.deepMs, out.shallowMs);
      out.unknownMs = Math.max(0, out.totalMs - out.deepMs - out.shallowMs);
      out.deepPct = out.totalMs ? Math.round(100 * out.deepMs / out.totalMs) : 0;
      return {...out, from:start, to:end};
    }
    const lastSunday = shift(monday, -1);
    return {today:sum(date, date), week:sum(monday, date), previous:sum(previous, shift(date, -7)),
      ...bestHours(ratings, enabled(state)), obstacle:obstacle(state, date),
      experiment:experiment(sum(previous, lastSunday), obstacle(state, lastSunday))};
  }

  const api = Object.freeze({report, obstacle, experimentTitle});
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MetronWorkInsights = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
