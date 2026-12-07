# Friends validation — 6 December 2026

The optional Firebase Friends integration was checked against the existing Metron local planner.

## Completed checks

`npm test`: **50 passed**.

- 24 pure time-summary tests: settled/live accounting, breaks, manual entries, tiny-start timers, midnight, week changes, daylight saving, malformed input and omission of private fields.
- 19 UI DOM tests: opt-in, source-device controls, invitations, requests, removal, name escaping, stale dates, error recovery, account switching and deletion confirmation.
- 7 complete-workspace DOM tests using the real index, scripts, styles and logo: guest startup with no Firebase SDK or external requests, notes, Start/Pause, deadline completion once, existing time totals, reload, cross-tab updates and offline Friends handling.

`npm run test:rules`: **34 passed** using the real Firestore emulator and the isolated `demo-metron-friends` project.

- 23 authorization tests cover unauthenticated access, ownership, non-enumerable profiles, expiring invitations, sender/recipient validation, acceptance, revocation, source switching, exact payload schemas and private-field rejection.
- 10 controller lifecycle tests use real SDK reads, writes, transactions and listeners. They cover consent, invitations and acceptance, unchanged-summary write avoidance, changes during a slow upload, opt-out and re-enable, removing friends, changing source device, link rotation, deletion and sign-out.
- 1 test checks readable error messages.

The local Firebase SDK bundle builds successfully. JavaScript syntax checks and `git diff --check` passed. The portable builder produced a complete HTML file; Friends stays unavailable in the portable edition, without loading the cloud SDK.

The Firebase project's public configuration was read successfully and lists `alkaiosx.github.io` among its authorized domains. No production user profiles, time summaries or invitations were created during testing.

## Limits

DOM tests use JSDOM, including small platform stubs for dialogs, scrolling and media queries. They do not establish rendered desktop/mobile layout or native Mac behavior. Chromium was unavailable and downloading a test browser was blocked by the environment.

Google Authentication callbacks/popups are stubbed in controller tests. A real Google sign-in and a two-account test on GitHub Pages remain necessary after publishing the Firestore rules. The browser connection to Firebase Console timed out; this run did not publish the production rules.

The service worker's added asset list was inspected, but its installation and update lifecycle were not exercised in a real browser during this change.

Simultaneous reciprocal requests can collide and both be rejected. The rules prevent duplicate connections; retrying one request succeeds. The interface permits retry.
