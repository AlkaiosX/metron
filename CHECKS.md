# Checking a Metron build

Run `npm ci --ignore-scripts` and `npm test` with Node.js 24. Use `npm run build:friends` and `npm run build:activity` to reproduce the optional assets. Build the standalone edition with `python3 scripts/build_offline.py`. Check the resulting files against the ones in this revision.

The [Friends test instructions](docs/FRIENDS.md) cover Java 21 and the pinned Firestore emulator. Run `npm run test:rules` with both suites enabled. The launcher checks the emulator digest and uses a local demo project. The controller tests exercise consent, device changes, late profile notifications, slow writes and revocation. They substitute the authentication callback. Live Google sign-in and the deployed database are outside their scope.

The Firebase SDK for Friends is bundled locally. Friends can communicate with Google and Firebase when enabled. The planner and its backups are stored separately. Confirm that Friends stays idle in a fresh guest workspace. The installed application and browser extension have separate permissions.

The Firestore Node dependency uses a scoped override for `@grpc/grpc-js` 1.14.7. Recheck that override on every Firebase update. Compare the entire lock file, including development and optional dependencies, with the current [OSV npm data](https://google.github.io/osv.dev/data/). Repeat the emulator tests when dependency versions change.

## Browser checks before publishing

Use synthetic data in a disposable profile. Test goal selection, one completion per block, a reload and the plan editor. Test encrypted backup export and restore, including a mistyped passphrase, before testing any real data. In the hosted build, verify the service worker and offline reopening in Chrome. Only use authorised test accounts for any live sign-in. Record the browser version and the build tested.

A browser simulation does not establish a successful run in Chrome. A clean dependency scan cannot exclude unknown defects.

## Reproducing the standalone Chrome check

From the repository root, run `python3 -B scripts/build_browser_verification.py /path/to/BrowserVerification.html` with an existing destination directory outside the site. Open that file in Chrome. It uses the real portable scripts, a temporary in-memory workspace and a local test clock with two scheduled times. The application itself continues to use the real clock.

Expect 18 PASS lines and “Finished in browser”. The noon case must save exactly one Balanced plan. At 22:01 a two-hour plan crosses midnight. The page checks that the original plan survives, the blocked action saves nothing and the user can confirm a shorter block. A failure reports the relevant button state and preview. The page has no live account, extension or service worker. It cannot verify hosted features.
