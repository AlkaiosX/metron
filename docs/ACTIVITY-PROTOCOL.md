# Activity companion protocol, version 1

Activity is an optional description of foreground application/website use during
recorded focus segments. It never changes timer totals, goal allocations,
post-bell work credit or Friends summaries. Collection is explicitly enabled in
the extension popup, independently of planner learning.

## Page and extension

The content bridge is restricted to the top-level Metron page at
`https://alkaiosx.github.io/metron/`. Messages must have matching window source,
origin, version, type and bounded fields. The page never enables native capture.

Page messages use `source: "metron-activity-page"` and `v: 1`:

- `request`: `{epoch}` to request status and queued observations.
- `context`: flat `{epoch, active}` from `activityContext()`.
- `ack`: `{requestId, epoch, ok: true}` only after a successful local transaction.
- `clear`: `{epoch}` with the new epoch returned by clearing activity history.

`active` is null, or `{id, runId, date, blockId, startedAt, deadline}` for an
eligible, saved focus segment. IDs are strings, at most 100 characters. Dates
are `YYYY-MM-DD`; times are integer Unix milliseconds. A paused or ended timer
has no active segment. The extension respects the deadline independently of
delayed page callbacks and stops when the owning Metron tab closes.

Extension messages use `source: "metron-activity-extension"` and `v: 1`:

- `request-context`: the page immediately publishes current context.
- `status`: `{enabled, mode, state, message, pending, epoch, owner}`.
- `batch`: `{requestId, epoch, records}`.

Mode is `mac` or explicitly selected `chrome`. Status is `off`, `waiting`,
`recording`, `paused`, `setup-needed`, `unavailable`, or `other-tab`.
Only one Metron tab owns an active collection context. A 90-second context
lease bounds disconnects; the extension requests context about every 15 seconds
while collecting, in addition to the page heartbeat. Ordinary hidden-page timer
throttling must not turn a valid long block into a disconnected session.

Each observation is `{id, segmentId, startedAt, endedAt, kind, appId?, label?,
domain?}`. Kinds are `app`, `site`, `idle`, `locked`, `unavailable`, and `excluded`.
Only normalized hostnames are persisted for sites. Full URLs, titles, document
contents, mouse coordinates, keystrokes and screenshots are outside the protocol.

Observation IDs survive retries. The extension retains bounded pending batches
until acknowledged. The workspace validates and clips observations against known
focus segments and handles duplicate IDs and overlapping ranges without double
counting. Unobserved coverage is explicitly unavailable. An epoch change discards
pending observations from the previous history, including after deletion.
Explicitly restoring a workspace backup creates a fresh activity epoch while
retaining its validated history; an old retired epoch cannot reactivate capture.

## Native messaging host

Host name: `com.metron.activity`. Chrome launches the installed executable through
Native Messaging. The host allowlists the extension ID in its manifest. There
is no network listener, server account or automatic login item.

Messages use a four-byte little-endian payload length followed by UTF-8 JSON.
Input is bounded to 64 KiB. Standard output contains framed protocol messages
only; diagnostics use standard error.

- Start: `{v: 1, type: "start", idleSeconds: 120}`.
- Stop: `{v: 1, type: "stop"}`.
- Sample: `{v: 1, type: "sample", at, kind, appId?, label?}`.
- Status: `{v: 1, type: "status", status, message?}`.

While explicitly started, the native host samples about once per second.
Application identity comes from NSWorkspace, not window titles or screen access.
Idle samples do not carry the preceding app name. Stop or end-of-input stops
collection. The extension accepts intervals only between consecutive samples no
more than 2.5 seconds apart; sleep, missing samples and disconnections cannot
extend the previous application through an unobserved gap.

Chrome-domain attribution additionally requires Chrome to be foreground and its
window focused. A selected tab in a background browser never accrues site time.
Private or excluded contexts appear as excluded, without their identity.
Chrome-only mode reports time outside focused Chrome as unavailable.

## Workspace and reporting API

`static/activity-core.js` normalizes bounded activity history. Workspace helpers:

| Function | Contract |
| --- | --- |
| `activityContext(now)` | Current epoch and durably saved eligible focus segment |
| `recordActivityBatch(epoch, records)` | Atomic validated save; returns `{ok, accepted, rejected, message}` |
| `activityReport({date, runId})` | `{totalMs, observedMs, unavailableMs, rows}`; rows contain `{key, label, kind, ms}` |
| `activityRunOptions(date)` | Run options `{id, title, startedAt, totalMs}` intersecting a local date |
| `activityRunForCompletion(item)` | The completion's run ID or null |
| `clearActivityHistory()` | Atomic removal and epoch rotation, preserving timer accounting |
| `exportActivityHistory()` | Sanitized local activity data |

Daily reports intersect local calendar boundaries. Block reports use an
immutable run ID and retain pause/resume boundaries. Restarting creates a new
run; imported old blocks do not acquire guessed historical activity.
