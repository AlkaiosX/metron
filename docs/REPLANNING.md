# Change today's plan

Release **20261207.4** adds a direct choice between starting a fresh short plan now
and extending the schedule already on the calendar.

## The two choices

| Choice | Start and effect |
|---|---|
| **Start now** | Uses the current minute, even if the routine starts later. Replaces unused flexible work and its breaks. |
| **After my plan** | Adds after the final existing interval, keeping the current plan and timer. |

Start now is selected by default when opening a two-hour, three-hour or Start slow
plan for today. The primary action is **Replace & start** when work will be replaced,
or **Start now** when there is nothing to replace. **Save plan** applies the same
replacement with timers paused. The visible preview shows the new time range and
the effect on existing work before either action is taken.

This fixes the case where a plan made last night fills today's calendar: at 10:37,
Start now means 10:37. Choosing After my plan can still place it at 18:43 if that is
when the existing schedule ends. A clock-minute rollover while the preview is open
uses the actual current minute when starting, provided the calendar and replacement
impact have not changed.

Future dates use after-plan or explicit-time scheduling. Add a block remains an
add-only flow; adding a single block does not discard the rest of the day.

## What is kept

- Completed blocks, their feedback and recorded time remain history.
- A partly used block is retained under `day.replannedBlocks`, with its original
  identity, title, type, notes, planned duration, remaining and tracked milliseconds,
  original parent activity and replanning timestamp. It is no longer an upcoming
  timer. It is not marked completed and does not become a manual session.
- Personal/admin commitments and fixed activities remain on the calendar. A
  collision names the kept commitment. If there is room before it, the preview can
  offer a shorter work block that still starts now.
- Habits, manual logs, day notes and other dates are preserved.

For example, a 50-minute block with 49:59 remaining retains exactly its recorded
1,000 ms. Its unused 49:59 no longer reserves a slot or remains in the plan-linked
time guide. Recorded focus, show-up and Friends totals include that same 1,000 ms.
Previously completed blocks retain their normal historical plan contribution;
an explicitly chosen fixed daily guide remains a user preference.

Earlier interrupted blocks can be reviewed in **Log time → Earlier work**. The most
recent 30 are shown there; the full workspace backup includes every retained record.
The collection is bounded at 500 per day. A replacement that would exceed this limit
is refused without dropping history. A bad or future replanning timestamp is
sanitized on import without discarding the actual recorded time.

## Timers and saving

An immediate replan settles and pauses the old timer first. The new plan and any
explicitly requested new timer are saved together. A failed save keeps the previous
plan paused with its settled time, exposes local recovery, and does not start work.
Readiness, required work feedback and an open BREAK continue to gate starting.
Since release **20261207.6**, saving changes to a program with an active BREAK or
explicit break extension waits until Continue; the draft is kept. Unrelated future
days remain editable. This prevents projected break time from being applied twice.
A replaced return target is not silently resumed.

Stale previews, changed dates, local-tab conflicts, protected collisions and plans
crossing midnight are checked before the replacement. Previewing or cancelling
does not alter the calendar. Parent activities are pruned or narrowed to the blocks
that remain, so old eight-hour group reservations do not occupy the new plan.

## Privacy

Replanning history stays in the local workspace and its backups. Friends continues
to receive aggregate time only; block titles, notes, remaining work, parent metadata
and replanning timestamps are not added to the shared payload. Replanning creates
no automatic completion rating or new learning observation. Erasing planner data
also removes optional learning timestamps from interrupted records while retaining
the actual recorded work.

## Validation

- Full `npm test` gate: **188 passed, 0 failed, 0 skipped**. This includes 24 new
  integration cases and six new pure replanning cases, plus the prior planning,
  mandatory-feedback, BREAK and Friends regression suites.
- The exact partial-block case keeps 1,000 ms worked and 2,999,000 ms remaining
  without a false completion. Tests cover active-timer settlement, parent cropping,
  retained appointments, archive/interval/activity limits, private summary payloads,
  same-preview save recovery, conflicts, stale dates and restored history.
- Real Chromium at **1280 × 900** and **390 × 844** displayed 10:37 and 18:43 as
  separate visible choices, preserved the seeded 35 minutes of focus, and started
  the new plan at 10:37. Both mode cards and the primary footer were visible without
  horizontal overflow. The protected-appointment shorter-plan flow also passed.
- The portable HTML passed immediate replan, 1-second archival, pause and reload
  checks over localhost HTTP and direct `file://` access, with zero page errors
  and zero external requests.

Physical macOS app and Safari were not independently tested for this release.
