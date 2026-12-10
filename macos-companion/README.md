# Metron Activity: macOS companion

This optional, local companion tells Metron which macOS application is in front
while an opted-in focus block is running. Chrome tab details are supplied by the
Chrome extension. Other browsers, including Safari, appear only as applications.
The companion does not measure attention or prove productive work.

## Install on your Mac

Requires macOS 12 or later, Google Chrome, and Apple's Command Line Tools. The
same source compiles on Apple Silicon (including M2) and Intel Macs. Homebrew,
Python, administrator access, and a background login service are not required.

1. Download or clone this repository. In Chrome, open `chrome://extensions`, turn
   on **Developer mode**, and load the repository's `chrome-extension` folder as
   an unpacked extension. If it is already loaded, reload it.
2. Copy the **Metron Mini** extension ID from that page. It must be exactly 32
   lowercase letters from `a` through `p`. Use the ID from your own Chrome
   installation; unpacked extension IDs can differ between machines or paths.
3. If Command Line Tools are not installed, open Terminal and run
   `xcode-select --install`. Finish Apple's installer before continuing.
4. If upgrading an existing companion, turn activity recording off or quit Chrome
   first. In Terminal, change to this repository's folder and run:

   ```bash
   bash macos-companion/install.command
   ```

   Paste the extension ID when prompted. You may instead pass the ID as the one
   command-line argument. The installer compiles the source on your Mac and runs
   pure protocol checks before registering the host. It does not record activity.
5. Reload **Metron Mini** in `chrome://extensions` and reload your Metron tab.
   Enable activity recording in the **Metron Mini extension popup** when you want to use it. The extension
   connects the companion only for a live focus block with recording enabled.

The installer registers one extension ID in Google Chrome's default per-user
native-host location. It does not register Chromium, Chrome Beta/Canary, Chrome
for Testing, or a Chrome profile started with a custom user-data directory.
Rerun the installer with the new ID if you move or reload the unpacked extension
and Chrome gives it a different ID. Each Mac user must install it separately.

### Files installed

| Location | Purpose |
| --- | --- |
| `~/Library/Application Support/MetronActivity/metron-activity-host` | Locally compiled executable |
| `~/Library/Application Support/MetronActivity/uninstall.command` | Uninstaller |
| `~/Library/Application Support/MetronActivity/.metron-activity-owner` | Ownership marker for safe replacement/removal |
| `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/com.metron.activity.json` | Chrome registration allowing only the entered extension ID |

Existing files or symbolic links that do not match this installation are refused.
The installation directory is private to your user. The host writes no activity
files; activity reports remain in Metron's local browser storage.

## Privacy and lifecycle

| Situation | Companion behavior |
| --- | --- |
| Host starts, before `start` | Sends `ready`; reads no foreground app or idle state |
| Opted-in focus recording starts | Reads the frontmost app and elapsed input-idle time about once per second |
| At least 120 seconds without input | Sends `idle` with no app identity; the extension supplies this threshold |
| Sleep, screen sleep, or user-session transition | Sends `unavailable`; stops attributing these observations to an app |
| Sampling gap greater than 2.5 seconds or clock rollback | Sends `unavailable` for the first observation after the gap |
| Lock state | Chrome's `idle` API supplies definitive `locked` state; the host does not inspect private lock keys |
| `stop`, pipe closes, or an invalid message arrives | Stops observation, removes its observers, and exits |
| Chrome cannot receive messages | Exits instead of buffering activity |

The native host reads only `NSWorkspace.frontmostApplication`'s bundle identifier
and localized app name, plus the time since any input using the public
`CGEventSource.secondsSinceLastEventType` API. Names are limited to 80 UTF-16 code
units and stripped of control characters. Missing or unusual identifiers use a
fixed fallback; paths and process IDs are never used as identifiers.

There are no Accessibility window titles, screenshots, individual key/button
events, mouse positions, clipboard reads, shell-command execution, network
requests, or document/file-reading commands. The companion requests no
Accessibility, Screen Recording, or Input Monitoring permission. App availability
and idle classification still depend on what the running macOS session exposes.

Samples are observations at a point in time. The extension and Metron must bound
their attribution intervals and preserve unavailable gaps; a sample is not
evidence that an app was used throughout a delay or while the device slept.

## Protocol

Host name: **`com.metron.activity`**. Chrome launches it through
`chrome.runtime.connectNative`. Messages are UTF-8 JSON with a four-byte,
little-endian unsigned payload length on stdin/stdout. The host accepts a maximum
of **65,536 bytes per input message** and emits at most **4,096 bytes per message**.
No human-readable logging is written to stdout; fixed diagnostics go to stderr.

Commands:

```json
{"v":1,"type":"start","idleSeconds":120}
{"v":1,"type":"stop"}
```

`idleSeconds` accepts integer values from 15 through 3,600; it defaults to 120
when omitted. A repeated `start` updates the threshold without adding a timer.
`stop` terminates the host, so resuming requires a new native connection. Unknown
commands, malformed data, unsupported protocol versions, oversized messages,
and truncated frames fail closed.

Examples of output:

```json
{"v":1,"type":"status","status":"ready"}
{"v":1,"type":"sample","at":1760000000000,"kind":"app","appId":"com.google.Chrome","label":"Google Chrome"}
{"v":1,"type":"sample","at":1760000001000,"kind":"idle"}
{"v":1,"type":"sample","at":1760000002000,"kind":"unavailable"}
{"v":1,"type":"status","status":"stopped"}
```

`at` is an integer Unix timestamp in milliseconds. Non-app samples omit `appId`
and `label`. A status may be `ready`, `stopped`, or `error`; an error may include a
short, fixed message. The host never emits a guessed `locked` sample.

## Uninstall

Turn activity recording off in the **Metron Mini extension popup**, or quit Chrome. Then run:

```bash
bash "$HOME/Library/Application Support/MetronActivity/uninstall.command"
```

Read the prompt and type `REMOVE`. The uninstaller removes only the owned files
listed above and removes the installation directory only if it is empty. It
leaves other Chrome native hosts and Metron's browser history untouched. The
repository copy, `macos-companion/uninstall.command`, works as well. `--yes` skips
the local confirmation if you intentionally want an unattended uninstall.

To erase recorded activity, use Metron's activity deletion controls separately.
Removing the host registration does not forcibly kill a host that Chrome already
started; disabling recording or quitting Chrome closes that connection first.

## Development and verification

On a Mac, compile and run the non-recording checks:

```bash
xcrun swiftc -swift-version 5 -warnings-as-errors -O \
  -framework AppKit -framework CoreGraphics \
  macos-companion/MetronActivityHost.swift -o /tmp/metron-activity-host
/tmp/metron-activity-host --self-test
```

With Node.js available, check the real stdin/stdout boundary:

```bash
node macos-companion/protocol-smoke-test.cjs /tmp/metron-activity-host
node macos-companion/installer-smoke-test.cjs
```

The self-tests cover fragmented/coalesced framing, input bounds, invalid
commands, Unicode/name bounds, idle samples without stale app details, and gap
rules. The stdio checks verify inactivity before `start`, `stop`, EOF, malformed
messages, and bounded output. They never send `start` or inspect a real app.
The installer smoke test compiles and installs into a disposable directory,
checks the generated manifest, file permissions, and installed binary's
self-test, then verifies that uninstall refuses altered ownership information
and preserves unrelated files. The explicit `METRON_ACTIVITY_TEST_SUPPORT_DIR`
override redirects both scripts' destinations for this test; `HOME` is unchanged.
The temporary manifest is outside Chrome's registration directories, and the
test never connects Chrome or sends `start`. Do not set this test variable for
a normal installation. The scoped GitHub Actions workflow compiles and runs all
these checks on `macos-latest`.

These tests do not establish that foreground-app switching, screen lock,
sleep/wake, idle timing, or Chrome Native Messaging work on a particular Mac.
Check those on the intended Mac after explicitly enabling recording: switch
between Chrome and another app, pause the timer, lock/unlock, and sleep/wake.
Confirm recording stops on pause/disable and gaps are not assigned to the last
app. The companion cannot compile or validate AppKit interaction on Linux.

### Primary API references

- [Chrome Native Messaging: framing, lifetime, host locations, and allowed origins](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)
- [Apple: frontmostApplication](https://developer.apple.com/documentation/appkit/nsworkspace/frontmostapplication)
- [Apple: NSRunningApplication and main-run-loop property updates](https://developer.apple.com/documentation/appkit/nsrunningapplication)
- [Apple: secondsSinceLastEventType(_:eventType:)](https://developer.apple.com/documentation/coregraphics/cgeventsource/secondssincelasteventtype(_:eventtype:))
- [Apple: kCGAnyInputEventType](https://developer.apple.com/documentation/coregraphics/kcganyinputeventtype)
- [Apple: NSWorkspace sleep and session notifications](https://developer.apple.com/documentation/appkit/nsworkspace)
