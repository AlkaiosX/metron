# Friends in Metron

Friends adds optional Google sign-in, invitations, and sharing of recorded time. The planner continues to work without an account. Friends is separate from the local workspace and requires an internet connection.

## What people share

1. Open **Friends**, sign in with Google, and choose a display name.
2. Create an invitation link and send it to your friend yourself. The link expires after seven days; replace it to invalidate the old invitation sooner.
3. Your friend opens the link and sends a request. Accept the request to establish the connection.
4. Enable time sharing from the device whose workspace you want to show.

Accepted friends can see your chosen name and the latest shared daily and weekly totals while sharing is enabled. Time includes settled focus timers, manually logged focused work, and tiny-start timers. An active segment is represented by its start and end times, so its display can advance without writing to the database every second. It stops at the saved deadline. These are self-reported recorded times, not a measurement of attention or work quality.

Calendar dates, timezone, and last-update information explain the snapshot. Old totals must not be interpreted as current-day totals. Time stays attributed to the plan date on which the timer was started, including across midnight.

## One device supplies the snapshot

Sharing requires approval in each browser. Only the selected source device uploads its latest snapshot; enabling sharing on another browser switches the source and stops the previous source from uploading. Times are not merged between devices, and signing in does not copy or replace the local planner workspace.

Use **Data & backup → Export / Import** to move the full workspace yourself. Export a backup before clearing site data.

## Privacy and controls

Cloud data consists of the Firebase Authentication identity; the chosen Friends name and sharing/source settings; invitations and connections; and, with sharing enabled, daily and weekly numeric time summaries plus the active timer's timestamps. Task titles, notes, manual labels, habits, feedback, and learning history stay local.

- **Turn sharing off** to revoke access to your times.
- **Remove a friend** to remove their accepted connection.
- **Sign out** to stop this browser's uploads. Your last shared snapshot remains available unless you turn sharing off or delete Friends data.
- **Delete Friends data** removes the profile, summary, invitations, and connections, then signs out. It keeps the local workspace and the Firebase Authentication identity record. The project owner can delete the separate authentication record through **Firebase Console → Authentication → Users** if needed.

The Firebase project owner has administrative access to cloud data. This feature is not end-to-end encrypted against the owner or Firebase. Removing access cannot retract information already seen or saved. No Analytics SDK is included; GitHub, Google, and Firebase may process normal connection/authentication metadata. See the [privacy notice](../privacy.html).

## Enable Friends for this project

The configured Firebase project is **`metron-73247`**. Use its **Spark** plan without linking a billing account. The static application remains on GitHub Pages; no Firebase Hosting, Cloud Functions, or file bucket is needed for this feature.

1. In [Firebase Console](https://console.firebase.google.com/project/metron-73247/overview), enable **Authentication → Sign-in method → Google**, choose a support email, and save.
2. Under **Authentication → Settings → Authorized domains**, add **`alkaiosx.github.io`**. Enter the hostname only. Keep the Firebase-provided `authDomain` in the app configuration. For deliberate local development, authorize `localhost` separately.
3. Create **Firestore Database**, **Standard edition**, with database ID **`(default)`**, an appropriate European location, and **Production mode**. Initial production rules deny access until the rules below are published.
4. Open **Firestore Database → Rules**, replace the editor with the complete repository file [`firestore.rules`](../firestore.rules), then **Publish**. These rules implement private profiles, invitation validation, mutual acceptance, the selected source device, and controlled summary access.
5. Publish the updated static app to GitHub Pages. Open it online and sign in. Accept a test invitation between two accounts and verify that only accepted friends can see enabled shared times.

Do not substitute a blanket `allow read, write: if true` or a rule allowing every signed-in user to read all records. The rules and app must use the same schema. Permission errors should be resolved by checking the deployed rules and project, not by opening access.

## Development and validation

Use Node.js 24 and a Java 21 installation selected by `JAVA_HOME` or available on `PATH`. The app bundles Firebase SDK **`13.4.0`**. Keep the [official Firestore Emulator v1.22.0 JAR](https://storage.googleapis.com/firebase-preview-drop/emulator/cloud-firestore-emulator-v1.22.0.jar) outside the repository. Set `FIRESTORE_EMULATOR_JAR` to its absolute path. The launcher checks its SHA-256 digest before running Java and stops if the file is absent or different.

```text
9b6498b7f62714d67f48f59b3818883cd682dbcd46b9f59511de81c97bb5166c
```

```bash
npm ci
npm run build:friends
npm test
export FIRESTORE_EMULATOR_JAR="/path/to/cloud-firestore-emulator-v1.22.0.jar"
npm run test:rules
```

The [rules launcher](../scripts/test_firestore.mjs) starts a disposable emulator on `127.0.0.1` for **`demo-metron-friends`**. It loads the repository rules and runs the rules and controller suites in sequence with synthetic accounts. Allow two local listening ports for the emulator. The launcher makes no downloads and requires no Firebase CLI, sign-in or cloud credentials. It stops the emulator after the tests, including on failure or timeout.

Visitors need none of these development tools. Actual Google sign-in, deployed rules, and GitHub Pages require separate online checks with the configured project.

The summary helper is dependency-free. It preserves the planner's settled-versus-live accounting, caps active contributions at their deadlines, separates manual and tiny-start time, and emits only whitelisted fields. Daily and weekly component values are bounded to seven days of milliseconds to reject invalid data. These bounds and the Firestore schema must stay aligned.

### Official Firebase references

- [Web application setup](https://firebase.google.com/docs/web/setup)
- [Google sign-in](https://firebase.google.com/docs/auth/web/google-signin)
- [Firestore Security Rules](https://firebase.google.com/docs/firestore/security/rules-conditions)
- [Firebase API keys](https://firebase.google.com/docs/projects/api-keys)
- [Spark and Blaze plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)
