/* Privacy-limited summaries for Friends. No network, storage, or workspace mutations. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MetronFriendsCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MINUTE_MS = 60000;
  const MAX_COUNTER_MS = 7 * 24 * 60 * MINUTE_MS;
  const MAX_FOCUS_MS = 720 * MINUTE_MS;
  const MAX_ENTRY_MS = 2 * MINUTE_MS;
  const FOCUS_TYPES = new Set(['writing', 'analysis', 'reading', 'planning']);
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const own = (value, key) => record(value) && Object.prototype.hasOwnProperty.call(value, key)
    ? value[key] : undefined;

  // Only numbers are accepted. Strings, NaN, Infinity, and negative values never add time.
  function counter(value) {
    return typeof value === 'number' && Number.isFinite(value) && value > 0
      ? Math.min(MAX_COUNTER_MS, Math.floor(value)) : 0;
  }

  function dateKey(date = new Date()) {
    if (typeof date === 'number') date = new Date(date);
    if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return null;
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function validDate(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)
      || key < '1900-01-01' || key > '2200-12-31') return false;
    // Local noon avoids DST transitions around midnight in supported calendar operations.
    return dateKey(new Date(`${key}T12:00:00`)) === key;
  }

  function shiftDate(key, offset) {
    if (!validDate(key) || !Number.isInteger(offset)) return null;
    const date = new Date(`${key}T12:00:00`);
    date.setDate(date.getDate() + offset);
    return dateKey(date);
  }

  function monday(key) {
    if (!validDate(key)) return null;
    const date = new Date(`${key}T12:00:00`);
    return shiftDate(key, -((date.getDay() + 6) % 7));
  }

  function moment(value) {
    // The optional argument is an epoch time, not data from the workspace.
    return typeof value === 'number' && Number.isFinite(value) && validDate(dateKey(value))
      ? value : Date.now();
  }

  function timezone() {
    try {
      const value = Intl.DateTimeFormat().resolvedOptions().timeZone;
      return typeof value === 'string' && value.length >= 1 && value.length <= 80 ? value : 'UTC';
    } catch (_) { return 'UTC'; }
  }

  function add(total, amount) { return Math.min(MAX_COUNTER_MS, total + counter(amount)); }

  // Confirmed post-bell work is stored independently of timer counters. Read
  // only valid parts of this local calendar day, never trust imported totals,
  // and do not send the source block, title, or completion identity to Friends.
  function confirmedWorkTime(raw, date, now) {
    if (!Array.isArray(raw) || !validDate(date)) return 0;
    const [year, month, day] = date.split('-').map(Number);
    const start = new Date(year, month - 1, day).getTime();
    const end = new Date(year, month - 1, day + 1).getTime();
    const idOK = value => typeof value === 'string' && /^[-\w]{1,100}$/.test(value);
    const seen = new Set();
    let total = 0;
    for (const item of raw.slice(0, 2000)) {
      if (!record(item) || !idOK(item.eventToken)
        || item.token !== item.eventToken + '-' + date || seen.has(item.eventToken)
        || !validDate(item.sourceDate) || item.sourceDate > date
        || !idOK(item.sourceBlockId) || !idOK(item.completionToken)
        || item.blockId !== (item.sourceDate === date ? item.sourceBlockId : '')
        || !Number.isSafeInteger(item.startedAt) || !Number.isSafeInteger(item.endedAt)
        || item.startedAt <= 0 || item.startedAt < start || item.startedAt >= end
        || item.endedAt <= item.startedAt || item.endedAt > end
        || item.startedAt > now + MINUTE_MS || item.endedAt > now + MINUTE_MS) continue;
      seen.add(item.eventToken);
      total = add(total, item.endedAt - item.startedAt);
    }
    return total;
  }

  function dayTotals(day, date, now) {
    const totals = { focusMs: 0, manualMs: 0, entryMs: 0 };
    if (!record(day)) return totals;
    if (Array.isArray(day.blocks)) {
      // These match the workspace's normalized collection bounds.
      for (const block of day.blocks.slice(0, 160)) {
        if (record(block) && FOCUS_TYPES.has(block.type)) totals.focusMs = add(totals.focusMs, block.trackedMs);
      }
    }
    if (Array.isArray(day.replannedBlocks)) {
      for (const block of day.replannedBlocks.slice(0, 500)) {
        if (record(block) && FOCUS_TYPES.has(block.type)) totals.focusMs = add(totals.focusMs, block.trackedMs);
      }
    }
    totals.focusMs = add(totals.focusMs, confirmedWorkTime(day.workLog, date, now));
    if (Array.isArray(day.manualSessions)) {
      for (const session of day.manualSessions.slice(0, 1000)) {
        if (record(session)) totals.manualMs = add(totals.manualMs, session.ms);
      }
    }
    totals.entryMs = counter(own(day.habit, 'entryTrackedMs'));
    return totals;
  }

  function timerSegment(raw, type, now, latestDate) {
    if (!record(raw) || !validDate(raw.date) || raw.date > latestDate
      || (type !== 'focus' && type !== 'entry')) return null;
    const start = raw.startedAt, end = raw.deadline;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start <= 0
      || start > now + MINUTE_MS || end <= start
      || end - start > (type === 'focus' ? MAX_FOCUS_MS : MAX_ENTRY_MS)) return null;
    return { date: raw.date, startedAt: start, deadline: end, type };
  }

  function activeSegment(state, now, today) {
    if (!record(state)) return null;
    const days = own(state, 'days');
    const rawFocus = own(state, 'timer');
    // Core permits only one timer. A focus/break timer takes precedence over entry time.
    if (rawFocus) {
      const timer = timerSegment(rawFocus, 'focus', now, today);
      const day = timer && own(days, timer.date);
      const block = Array.isArray(day?.blocks)
        ? day.blocks.slice(0, 160).find(item => record(item) && item.id === rawFocus.blockId) : null;
      if (!timer || !block || block.done === true || !FOCUS_TYPES.has(block.type)
        || !Number.isInteger(block.minutes) || block.minutes < 1 || block.minutes > 720
        || typeof block.remainingMs !== 'number' || !Number.isFinite(block.remainingMs)
        || Math.abs(timer.deadline - timer.startedAt - block.remainingMs) > 2
        || timer.deadline - timer.startedAt > block.minutes * MINUTE_MS + 1) return null;
      return timer;
    }
    const rawEntry = own(state, 'entryTimer');
    const timer = timerSegment(rawEntry, 'entry', now, today);
    const habit = timer && own(own(days, timer.date), 'habit');
    if (!timer || !record(habit) || ![1, 2].includes(habit.entryMinutes)
      || typeof habit.remainingMs !== 'number' || !Number.isFinite(habit.remainingMs)
      || Math.abs(timer.deadline - timer.startedAt - habit.remainingMs) > 2
      || timer.deadline - timer.startedAt > habit.entryMinutes * MINUTE_MS + 1) return null;
    return timer;
  }

  function buildSummary(state, now = Date.now()) {
    now = moment(now);
    const today = dateKey(now), start = monday(today), end = shiftDate(start, 6);
    const days = own(state, 'days');
    const summary = {
      today: { date: today, ...dayTotals(own(days, today), today, now) },
      week: { start, end, focusMs: 0, manualMs: 0, entryMs: 0 },
      active: activeSegment(state, now, today),
      timezone: timezone()
    };
    for (let offset = 0; offset < 7; offset++) {
      const key = shiftDate(start, offset);
      // Future plans do not contribute recorded work, even in a malformed backup.
      if (key > today) break;
      const totals = dayTotals(own(days, key), key, now);
      for (const field of ['focusMs', 'manualMs', 'entryMs']) {
        summary.week[field] = add(summary.week[field], totals[field]);
      }
    }
    return summary;
  }

  function settledTotal(value) {
    return record(value) ? counter(value.focusMs) + counter(value.manualMs) + counter(value.entryMs) : 0;
  }

  function displayTotals(summary, now = Date.now()) {
    now = moment(now);
    const today = own(summary, 'today'), week = own(summary, 'week');
    const hasToday = record(today) && validDate(today.date);
    const hasWeek = record(week) && validDate(week.start) && shiftDate(week.start, 6) === week.end;
    let todayMs = hasToday ? settledTotal(today) : 0;
    let weekMs = hasWeek ? settledTotal(week) : 0;
    const raw = own(summary, 'active');
    const segment = hasToday && record(raw) ? timerSegment(raw, raw.type, now, today.date) : null;
    let active = false;
    if (segment) {
      const elapsed = Math.min(Math.max(0, now - segment.startedAt), segment.deadline - segment.startedAt);
      if (segment.date === today.date) todayMs += elapsed;
      if (hasWeek && segment.date >= week.start && segment.date <= week.end) weekMs += elapsed;
      active = now >= segment.startedAt && now < segment.deadline;
    }
    // Dates remain those of the snapshot; callers must label stale dates, not call them today.
    return { todayMs: Math.floor(todayMs), weekMs: Math.floor(weekMs), active };
  }

  function formatDuration(ms) {
    const safe = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : 0;
    const minutes = Math.floor(safe / MINUTE_MS);
    if (safe > 0 && minutes === 0) return '<1m';
    return minutes >= 60 ? `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ''}` : `${minutes}m`;
  }

  return Object.freeze({ buildSummary, displayTotals, formatDuration, dateKey, validDate, shiftDate, monday, MAX_COUNTER_MS });
});
