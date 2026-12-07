# Breaks and readiness

Release **20261207.3**. Actual program-time accounting was added in
**20261207.6**: open BREAK time is added to the program, and **Not yet** on a
scheduled break adds the extension to its default duration. See [actual break
time](BREAK-TIME.md) for current behavior and validation.

## After a timed break or tiny start

Completing a scheduled break, a separately added relaxation/break block, or a
tiny-start countdown creates a **Ready to continue?** prompt. The timed screen-break
reminder also uses this readiness flow. **I'm ready** is an explicit request to
start the next suitable focus block, or return to the paused work associated with
a screen-break reminder. **Not yet** leaves the timers stopped and shows a persistent
way to continue later. No countdown or automatic restart is imposed on this extra
rest. Readiness is separate from confirming that a habit action actually happened.

The prompt belongs to a new completion. Old completed blocks do not become a
backlog. Pending readiness and a deferred answer survive reload. A work block's
required **How did it feel?** answer retains priority over the readiness controls.

## An unexpected interruption

**BREAK** is available with the Minimal and Full focus controls, the expanded
timer and the tiny-start timer. It pauses the actual running timer, even when a
different block is selected. The remaining countdown and settled work are kept.
When no timer is running, the pause can retain an eligible selected block for return.

The app shows **On a break** with **Continue**, without an automatic deadline.
Continuing asks **What was the break for?** with six large choices:

| Saved reason | Visible choice |
|---|---|
| `food` | Food / drink |
| `phone` | Phone call |
| `urgent` | Something urgent |
| `tired` | Feeling tired |
| `other` | Other |
| `unknown` | Not sure / no answer |

The five preset reasons record the choice and request a return to the interrupted timer. Since release **20261207.5**, **Other…** opens an optional note field; **Save & continue** saves it (empty is allowed) and requests the return. [Optional note details](FEEDBACK-NOTES.md).
**Back to break** returns to the open-ended pause without starting anything.
Normal timer-start routes cannot bypass an active pause's reason step. A work
completion discovered at the same instant as BREAK still asks for its required
focus feedback first.

The pause remains after closing and reopening the app. A removed or completed
target, or work belonging to a past date, is not silently restarted. The reason
can still be saved, after which the user can choose valid work for today.

## Time, feedback and saving

The interruption has no countdown, but its start and end are recorded so its duration
can be reviewed. These milliseconds never enter focused-work or tiny-start totals,
and are never added to Friends summaries. The original timer's remaining time stays
frozen until an explicit return. Repeated clicks cannot create duplicate records.

Reasons are a local journal, available in **Feedback → History** even when optional
learning is off. They are not reinterpreted as focus ratings or used to assert causes
such as a meal causing fatigue. Planner-data export includes the journal. Its window
is 180 days, capped at 500 entries; individual deletion and planner-data erasure are
available. Erasure of historical reasons does not start or discard a live pause.

The normal workspace backup includes the active pause and readiness state. Data is
normalized and bounded on restore. Another tab's accepted update invalidates stale
dialog owners and tokens. Saving conflicts or failures leave timers stopped and expose
local recovery, rather than claiming that feedback was saved or resuming without it.

## Validation for this release

- `npm test`: **158 passed, 0 failed, 0 skipped**. The new break suite contains
  33 cases, including nested cases. Existing readiness-aware workflows retain
  their timing and planning assertions.
- Integration coverage includes paused work and tiny-start time, scheduled and
  Quick Add breaks, the timed wellness reminder, saved readiness, reload,
  cross-midnight and deleted targets, duplicate actions, save failures and
  recovery, real cross-tab updates, backup-copy isolation, bounded local history,
  and the exclusion of break reasons and time from Friends summaries.
- An explicit return from an open break also resolves readiness queued by a
  separately completed break during that same pause, retaining the original timer.
- Real Chromium checks passed at **1280 × 900** and **390 × 844**: Minimal,
  Full, expanded timer, tiny-start controls, six reason choices, keyboard Escape,
  a reachable status banner, required focus-feedback priority and preserved editor
  drafts. No horizontal overflow or uncaught page errors was observed.
- The rebuilt portable HTML passed the scheduled-break → readiness → open BREAK
  → reason → resume flow over localhost HTTP and direct `file://` access. In both,
  30 simulated minutes of rest left the same 270,000 ms of focus remaining, with
  zero page errors or external requests.

These are automated browser checks in Chromium; physical macOS app and Safari
behavior were not independently tested for this release.
