# Metron

<p align="center"><img src="static/metron-logo.jpeg" alt="Metron logo" width="160"></p>

**Find your rhythm. Keep your measure.**

## Password-protected backups

Open **Data & backup → Encrypt & export** to protect a copy of your workspace. Keep your password safe. Previous plaintext JSON backups remain importable. [Backup instructions and limitations](docs/BACKUPS.md).

When you add a goal in Focus or Plan, Auto suggests a work type using a local English and Greek dictionary. You can set or change the label yourself. [How automatic matching works](docs/GOAL-LABELS.md)

## Backgrounds

Open **Settings → Background** to preview Lake, Dawn, Forest, Dusk or Night. Select **Save settings** to keep your choice. **Cancel** restores the previous background. The landscapes are static and included in the offline HTML. The Focus view shows the full scene and the other views use a lighter version behind your work.

**Plain** hides the scenery and decorative quotes. Workspaces that already hid them stay on Plain. New workspaces start with Lake.

## Work profiles

Open **Profiles** or use the shortcut in **Focus** or **Plan** to choose Balanced, Max-out or Habit. Plan can suggest blocks in your work window and preview up to 12 weeks of repeated or shifted schedules. Progress shows the recorded work mix, goal consistency and an optional weekly experiment. [How profiles, goal labels and progress work](docs/PROFILES.md)

## Daily goals

**Plan** shows new goals and goals you planned in advance first. **Carried over** lists unfinished goals below them with their original dates. Drag a goal by its handle to set your own order for the day. Planning tomorrow leaves today's timer running.

Unfinished goals carry over once at local midnight or when you reopen Metron. Each new copy keeps the work type, minimum and target and starts with zero minutes. Tick a goal off when you finish it to stop it carrying over. Reaching a time target alone keeps it open.

Open **Progress → Goal consistency** to compare each goal's time on a chosen day with **All time** across weeks. Use **Time for** to change the day. Select a mark in the weekly grid to open that day's Plan. Only work confirmed at check-in counts.

Before a block, pick an open goal under **Today’s direction**. Tap a quick choice, open the full list, or choose **Something else** to add and select a goal. To remove a goal from the day's checklist, tap **×** in the full list and confirm. Its recorded time stays in Progress.

Look under **Earlier goals** below today's checklist for other open goals from the previous two days. Select a suggestion in Focus to add it to Plan and set your direction. Tap **×** beside a suggestion in either view to hide it in both. Earlier plans stay intact, and you can add the goal again anytime.

At the end, confirm what you actually worked on. Your planned goal starts selected if it is still on the list and you recorded time. Change it, select several goals or clear the selection. **Great**, **OK** or **Not good** saves the check-in. If the bell rang over a minute ago, account for the extra time in this same form. Your first rating counts even if you choose how to record the extra time afterwards.

Recorded focus is shared equally across your final selection. For example, 25 minutes across two goals gives each 12 minutes 30 seconds. Breaks and pauses are excluded. Completing goals remains a separate choice in Plan.

Goals and their time history stay on this device and work with optional planner learning turned off. [Daily goal behavior and accounting](docs/DAILY-GOALS.md).

## Quick plans

Open **Plan → Focus schedule** and choose **Next 2 hours**, **Next 3 hours**, or **Start slow**. Review the suggested free time, then add it. **Same plan again** repeats your last rhythm, and **Add block** adds work, a break or personal time in a short form. The Focus page has the same quick shortcuts. **Start slow** begins with 2 minutes to write or pick one goal, a 2–5 minute break, a 5-minute warm-up and a 5-minute break. The regular focus rounds then grow from 10 minutes, with a longer break every 3, 4 or 5 rounds. Choose **Start now** to replace unused work with a fresh plan from the current time, or **After my plan** to keep existing blocks and append more. Started work is kept in local history with its exact logged time; a replan pauses the old timer. [How quick plans work](docs/QUICK-PLANS.md). [Changing today’s plan](docs/REPLANNING.md).

## Open Metron

You can use Metron directly in your browser through GitHub Pages:

**https://alkaiosx.github.io/metron/**

The planner works without an account. Your plans, notes, detailed history, feedback, and learning data stay on your device. **Friends** is optional: sign in with Google and choose whether to share your recorded times.

Metron is a lightweight, local-first productivity planner with Minimal and Full day-planning modes, focus rhythms, timers, configurable alarms, optional movement reminders, and an on-device feedback-learning planner.

## A clearer Plan and Habits flow

**Plan** starts with the daily goal checklist. Expand **Focus schedule** for the three quick choices above and the day calendar. Click a free time to add a block, or a scheduled block to inspect and edit it. The full-day planner, all rhythm templates, the starting routine, notes, detailed interval editing and the time guide are under **More planning tools**.

**Habits** starts with **Before you begin**: your small starting action, warm-up timer, preparation checks, and phone reminder. Change the cue, first step, or enjoyment/reward through a short three-step editor. The routine is optional; it does not gate access to the focus timer.

The redesign keeps the existing local workspace and time accounting. See [implementation and test limits](docs/CLARITY.md).

## A quick check-in after work

Every newly completed focus block opens a single check-in in both Minimal and Full mode. Choose **Great**, **OK**, or **Not good** with one tap before starting another block. Countdown completion and manual **Done** both count. Breaks and the tiny-start timer do not ask for this check-in. An unanswered prompt survives closing and reopening the app; old completed history is not queued retroactively.

Choose **Other / add a note…** if you want to add optional text, then tap your rating to save both. The usual one-tap path is unchanged. Notes stay on this device and are not interpreted by the current engine or sent to an AI provider.

Answers stay on this device. Using them for planner learning is still optional and starts off. A manually completed block without observed timing can be rated without inventing focused minutes or timing patterns. Learning entries and local block notes are available through **Feedback → History**; local notes remain visible when learning is off. See [completion feedback](docs/COMPLETION-FEEDBACK.md).

## Break whenever you need to

**BREAK** pauses the current timer without changing its remaining time. There is no countdown for this pause. When ready, choose **Continue**, then one of six reasons: food/drink, phone call, something urgent, feeling tired, other, or not sure/no answer. **Other…** opens an optional note field and **Save & continue**; the five preset reasons still take one tap. The reason and optional text are saved on this device, then the interrupted timer resumes. The actual elapsed break is added to this day’s program and moves eligible later blocks. A live elapsed clock and recorded-break entries make it visible. Work and tiny-start totals stay separate.

After a scheduled break or tiny-start timer finishes, **Ready to continue?** offers **I'm ready** and **Not yet**. Nothing starts by itself. **Not yet** on a scheduled break adds overtime from that break’s completion until you choose to continue: **10 minutes planned + 7 extra = 17 minutes in the program**. The original rhythm default remains unchanged. Waiting after tiny start does not extend its work time. A readiness answer does not automatically mark a habit as done.

Break reasons and durations are available in **Feedback → History**, including while learning is off. Program break time is saved separately, so deleting feedback does not shorten your program. [Actual break accounting](docs/BREAK-TIME.md) covers fixed commitments, overnight breaks, rounding and saving. They remain separate from Friends sharing and the planner's existing focus-rating model. See [breaks and readiness](docs/BREAKS.md) and [optional feedback notes](docs/FEEDBACK-NOTES.md).

The [adaptive-feedback design](docs/ADAPTIVE-FEEDBACK.md) describes proposed pattern detection, occasional follow-up questions and personal trials. These proposed changes are not active features; adding notes does not enable AI analysis.

## Forgot to start the break?

After a focus countdown ends, Metron remembers the time until your first click or keypress in the app. If more than one minute has passed, the check-in asks how to count that time alongside your goals and rating. Three minutes away from a five-minute break leaves two minutes to rest; ten minutes away covers the five-minute break and adds only five extra minutes to the program. You can instead take a full break now, or choose **Don’t count this time**.

If you kept working after the bell, choose **Count as work**. That elapsed time is added once to recorded focus and program time, while the full scheduled break stays available. A 25-minute block followed by 10 confirmed minutes of work gives **35 minutes** to allocate in its goal feedback; selecting two goals gives each 17 minutes 30 seconds. This choice keeps the next timer stopped.

The return time freezes when you first interact, so reading the prompt and answering the usual work check-in do not lengthen either work or rest. Your choice is saved before another timer starts. Reloads and other tabs cannot add the same interval twice. [Missed-break recovery](docs/FOCUS-RETURN.md) explains the choices and accounting.

## Privacy model

The planner stores its workspace in your browser. The deterministic planner runs on-device. Clearing browser/site data can remove progress, so export backups periodically.

Optional **Friends** uses Firebase Authentication and Firestore. Google sign-in creates a Firebase identity. The cloud stores your chosen display name, invitations, accepted connections, and—when you enable sharing—daily and weekly time totals and the current timer segment's timestamps. Friends never receives your task titles, notes, habit details, feedback, or learning history.

Optional **Focus activity** stays on this device. The Mac helper and Chrome extension collect only while you have enabled recording and a focus timer is running. Reports contain app names/IDs, website domains and interval timestamps, with separate idle, locked, excluded and unavailable time. Full URLs, titles, typed keys, screenshots, document contents and mouse coordinates are not recorded. Activity is included in local backups, retained for up to 30 days within bounded storage, and never sent to Friends. [Activity controls, storage limits and deletion](docs/ACTIVITY-TRACKING.md#storage-export-and-deletion).

The Firebase project owner can access cloud records; this is **not end-to-end encryption**. Metron does not include an Analytics SDK. GitHub, Google, and Firebase may process ordinary connection and service metadata under their own practices. Read the [privacy notice](privacy.html) and [Friends guide](docs/FRIENDS.md) for sharing, deletion, and setup details.

## Friends

Open **Friends**, sign in with Google, and choose a display name. Create an invitation link for a friend; they send a request, and you accept it before they can read your shared times. Invitation links expire after seven days and can be replaced sooner.

Enable sharing from the browser whose times you want to show. Only the chosen device uploads its latest snapshot; enabling sharing on another browser switches the source. These snapshots are not merged and do not sync the full workspace.

Times include recorded focus, manually logged work, and tiny-start timers. They are self-reported measures of elapsed time, not verified attention. Last-update dates remain visible when a friend is offline.

Turning sharing off revokes access to your shared times. Signing out alone leaves your last shared snapshot available. **Delete Friends data** removes your Friends profile, times, invitations, and connections, and signs you out. It keeps your local workspace and the Firebase Authentication identity record.

The Firebase project must have Google sign-in and the supplied Firestore rules enabled before Friends can work. See [setup and publishing](docs/FRIENDS.md#enable-friends-for-this-project).

## Run locally

Serve the repository folder locally:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`. Local Google sign-in also requires `localhost` in Firebase's authorized domains. The hosted application includes its built Friends SDK; visitors do not install npm or run a server. For a single file to open from disk, rebuild the portable edition below.

## Chrome mini widget

Metron includes a lightweight Chrome toolbar companion in `chrome-extension/`. It shows the active timer, Start/Pause, Finish, today's recorded time, progress, and the next planned item while the Metron GitHub Pages tab is open. It does not use a backend or copy your workspace into cloud storage.

To install it locally in Chrome:

1. Download or clone this repository.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Choose **Load unpacked** and select the `chrome-extension` folder.
5. Pin **Metron Mini** from Chrome's Extensions menu.
6. Keep [Metron](https://alkaiosx.github.io/metron/) open in a tab while using the toolbar widget.

## Optional Mac activity reports

**Progress → Where your time went** shows a bar chart for a day or one focus
block. The block's observations also appear in its completion feedback. These
reports describe foreground use without changing timer totals or choosing goals
for you. Two minutes without mouse/keyboard input is shown separately; it never
becomes an automatic break.

Download the complete [Mac setup package](downloads/metron-activity-mac.zip),
load its `chrome-extension` folder, and run `macos-companion/install.command`
with your extension's ID. In the **Metron Mini popup**, select **Mac + Chrome**
and turn **Enable** on. Setup needs macOS 12+, Google Chrome 116+, and Apple's
Command Line Tools. Collection is off by default. **Chrome only** is an explicit
limited mode without the helper; other applications appear as unavailable.

[Setup, report meanings and troubleshooting](docs/ACTIVITY-TRACKING.md) ·
[Ελληνικές οδηγίες](docs/ACTIVITY-SETUP-el.md) ·
[Protocol](docs/ACTIVITY-PROTOCOL.md).

Rebuild the source-and-installer package after changing the companion:

```bash
python3 scripts/build_activity_bundle.py
```

The portable HTML displays saved reports; live capture connects to the hosted
Metron page in Chrome. Native compilation/protocol/install checks run in the
scoped macOS workflow. App behavior is exercised with jsdom and mocked Chrome
APIs; foreground switching and browser layout still require a test on the
intended Mac.

## Offline use

Once hosted over HTTPS, Metron can be installed as a PWA where the browser supports installation. The service worker caches the current static app. After an update, reload online after finishing your active session. Do not clear site data to update: that would remove your local workspace.

The portable `metron-offline.html` is a generated snapshot and may lag behind source changes. Rebuild it after pulling updates (Python 3.9+, no third-party packages):

```bash
python3 scripts/build_offline.py
```

This embeds the local planner and repository logo in one HTML file. Friends needs an internet connection and is available in the hosted application. Keep your exported workspace backup separately.

## Moving data between devices

Use **Data & backup → Export**, transfer the JSON file yourself, then **Import** on the other device. Friends sharing is separate from workspace backup and does not provide automatic workspace synchronization.

## Developing Friends

The Firebase browser SDK is pinned to `13.4.0` and bundled into the static application. After changing its source or dependencies:

```bash
npm ci
npm run build:friends
```

Publish the updated static files to GitHub Pages and deploy the matching Firestore rules as described in [the Friends guide](docs/FRIENDS.md). The UI and database rules must use the same schema.

## Future external AI

The current “AI” planner is a deterministic local algorithm, not an LLM. If an external model is added later, it should be an optional feature with a separate consent flow that states exactly what data is sent.
