# Choosing break or work after the focus bell

Post-bell time and work feedback share a single check-in.

## Interaction

When a focus countdown reaches its deadline, the workspace remembers that
completion. The first click or keypress inside Metron captures the elapsed time.
At **60 seconds or less**, the existing action continues normally and the check
is cleared. Above 60 seconds, the check-in shows the extra-time choices
alongside the goals and rating. The preview updates until the first click or
keypress. Passive mouse movement, window focus and tab visibility do not
claim the user has returned. The app does not monitor input in other applications.

| Elapsed after focus | Choice | Result with a 5-minute scheduled break |
| --- | --- | --- |
| 3 minutes | Continue the break | Credit 3 minutes; start the remaining 2 minutes |
| 10 minutes | Next block | Credit the scheduled 5 minutes and record 5 extra minutes |
| Exactly 5 minutes | Next block | Finish the break without starting a zero-length timer |
| 3 minutes | Take the full break | Record 3 extra minutes, then start a full 5-minute break |
| 10 minutes | Take the full break | Record 10 extra minutes, then start a full 5-minute break |
| 10 minutes | Count as work | Add 10 minutes to focus; keep the complete 5-minute break available and all timers stopped |
| Any prompted interval | Don't count this time | Add no time and leave the next timer stopped |

The first click on a goal, note or rating still takes effect. Select goals
to reflect what actually happened. Choosing **Great**, **OK** or **Not good**
saves the check-in. If the rating comes before the time decision, it remains
selected and the time choice saves the check-in without a second rating.
Edits remain possible until both decisions are made.

For break choices, the approved break or next focus timer can start after the
check-in. **Count as work** and **Don’t count this time** keep the next timer
stopped. Opening the check-in or returning to a tab never approves a timer.
Escape does not silently confirm or discard a choice.

The interval ends at the **first interaction**. Time spent answering after
that first interaction is excluded. Natural expiry uses the
saved timer deadline, including when the page's visual update was delayed. The
feature follows the timer even when its sound is muted; it cannot establish
whether an audible bell was heard while the device was asleep.

## Accounting and persistence

Scheduled rest is consumed before overflow is added. Its original default
duration remains unchanged, and no elapsed minute is added twice to the program.
Break time never contributes to focus or Friends focus/show-up totals. Movable
future blocks shift for additional time using the existing break accounting.
Pinned commitments retain their anchors; overlaps are reported.

With no following scheduled rest, the break choice records an extra break; the
work choice still records focused work.
With no next focus block, it is recorded without starting another timer. If the
calendar day changed, the app records the interval without resuming yesterday's
plan. Additional time crossing midnight is split between local calendar dates,
and it does not move an unrelated new day's blocks.

Only a naturally completed focus countdown creates a pending return check.
Manually marking work done, a completed break, tiny-start timers, and old
completed history do not create one.

Pending timestamps, the selected choice and the intended next block are saved
with the workspace. The first timestamp stays frozen through reloads and saving
recovery. Crediting rest, appending any overflow and recording the intended
continuation save together; a failed save rolls the transition back. A stale
answer cannot record the same interval again. The next timer is validated against
the original day and plan before it starts. A newer active timer is preserved.

## Explicit work credit

The app never assumes that unobserved time was work. **Count as work** is the
user's explicit confirmation that they kept working after the bell. It records
the entire frozen interval exactly once, without consuming any scheduled rest.

- Confirmed work is saved in an independent daily `workLog`, with interval
  timestamps, event and completion IDs, and a source block title snapshot.
  Duration is derived from the timestamps. Repeated events cannot add it twice.
- The source block's `trackedMs` remains timer-observed work. Daily focus and
  show-up totals add the work log once; break totals stay unchanged. Optional
  Friends sharing receives the increased aggregate time only.
- Program time grows by the confirmed work. The source interval can expand and
  eligible subsequent blocks move. Started and pinned commitments retain their
  anchors; any resulting overlap is reported.
- Intervals crossing midnight are split at actual local calendar boundaries.
  Later-day parts contribute to that date's focus and program totals without
  moving unrelated blocks on the new day.
- Pending goal feedback includes the confirmed work in its equal split. For
  example, 25 timer minutes plus 10 confirmed minutes gives 35 minutes, or
  17 minutes 30 seconds each for two selected goals. Goals belong to the source
  block's checklist even when some confirmed work belongs to the next date.
- The allocation preview refreshes while keeping an existing note and selected
  goals. If an already-answered completion is recovered, an existing goal
  allocation is enlarged using its saved selection and title snapshots, without
  changing the rating or inferring new goals.
- Work records survive workspace backups, later countdown runs and erasing
  optional planner learning. They are separate from the optional learning
  engine's observed timer context.

Work accounting, any saved goal-allocation update, and clearing the return
prompt are one local save. A failed write restores the previous state and keeps
the frozen interval available for recovery and retry. No work timer or break
timer starts as a side effect of this choice.

## Implementation and checks

`static/workspace.js` owns the pending state, normalization, accounting and
continuation. `static/focus-return.js` captures deliberate interaction and mounts
the time controls in `static/completion-feedback.js` when the date, block ID and
completion token match. A separate recovery dialog remains available for an
already-answered completion, a different pending completion or a failed
timer continuation. An interaction aimed at the background behind a newly
opened check-in cannot operate those controls. Draft ratings are scoped to
the current workspace and return token. A failed time decision leaves the
draft available for retry. Once time is accounted for, a failed feedback
save can be retried without accounting for the interval again.

The integration suite exercises the real local app scripts with a controlled
clock and local resource loading. It covers threshold boundaries, short/full/
exhausted/ignored breaks, first-gesture interception, frozen timestamps, required
feedback, reload, backup, failed saves, cross-tab resolution, pinned commitments,
midnight, and protection of another active timer. Native dialog layout and
physical audio playback are outside these automated DOM checks.

Release **20261210.3** passed **323 automated checks**, with no failures or
skips. This includes 12 work-return integration cases, 3 Friends accounting
cases, and 8 new goal-order cases. The original break-only release passed 275 checks, including
27 return-flow cases. `tests/focus-return-work-workspace.test.cjs` adds work-specific
coverage for exact attribution, goals and draft preservation, scheduled rest,
midnight, retries, cross-tab deduplication, stale plans, pinned commitments,
restart and learning erasure. Friends core tests verify the aggregate-only
contract and local-day allocation of confirmed work.
