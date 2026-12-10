# Required completion check-ins

Release **20261207.2**; optional notes added in **20261207.5**.

**Other / add a note…** now reveals an optional text field in the same check-in. The existing rating buttons save it; the ordinary one-tap answer remains unchanged. Notes are also visible with learning off. See [optional feedback notes](FEEDBACK-NOTES.md).

When a focus interval finishes, **How did it feel?** appears above the current view.
The user chooses **Great**, **OK**, or **Not good**. A choice saves immediately;
there is no preselected answer, extra Save step, close button or skip action.
Escape and clicking the backdrop do not dismiss the requirement. Completing the
check-in returns to the existing screen without starting the next timer.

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

## Validation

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

The check-in includes an optional **What did you work on?** checklist for the completed block's date, above the rating buttons. Select goals first, then choose a rating to save the answer, note and goal allocation together. The preview shows the equal share of the actual recorded focus duration, including seconds. Selecting no goals is valid; a manually completed block with no recorded focus time cannot allocate invented minutes.

Goal completion checkboxes remain manual in **Plan**. Goal time is saved independently from optional learning, so disabling or erasing learning does not erase it. Note and goal-selection drafts both survive suspension for the missed-break prompt. See [daily goals](DAILY-GOALS.md) for run boundaries, history and recovery.

When the return dialog's **Count as work** choice extends a pending completion, the goal allocation preview refreshes without discarding the drafted note or selected goals. It includes the confirmed post-bell work. The choice itself does not start a timer; a rating remains required before starting another block.
