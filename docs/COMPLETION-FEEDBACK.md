# Required completion check-ins

Required check-ins were introduced in **20261207.2** and optional notes in **20261207.5**.

**Other / add a note…** now reveals an optional text field in the same check-in. The existing rating buttons save it; the ordinary one-tap answer remains unchanged. Notes are also visible with learning off. See [optional feedback notes](FEEDBACK-NOTES.md).

When a focus interval finishes, a single check-in appears above the current view. With available goals and recorded time, it asks **What did you work on?** before **How did it feel?**.
The user chooses **Great**, **OK**, or **Not good**. A single rating saves the
check-in. If there is extra time to account for, choose how to count it in the
same check-in. Either order works. When the rating comes first, it stays
selected until the time choice completes the check-in. There is no preselected
rating, extra Save step, close button or skip action.
Escape and clicking the backdrop do not dismiss the requirement. Completing the
check-in returns to the existing screen. A previously approved break or next
timer can start after the check-in.

## Completion and continuation

- Timer expiry, manual Done, a zero-remaining fallback and shortening an already
  worked interval to its consumed duration all create a new completion marker.
- The marker belongs to the exact date, block and completion token, not whichever
  block happens to be selected when the dialog opens.
- Focus types are writing, analysis, reading and planning. Breaks, admin, personal
  activities and tiny-start timers do not generate these prompts.
- Every ordinary and tiny-start timer start is guarded, including quick-plan
  Add & start, keyboard controls and expiration discovered while switching blocks.
- A pending block cannot be reopened, restarted, edited or deleted through its
  normal controls before answering. An active timer can still be paused.
- The marker and answer are part of the normal local workspace, backup and restore
  schema. Closing the app does not satisfy a pending check-in. Existing completed
  blocks without a marker do not create a retrospective backlog.
- Repeated ticks do not create duplicate prompts. A newly completed rerun needs a
  new answer; the old interval rating does not satisfy it.

## Learning and actual timing

The local block marker stores the answer even when learning is off. The module
never enables learning or adds elapsed minutes. With learning enabled, a new answer
also updates the existing interval record in the optional learning journal. The
journal retains its existing date/scope/target deduplication and 180-day window.
Future or older completions can be acknowledged locally without adding an invalid
learning record. Answers saved while learning is off are not retroactively imported.

Observed context uses the current timer run's start, stop and active tracked time;
paused time and earlier runs are excluded from its duration. When reliable timing
is absent, the rating has `context: null` and is excluded from timing comparisons.
The model never assumes that a scheduled interval happened at its scheduled time.
Progressive intervals retain their own focus lengths (for example 15 or 20 minutes),
rather than all being capped by Start slow's first 10-minute interval.

Optional details can be added later in Feedback history. Erasing planner data also
removes answered block check-ins and their observed timing, while leaving focus
minutes intact. An unanswered marker retains its requirement but loses learning
timing on erasure. Friends sharing remains unchanged and never includes feedback.

## Persistence and other tabs

An answer saved in another tab can replace the matching workspace while only the
completion dialog or focus view is open. Stale dialog owners and completion tokens
cannot submit a rating against a replacement workspace. Editors with unsaved drafts
retain the existing conflict behavior.

If saving fails or a local edit conflict exists, the prompt retains its pending
state and exposes **Local saving & recovery**. No answer is claimed as saved and
no next timer is started. The normal recovery screen remains reachable. Export
settlement changes the exported copy rather than opening a live prompt for it.

## Historical validation of the original check-in

`npm test` passed **125/125** tests: 103 existing Friends/planner/quick-plan checks
and 22 completion-feedback checks, including nested race and stale-state cases.
The actual-app tests use the real index and local scripts with external networking
blocked. They cover all completion paths, restart/reload, midnight, unknown timing,
progressive lengths, storage failure/recovery, and a real two-workspace StorageEvent
flow followed by a persisted next timer. The latter caught and fixed an alias in
the local adapter: an incoming saved snapshot must be cloned instead of sharing
the live mutable workspace object.

Rendered Chromium checks passed at **1280 × 900** and **390 × 844**. All three
choices fit without horizontal overflow; Escape/backdrop did not dismiss the
requirement; underlying focus/editor dialogs and draft text survived; each rating
persisted without adding time; continuation worked after answering. The portable
HTML passed both localhost and direct-file opening. No browser errors or external
requests occurred. These are desktop-browser viewport checks, not physical-device
Safari, installed-Mac-app or Chrome-extension tests. JavaScript syntax and diff
whitespace checks also passed.

## Daily goal selection

The check-in shows **Planned** with the main goal chosen for this run, even
if it has since been removed from Goals. **What did you work on?** lists
goals for the completed block's date. The planned goal starts selected when
it is still available and the run has recorded focus. Confirm it, change
it, select several goals or clear the selection. Only the final selection
receives time. A rating saves the answer, note and goal allocation together.
The preview shows the equal share of the actual recorded focus duration,
including seconds. A manually completed block with no recorded focus time
cannot allocate invented minutes.

Goal completion checkboxes remain manual in **Plan**. Goal time is saved independently from optional learning, so disabling or erasing learning does not erase it. See [daily goals](DAILY-GOALS.md) for run boundaries, history and recovery.

If more than a minute has passed since the focus bell, the [time choices](FOCUS-RETURN.md)
appear alongside the goals and rating. The first click on a goal, note or
rating still works. **Count as work** includes confirmed post-bell work in
the allocation and keeps the next timer stopped. The same check-in retains
the draft note, goals and any rating while the decision is pending. These
drafts belong to the current tab. An unresolved time interval and unanswered
check-in survive a reload, while unsaved edits may need to be entered again.
