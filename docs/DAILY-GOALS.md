# Daily goals and focus attribution

## Planning

**Plan** starts with a manually written checklist. **Today**, **Tomorrow**, and the date picker select the checklist being edited. This selection is independent of the focus timer's day: writing tomorrow's goals does not pause, move, or restart today's work. Creating a checklist for a previously unopened day does not create timer blocks.

Add, edit, complete, reopen, or remove goals. Each day supports 50 goals with up to 300 characters each. Existing `day.priorities` entries retain their IDs, text and completion state and appear in Plan. Notes and the day's overall direction stay in Notes. Quick plans, work/break rhythms, the calendar and detailed editors remain available under **Focus schedule**; its heading shows its own schedule date.

Goals stay on the day chosen by the user. There is no automatic rollover or automatic completion. A completed checkbox means the user considers that goal finished; it is separate from time recorded and from the daily time percentage.

## Set the priority order

Drag a goal by its handle to move it higher or lower in the checklist. The top
of the list represents the user's highest priorities. Mouse and touch gestures
use the same handle; the rest of the row keeps its normal checkbox, editing and
page-scrolling behavior. With the handle focused, the up/down arrow keys move
that goal one position and keep keyboard focus on it. Home and End move it to
the top or bottom of the list.

The saved order is specific to the selected day and survives reloads and
workspace backups. New goals are appended to the list; completing a goal does
not move it automatically. The next block feedback picker follows this order.
Reordering preserves goal identities, completion checks and all recorded time
allocations, and does not change or pause a running timer.

Dragging previews the order and saves only when the goal is dropped. Escape or
a cancelled gesture restores the saved order. Save or cancel a goal's text edit
before dragging. If the day, workspace or list changes during a gesture, the
stale reorder is cancelled rather than replacing that newer list. Failed saves
restore the prior order and leave local-saving recovery available.

## At the start of a focus block

**Today’s direction** uses the focus date, even while Plan is showing another day.
The first three goals appear above the timer in priority order. Open the question
or **All goals** to see the full list, including completed goals. Selecting a
button immediately sets one main goal. Select the title to change it or use
**Clear selection** to leave the goal open. During a break the label **Next focus**
identifies the upcoming focus block when it is next in the plan.

**Something else** adds a goal and selects it in one save. Matching text reuses
the existing goal after trimming, Unicode normalisation and conversion to lowercase. A
failed save keeps the earlier goal and the draft text. The same daily limit of
50 goals and 300 characters per title applies.

A direction is optional. It does not start or pause the timer. Existing start
shortcuts still work. The day’s deliverable in Notes and its completion check
are independent. A new block starts with its own selection. Pausing and resuming
preserve it, while restarting or reopening a completed countdown clears it.

## At the end of a focus block

The check-in shows **What did you work on?** and the planned goal. If it is
still listed and the block has recorded time, it starts selected. You can
deselect it or choose other goals. Your rating saves the actual selection and
optional note once. If more than a minute has passed since the bell, the same
form shows how to count that time. A rating chosen first stays selected while
you decide. See [return timing](FOCUS-RETURN.md).

| Recorded focus | Selected goals | Allocation |
| --- | --- | --- |
| 25 minutes | One | 25 minutes to that goal |
| 25 minutes | Two | 12 minutes 30 seconds to each |
| 25 minutes | Three | 8 minutes 20 seconds to each |
| 25 minutes | None | No time allocated to goals |
| No recorded time | Any | No invented minutes; selection is disabled |

The allocation uses actual focus recorded during this run of the block. It excludes paused time, breaks, time spent answering feedback, tiny-start time and separately logged untimed work. Post-bell time is also excluded unless the user explicitly chooses **Count as work** in the check-in. That confirmation adds the frozen interval to this block’s goal allocation: 25 minutes on the timer plus 10 confirmed minutes gives 35 minutes, or 17 minutes 30 seconds each for two goals. Completing an unfinished block early allocates only its observed focus. Marking an untouched block Done still allows a rating but allocates no time.

Goal selection never marks a goal complete. Completed goals remain selectable if the user did further work on them. Selecting goals does not add to or change the app's recorded focus totals, schedule, break accounting, time guide or Friends totals: it labels part of the focus already recorded.

## Accounting and history

- `block.intendedGoal` holds the selected ID and title. Checklist edits update it until the countdown begins. Each saved session preserves its own copy separately from the credited goals. Removing an active goal cannot credit a missing item.
- `block.goalRunStartMs` records the cumulative-focus baseline for this countdown run, independently of optional learning consent.
- `completionFeedback.goalDurationMs` freezes this run's elapsed focus at completion. A restarted or reopened countdown begins a new baseline, so earlier completed work cannot be credited again.
- Each day stores `goalSessions`, keyed by the unique completion token. A record contains the source block ID, completion timestamp, total observed focus, and selected goal IDs with title snapshots and equal millisecond shares.
- An empty selection stores an empty allocation record. It does not silently assign the duration to any goal.
- Shares retain fractional milliseconds where necessary. The final floating-point remainder preserves the exact summed duration; the UI presents readable time rather than rounding every goal to whole minutes.
- Checklist rows show accumulated attributed time. Removing a goal preserves its recorded time and title snapshots in **Previously logged goals**. Deleting a feedback record, erasing optional learning, replanning, or subsequently removing a source block does not erase goal history.
- Feedback always uses its source block's goals, including completions crossing midnight or feedback answered while a different checklist day is selected. Confirmed work after midnight contributes to the actual local date’s daily focus total, while its goal allocation remains associated with the source block’s checklist.

## Saving, migration and recovery

Rating, optional note and goal allocation are saved together. A failed write or local-tab conflict restores the pending marker and prior ledger, retains drafts, and leaves the existing local-saving recovery controls available. Repeated saves cannot credit the same completion token twice. Unsaved checklist edits and changed feedback selections prevent another tab's version from silently replacing them.

Workspace backups include checklists, run baselines, frozen duration snapshots and goal history. Normalization bounds records, deduplicates completion tokens and selected IDs, and recomputes equal shares from the saved total instead of trusting arbitrary per-goal amounts. It does not infer a goal selection from an old note or block title.

Older completed feedback without a reliable duration snapshot receives zero retrospective goal time. For a legacy paused countdown, migration conservatively identifies only the elapsed part of its current countdown. Old completed history does not open new prompts.

Everything remains local. Enabling optional planner learning is unnecessary. Goals and allocation records are not sent to Friends or an AI provider.

## Verification

`tests/daily-goals-workspace.test.cjs` loads the real app scripts and checks date separation with a running timer, equal shares, optional and zero-time choices, pauses and missed-break exclusion, midnight ownership, repeated runs, learning erasure, deletion history, persistence and normalization, failed-save recovery, and cross-tab conflict handling. Existing completion-feedback, feedback-notes and focus-return regressions also exercise the integrated dialog.

For historical context, release **20261210.3** passed **323 automated checks**, with no failures or skips.
The goal suite contains 33 checks, including 8 new priority-order cases for mouse
and touch pointer events, keyboard movement, reload, date isolation, exact ledger
preservation, cancellation and drafts, malformed or stale orders, conflicting
tabs, and failed-save recovery. Pointer tests use jsdom with controlled row
rectangles. Native pointer capture, physical touch, responsive layout and edge
autoscrolling have not been independently exercised in a browser.
