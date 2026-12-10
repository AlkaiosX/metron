# Foreground activity during focus blocks

Metron can optionally show how running focus time was distributed across Mac
applications and Chrome websites. Open **Progress → Where your time went** for a
day or a particular block. The same report appears in a completed block's
feedback when observations are available.

This describes computer use; it does not measure attention or decide whether
work was productive. Goals are still selected by you in the block feedback.
Activity never changes focus minutes, break accounting, program times, goal
allocations or Friends totals.

## Set up on a Mac

Requirements: **macOS 12 or later**, ordinary **Google Chrome 116 or later**, and
Apple's Command Line Tools for building the small local helper. The source
builds for the architecture of your Mac, including Apple Silicon/M2 and Intel.
There is no account, server, Homebrew dependency or administrator installation.

1. Download `downloads/metron-activity-mac.zip` from this version of Metron and
   unzip it into a folder you will keep. The package includes a Greek quick
   start, the complete extension source, the Mac helper source and installers.
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load
   unpacked**, and select the package's **chrome-extension** folder. Pin
   **Metron Mini** using Chrome's Extensions menu. If Mini was already loaded,
   update that folder from this package and press **Reload**.
3. Copy the extension ID shown by Chrome. It belongs to your installation; do
   not use an ID from someone else's screenshot.
4. Open **macos-companion/install.command**. If opening it in Finder is
   unavailable, open Terminal, type `bash `, drag `install.command` into the
   Terminal window, and press Return. Paste the extension ID when requested.
   The installer compiles and checks the helper, then registers it for that ID.
   It does not start recording. If Apple's tools are missing, run
   `xcode-select --install`, finish that installation, then retry the installer.
5. Reload Metron Mini in `chrome://extensions` and reload the hosted
   [Metron page](https://alkaiosx.github.io/metron/). If a timer is running,
   finish or pause it before updating the extension or the app.
6. Open **Metron Mini**, keep **Mac + Chrome** selected, and turn **Enable** on.
   Start a focus block. Its status should change to **Recording** after the
   first observations. Keep the Metron tab open; it may be in the background.

The helper is installed only for your Mac user. The normal installer supports
Google Chrome's default per-user Native Messaging location. Chrome Beta,
Chromium, custom user-data directories and other browsers are not registered
by this installer. Moving the unpacked extension can change its ID; rerun the
installer with the ID Chrome currently shows. See the
[native companion guide](../macos-companion/README.md) for installed paths and
the complete protocol checks.

### Chrome-only option

You can explicitly select **Chrome only** in the popup without installing the
Mac helper. It records websites only while a Chrome window is focused. Other
applications appear as unavailable. A missing Mac helper does not silently
switch the selected mode or claim that a background Chrome tab was active.

## Read the report

| Row | Meaning |
| --- | --- |
| An application, such as Terminal | That app was in front during sampled intervals |
| A hostname, such as `github.com` | That website was in the active tab of focused foreground Chrome |
| No mouse or keyboard input | At least two minutes passed without input; reading or thinking can still be work |
| Screen locked | Chrome reported the screen as locked |
| Private or excluded | The context matched an exclusion or an observable incognito context; its identity was omitted |
| Activity unavailable | Tracking was off, paused, disconnected, outside coverage, or no continuous observations were available |

The denominator is the running focus-timer time in the selected report. Breaks,
paused time and the tiny-start timer are excluded. Work you explicitly confirm
after the bell remains valid work in your totals and goal allocations, but lies
outside this sensor timeline. A missing sample is never used to stretch the
previous app through sleep or a disconnected interval.

Daily reports split at local midnight. A block report follows one timer run
across pauses; restarting the block begins a new run. Selecting a report date
does not switch your plan date or interrupt today's timer. The ten largest
apps/websites are shown individually, with the remainder grouped as **Other
apps and websites**; non-app states remain separate. Earlier blocks from before
this feature have no guessed history.

Safari and other browsers appear as applications, without tab domains. A
Terminal/SSH session shows Terminal; Metron cannot infer the command or remote
job. A simulation running in the background is not foreground use of its app.

## Collection controls

In **Metron Mini**:

- **Enable** turns collection on or off. It starts off. The choice is saved on
  this device and still requires a running focus block.
- **Pause recording** suspends observations without pausing your work timer.
- **Privacy and exclusions** accepts one domain or Mac app bundle ID per line.
  Domain exclusions include subdomains. App exclusions use bundle IDs, such as
  `com.apple.mail`; there is a limit of 50 entries per list. An excluded context
  is stored without its app or site identity.
- **Retry helper** retries the selected Mac connection after installation or a
  connection error.
- **Clear pending capture** deletes extension observations waiting for delivery.
  It does not delete history already saved by the Metron page.

The collector stops at the focus deadline, on timer pause/completion, on
disable/pause recording, and when its owning Metron tab closes. A stale page
connection expires after 90 seconds. Chrome launches the helper only for a
live opted-in context; there is no login item, network listener or detached
background recorder. Only one Metron tab owns collection at a time.

## Storage, export and deletion

Application names/IDs, website hostnames, interval timestamps, state categories
and opaque timer identifiers stay on this device. The native host stores no
observations. The extension stores a bounded delivery queue in
`chrome.storage.local`; Metron saves accepted observations in its existing
local workspace. Delivered records leave the queue after a successful
acknowledgement, so reloading and retrying cannot double-count the same
observation. Clearing, replacing the history and retention/size limits can also
remove queued records. Save failures otherwise leave observations pending and
visible as a connection/save issue.

Activity is retained for **up to 30 days**, with limits of **10,000 observations
and 10,000 timer segments** in the workspace and **10,000 pending observations**
in the extension. Reaching a bound can remove older data sooner. Retention is
applied when the relevant app/collector reads or saves its data; closed software
does not wake up to erase disk storage. Export a report if you need to keep it
longer. Activity is also included in full workspace backups.

**Progress → Export activity** downloads a JSON snapshot. **Delete activity
history** deletes saved activity and invalidates pending deliveries from the old
history. Your timers, goals and feedback remain. If recording is still enabled,
fresh observations may begin immediately in the currently running focus block;
turn it off first when you want no further collection. Deletion does not change
previously exported backups. If Metron is unavailable, use **Clear pending
capture** in the extension as well.

Full URLs, page/window titles, page text, document contents, keystrokes,
screenshots, clipboard contents and mouse coordinates are never part of the
stored protocol. Chrome's `tabs` permission allows access to browser-tab
metadata generally. The collector uses the selected tab in the focused window,
extracts only its hostname and does not persist the URL or title.
`idle` supplies state changes, `nativeMessaging` connects the installed helper,
and `storage` holds settings and pending records. The extension has no content
scripts on other websites. Activity is never sent to Friends, Firebase, an AI
service or another activity server.

The portable HTML can display imported/saved activity reports. Live capture is
restricted to the hosted Metron page in Chrome. It does not connect to arbitrary
local files or a local development server.

## Troubleshooting

| What you see | Check |
| --- | --- |
| Not connected | Load/reload Metron Mini, then reload the hosted Metron tab |
| Mac setup needed | Install the helper with this extension's current ID, then choose Retry helper |
| Ready for focus | Start a work block; a break or tiny-start session is not eligible |
| Tracking paused/off | Use the corresponding popup control |
| Another Metron tab | Use the tab that owns the running timer or close the older tab |
| Pending observations/save error | Restore local saving in Metron's Data & backup controls, then refresh the activity connection |
| Unavailable time | Check focus-window state, selected mode, sleep/lock, helper status and whether Chrome/Metron remained open |

## Remove the companion

Turn recording off or quit Chrome. Run the package's
`macos-companion/uninstall.command` and type `REMOVE` when asked. It removes
only its owned helper and registration. Remove Metron Mini from
`chrome://extensions` if you no longer want the extension. Delete saved activity
separately in Metron; uninstalling the helper preserves your workspace.

## Verification limits

Automated app tests load the real static scripts with jsdom; collector tests
use mocked Chrome APIs. The macOS workflow compiles the actual Swift source,
runs protocol self-tests, exercises native stdin/stdout without sending
`start`, and installs/removes the helper in an isolated temporary folder.
These checks do not substitute for enabling it on the intended Mac and
checking app/tab switching, screen lock, sleep/wake and browser layout.

[Protocol and accounting contract](ACTIVITY-PROTOCOL.md).
