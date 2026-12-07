# Recovering a break after the focus bell

Release **20261207.7**.

## Interaction

When a focus countdown reaches its deadline, the workspace remembers that
completion. The first click or keypress inside Metron captures the elapsed time.
At **60 seconds or less**, the existing action continues normally and the check
is cleared. Above 60 seconds, that gesture opens a return dialog instead of
activating the control behind it. Passive mouse movement, window focus and tab
visibility do not claim the user has returned. The app does not monitor input
in other applications.

| Elapsed after focus | Choice | Result with a 5-minute scheduled break |
| --- | --- | --- |
| 3 minutes | Continue the break | Credit 3 minutes; start the remaining 2 minutes |
| 10 minutes | Next block | Credit the scheduled 5 minutes and record 5 extra minutes |
| Exactly 5 minutes | Next block | Finish the break without starting a zero-length timer |
| 3 minutes | Take the full break | Record 3 extra minutes, then start a full 5-minute break |
| 10 minutes | Take the full break | Record 10 extra minutes, then start a full 5-minute break |
| Any prompted interval | Don't count this time as a break | Add no time and leave the next timer stopped |

The usual **How did it feel?** work check-in remains required. The return choice
is shown first; the approved break or next focus timer starts after that check-in.
An existing note draft is preserved when its dialog is temporarily hidden.
Neither opening a dialog nor returning to a tab starts a new timer without a
previous explicit choice. Escape does not silently confirm or discard a choice.

The interval ends at the **first interaction**, not the eventual answer. Time
spent reading either dialog is not charged to the break. Natural expiry uses the
saved timer deadline, including when the page's visual update was delayed. The
feature follows the timer even when its sound is muted; it cannot establish
whether an audible bell was heard while the device was asleep.

## Accounting and persistence

Scheduled rest is consumed before overflow is added. Its original default
duration remains unchanged, and no elapsed minute is added twice to the program.
Break time never contributes to focus or Friends focus/show-up totals. Movable
future blocks shift for additional time using the existing break accounting.
Pinned commitments retain their anchors; overlaps are reported.

With no following scheduled rest, confirmed elapsed time becomes an extra break.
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

## Implementation and checks

`static/workspace.js` owns the pending state, normalization, accounting and
continuation. `static/focus-return.js` captures deliberate interaction and renders
the choice. `static/completion-feedback.js` suspends its own dialog without
discarding an existing note. The new assets are included in the service-worker
cache and the portable build.

The integration suite exercises the real local app scripts with a controlled
clock and local resource loading. It covers threshold boundaries, short/full/
exhausted/ignored breaks, first-gesture interception, frozen timestamps, required
feedback, reload, backup, failed saves, cross-tab resolution, pinned commitments,
midnight, and protection of another active timer. Native dialog layout and
physical audio playback are outside these automated DOM checks.

Validation for this release: **275/275 automated checks passed**, including
**27 new return-flow cases**, with no failures or skipped tests.
