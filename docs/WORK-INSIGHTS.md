# Work insights

The work breakdown reads the existing local timer, goal allocation and habit records. It never writes to the workspace, starts a timer, contacts a service or changes Friends totals. The report can be recomputed after an edit or deletion. No free-text feedback, goal notes or activity observations enter the analysis.

## What contributes to total work

Total work combines the existing focus total with time in explicit Admin blocks. The latter counts as shallow work. Breaks, tiny starts and personal activities are outside this total.

The summary uses the goals confirmed at the end of each run, including their recorded millisecond shares. Equal shares are the app's allocation rule when several goals are chosen. The shares do not measure exactly how long each task took. The planned direction alone earns no time. A goal can be complete without recorded work or have time without completion.

Each focus block can contribute at most its retained timer time. Deleting a block removes that timer contribution without erasing its independent goal history. Extra work explicitly confirmed after the bell follows the dates in the work log, including a split at local midnight. Its labels follow the original session. Work without an allocation, manual time, running focus and unrecognised labels remain unclassified. The deep percentage divides deep time by **all** recorded work, including unclassified time.

## Start windows

With planner learning enabled, the report matches interval records to their block, current completion marker and confirmed goal allocation. A reopened block may retain several historical goal sessions, but only a matching rated run enters the time comparison. The app ignores missing timing, scheduled guesses, mixed or unclassified sessions, and entire-activity or day ratings. It uses only an observed or explicitly confirmed start time. Erasing feedback removes those ratings from the comparison. Disabling learning hides the comparison.

Each two-hour local start window needs at least four eligible ratings across three distinct dates in the trailing 56 days. The report averages ratings within each date and then across dates, giving dates equal weight. Great, OK and Not good score +1, 0 and −1. A window is highlighted only when at least two qualify and the leader exceeds the runner-up by at least 0.25. These thresholds are product choices. The display describes how the user rated the work and does not establish productivity or causation.

## Next attempt and weekly experiment

The last seven dates supply the obstacle reminder. With learning enabled, general reminders can use explicit interval tags from a current answered focus block even when it has no goal allocation. A selected goal requires tags matched to a run credited to that goal alone. Otherwise the app checks the daily starting obstacle on dates when the goal received time. The copy distinguishes the two sources. Each reason gets one vote per date with the most recent date breaking ties. A difficult rating by itself supplies no explanation.

The suggested experiment uses the preceding full Monday–Sunday week. A reported obstacle takes priority, followed by a shallow-heavy work mix across at least two active dates, then fewer than half of at least two goals checked off. The default experiment is to leave a next step. The current review covers Monday through the selected day against the same weekdays one week earlier. Workdays in that comparison are dates with positive recorded work. Future days are excluded. Unequal schedules and a partial day can affect comparisons.

Run `node --test tests/work-insights.test.js` to check the read-only module with synthetic records.
