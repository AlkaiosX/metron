# Actual break time in the program

Release **20261207.6**.

## What the user sees

**BREAK** still pauses work without a countdown. Its banner now shows elapsed
break time. That elapsed time is included in the program total while the break
is open and saved when the user chooses a reason and continues. A read-only
calendar entry shows the actual pause; it does not create a second work timer.

The interrupted work countdown retains exactly the same remaining milliseconds.
Future movable blocks shift later to make room for the pause. Program duration
and break duration include this time; focused-work time, the focus guide and
Friends focus/show-up totals do not.

| Action | Program behavior |
| --- | --- |
| Take an extra 7-minute BREAK during work | Add 7 minutes of break time and delay eligible later blocks |
| A planned 10-minute break ends; choose Not yet, then return 7 minutes later | Show 10 minutes planned + 7 minutes extra = 17 minutes total |
| Choose I'm ready directly, without Not yet | Resume without adding the time spent waiting on the readiness prompt |
| Choose Not yet after a tiny-start timer | Keep waiting; do not turn that wait into scheduled break time |

Choosing **Not yet** for a scheduled break makes the extension explicit. Its
origin is the original break completion time, so a delayed answer, repeated
Not yet, or reload does not reset the extra-time counter. Returning commits the
extension once. Changing an extended scheduled break into an open BREAK preserves
the elapsed extension without counting it again.

## Calendar and defaults

The default work and rest durations stay unchanged. A 10-minute break with 7 extra
minutes retains its 10-minute default and a separate 7-minute extension. Saving
the plan as a template therefore keeps the original default durations for future
days. Manually ending a break early also does not invent untracked minutes: the
actual-break total uses observed timer time, separately from its planned default.

Generated quick-plan intervals have explicit start anchors. This release moves
eligible future anchors as well as floating intervals, and derives grouped
calendar geometry from the resulting child slots. Pinned commitments and already
started intervals keep their start times. If the delay reaches such an anchor,
the app retains it and reports any resulting overlap instead of moving it silently.

Calendar boundaries use whole minutes. Each block's accumulated extension is
rounded upward once for its calendar boundary: two 30-second extensions of the
same block add one calendar minute. Exact elapsed milliseconds remain available
for program and actual-break totals. At the supported calendar horizon, visible
movement is bounded and the app reports overflow while retaining the actual time.

While an open break or explicit scheduled-break extension is active, structural
edits to the affected program stay pending until the break is continued. Editor
drafts are kept, and unrelated future days can still be planned.
This prevents a live preview offset from being saved and then added a second time.
The calendar may still show the projected result while the break is running.

## Local records and recovery

Actual pause accounting is stored in each day's `breakLog`, independently of the
optional feedback history and its notes. Erasing planner feedback or deleting a
break reason does not remove already recorded program time. The actual-time
ledger has no 180-day feedback-retention cutoff. It is included in the normal
workspace backup and is removed by clearing or replacing that workspace.

Intervals crossing local midnight are split into the corresponding local days,
including daylight-saving changes. The original work interval is not resumed
on a later day, and its old scheduling anchor cannot displace an unrelated new
day's plan.

Previously saved break-feedback records are not replayed into the calendar after
the update. New returns and extensions use the new accounting. An open break
already present when the update loads keeps its original elapsed start and can
be continued normally.

Every committed event has a stable token. Repeated clicks, reloads, cross-tab
updates and retries do not duplicate it. The calendar update, recorded interval
and timer return save together. On a failed save, the pending break and original
schedule remain available for recovery, and work does not resume prematurely.

## Implementation and validation

`static/break-time-core.js` exposes pure helpers for ledger normalization, local-day
splitting and schedule reflow. A record stores token, event token, kind, actual
start/end, derived duration, optional block identity and before/inside placement.
Blocks retain separate `breakExtraMs` and `breakBeforeMs`; their default `minutes`,
remaining countdown and tracked work are preserved. More than 2,000 ledger
records per day or 2,000 day splits are rejected instead of silently losing time.

Validation: **248/248 automated tests passed**, with no failures or skips
(215 existing checks, 10 core checks and 23 new integration cases/subcases). Core tests cover exact durations, local midnight, 23-/25-hour daylight-saving
days, deduplication, generated anchors, protected anchors, rounding and overflow.
Workspace tests cover manual pauses, scheduled extensions, reload, backup,
recovery, actual-time preservation and exclusion from focused-time totals.
Real Chromium checks passed at **1280 × 900** and **390 × 844**, including the
portable file opened directly through `file://`. Manual and extended breaks,
Minimal/Full/Plan displays, shifted group editors and reload were checked. No
uncaught page errors, external requests or horizontal overflow were observed.
Physical Safari and the macOS wrapper were not independently tested.
