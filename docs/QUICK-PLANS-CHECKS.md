# Quick plans — checks and limits

Release: **20261207.1**. Checked locally on 7 December 2026.

## Automated behavior checks

`npm test` covers 103 tests:

| Area | Tests |
|---|---:|
| Existing Friends summary, UI and full workspace regressions | 50 |
| Inclusive work-budget accounting | 12 |
| Advanced planner preview and protected blocks | 6 |
| Quick-session construction, progressive rhythms and placement | 19 |
| Actual-app quick planning, persistence and timer protection | 16 |

The actual-app tests load the real index and scripts from local files in JSDOM. They verify preview/cancel without calendar mutation; preserved existing times, records, selection and active focus/tiny-start timers; repeat; progressive reload and correct Friends totals; invalid/hidden fields; overlaps and midnight; 40-activity/160-interval limits; stale data and local-tab conflicts; and explicit Add & start using the real timestamp. They make no network request.

## Rendered browser check

A headless Chromium browser loaded the same application from a local HTTP server, with external requests blocked. Desktop **1280 × 900** and mobile **390 × 844** layouts showed the large planning choices, calendar, quick preview and Start slow controls without horizontal page overflow. The mobile Start slow dialog fit within the viewport, its long-break selector was changed to 3 rounds, and the Add button successfully saved the activity. No uncaught browser errors occurred.

The kept starter schedule ended at 12:17 in this fixture. The new quick planner offered an exact **12:17–14:17** slot, without rounding it to 12:30. Start slow showed **12:17–13:57**, its 10 → 15 → 20 → 25 minute progression, and 20 minutes left free within the two-hour horizon.

JavaScript syntax and whitespace checks passed. The portable HTML was generated from the same current sources, then loaded in Chromium through the same desktop/mobile preview and Add flow; it also completed without browser errors.

## Boundaries

- Existing Firebase rules/controller emulator tests were not rerun: this change does not alter cloud code or its schema. Friends integration and time totals are included in the app regression suite.
- This is not a physical-device test of Safari, an installed Mac app or the Chrome extension. Browser viewport checks establish layout in Chromium only.
- The advanced full-day planner retains its 15-minute candidate grid; quick placement uses exact minutes. The advanced preview exposes kept blocks and live budget totals.
- Existing plans and saved default templates remain intact. Quick planning adds a session in free space; rebuilding an unstarted day is an explicit action in the full-day planner.
