# Metron — optional schedule and feedback planner

Release `20261207.2`; engine `1.1.1`; document schema `1`.
Implemented 22 September 2026. This is a local, deterministic recommendation engine,
not an LLM, a clinical model, a calibrated predictor, or proof of cause and effect.
The “AI” label is accompanied by **Local engine · no LLM** in its window.

## 1. User flow

The main **Plan** page offers short plans for the next two or three hours, with
repeat and progressive Start slow choices. See [Quick plans](QUICK-PLANS.md).
The advanced full-day planner is under **More planning tools → Full-day planner**.
Its first window offers **Make my schedule** and **Improve future days**.

### Create a schedule

Choose a starting template, workdays, day window, work window, and work budget.
The standard, flexible, study, and evening templates are editable conveniences:
they are **not estimates of population averages or an optimal work prescription**.
The standard template has a 09:00–17:00 work window and a seven-hour inclusive work
budget. “Inclusive” means focus rounds **and their internal breaks**, including
explicit standalone timer breaks directly following existing work. Actual focused
minutes are shown separately; the planner never equates office hours with deep work.

Select activities you actually do. Gym/strength, running, tennis, football, walking,
yoga, music, creative hobbies, leisure reading, friends/family, caregiving, commuting,
housework, cooking/meals, and relaxation are available. None is compulsory or
preselected. Custom named activities are supported, including a separate work
category. Each preference has a duration, preferred time, selected weekdays, and an
optional time pin. Routine notes are saved for the user; this version does not parse
them into constraints. Enter constraints in the structured controls instead.

Choose whether to keep the existing day or rebuild untouched, unpinned blocks.
Generating a draft saves the routine/learning choice but does not change the
calendar. Review, rename, change times/durations/rhythms, add or remove rows, and
then explicitly approve. Impossible or conflicting entries are reported, not
silently omitted without notice. No timer starts and no minutes are recorded by
planning, rating, or accepting a suggestion. Kept blocks are visible with start/end
times; preview totals reconcile existing and new work against the daily budget and
update when the draft is edited. Rebuild prepares a new preview before approval.

### Record an experience

Feedback learning starts **off**. It can be enabled during onboarding or in Privacy.
Each newly completed focus interval now opens a required one-tap check-in in both
Minimal and Full modes: Great (+1), OK (0), or Not good (−1). The next timer cannot
start until the answer is saved. Old completed history, breaks, admin/personal
blocks and tiny-start timers do not generate prompts. Pending prompts persist
through reload. See `COMPLETION-FEEDBACK.md` for the completion/start contract.

Answers are saved with their local calendar blocks even when learning is off.
With learning enabled, new answers also enter the learning journal. **Review this
block**, **History**, and **Day reflection** provide optional detailed feedback.

After the initial rating, optional reason chips appear. Positive reasons include
focused, energized, enjoyed it, restored, and right length. Negative reasons include
tired, distracted, unclear next step, too long, rushed, interrupted, uncomfortable,
hungry, and stressed. Neutral reasons include steady, mixed, some distraction, and
enough energy. Up to six reasons and a 1,000-character private note can be saved.
The required completion check-in needs only a rating; reasons and notes remain optional.

When learning is enabled, actual timer start/stop metadata can prefill timing.
An untimed manual completion can save a rating with unknown timing; it is excluded
from timing comparisons until actual context is confirmed. Choosing a
preceding activity confirms that it occurred; scheduled exercise is not assumed to
have happened. Unknown context can be left unknown. Retrospective confirmation
does not create focused minutes. Future or more-than-180-day-old experiences are
not accepted for learning.

One rating per date/scope/target is retained. Rerating updates it. Day reflections
remain in the journal but are excluded from block analysis. Notes are not interpreted
by a language model, sentiment classifier, or keyword-to-diagnosis mechanism.

## 2. Evidence model

All derived scores are recalculated from normalized feedback. No opaque model file,
training service, neural weights, analytics SDK, or population-level dataset is used.

For record i, its score y_i is −1, 0, or +1. Let a_i be its age in days, k_g the number
of interval observations in the same activity/date, and m_cd the number of distinct
rated activities in its category/date. Its weight is:

    w_i = 2^(-a_i / 28) × (1 / k_g) × min(1, 2 / m_cd)

When a whole-activity rating is used alone, k_g = 1. When any interval with usable timing in that
activity has feedback, the whole-activity score is omitted from analysis rather
than counted again. The journal still retains both. Thus four Pomodoro ratings are
not four independent days, and prolific rating on one day cannot dominate merely
through record count. More recent experiences receive more weight; the recency
half-life is 28 days. Missing ratings are not failures or neutral observations.

For a group G, the engine calculates:

    total weight W = sum(w_i)
    weighted mean M = sum(w_i × y_i) / W
    effective record count = W² / sum(w_i²)
    shrunken score S = sum(w_i × y_i) / (W + 4)

The prior of four neutral units reduces the magnitude of small-sample scores.
This is a shrinkage heuristic, not a Bayesian probability of a cause. Record counts,
distinct days, weight, and effective count remain separate quantities. Effective
record count is **not** a claim of statistical independence.

### Required evidence

Each side of a surfaced contrast must contain at least four usable records from
at least three different dates, an effective count of 2.5, and total weight of 1.25.
The absolute weighted-mean difference must be at least 0.25 on the −1 to +1 scale.
A single bad evening or a single good trial day cannot establish a pattern. These
are versioned product guardrails, not empirically validated significance thresholds.

Groups currently examined:

| Feature | Grouping |
| --- | --- |
| Time of day | Before 09:00; 09:00–12:00; 12:00–17:00; 17:00 onwards |
| Weekday | Each weekday versus other days, with the same evidence safeguards |
| Focus-round length | Short ≤30 min; medium >30–60 min; long >60 min |
| Preceding activity | Confirmed immediate context within 120 min, including detailed kinds such as gym or music |

Time, weekday and round-length contrasts currently concern work. Sequence contrasts
can concern any supported target activity category. The model examines first-order
pairs, not all multi-step activity chains, physiological fatigue, sleep recovery,
travel times, or multi-day causal mechanisms.

Sequence comparisons use only time-of-day bins present in both exposed and
comparison groups. Comparison weights are rebalanced to the exposed group’s time-bin
distribution. This matching is also used by the schedule-slot score. If all work
following gym occurred in the evening and all comparison work in the morning, the
engine does not add a separate gym effect from that comparison. This reduces one
obvious confound; it does not remove all confounding within bins or by task type,
sleep, health, workload, motivation, or reporting behavior.

Reason tags accompany patterns as weighted descriptive clues. A “tired” tag does
not become an extra independent negative vote, and there is no built-in rule that
“gym causes tiredness.” Free-text notes and day-level ratings are excluded.

Surfaced negative contrasts are labelled **Tentative pattern**, show the comparison
counts and weighted ratings, and can be dismissed. Multiple groups are examined:
there is no multiple-testing correction, p-value, confidence interval, or probability
of causation. Avoid presenting this score as any of those in future revisions.

## 3. Schedule construction

This is a bounded greedy scheduler, not an exact global optimizer.

1. Preserve existing entries according to the explicit keep/replace choice.
   Started, completed, rated, and pinned entries remain protected.
2. Place selected pinned commitments first; report any that cannot fit.
3. Place selected flexible non-work activities near their preferred times.
4. Subtract already-existing inclusive work from the requested daily work budget.
   Standalone timer breaks contiguous after work count once, like internal breaks
   in grouped work. Unrelated relaxation, personal activities and gaps do not.
5. Fill free work-window slots in blocks of up to 120 minutes, using 15-minute
   candidate start increments. Apply the requested internal rhythm to each block.
6. Check overlap, day limits, activity count, interval count, and current-time
   restrictions, then produce an editable preview with an unplaced-time warning.

With adequate personal evidence, candidate work slots receive a bounded score from
contrasts of shrunken subgroup scores:

    P = 0.40 × time effect
      + 0.15 × weekday effect
      + 0.15 × focus-length effect
      + 0.30 × matched preceding-activity effect

Unsupported effects contribute zero; missing features are not renormalized into
artificial confidence. P is clamped to [−1, +1]. The slot ranking uses 180 × P minus
a small elapsed-day penalty, with earlier times breaking ties. Without usable
history the result is an editable routine template, not “personalized AI.”

The scheduler does not remove selected music, care, food or exercise to increase
work credit. It reports infeasibility instead. Unplaced items require user attention.
Custom rhythm segmentation matches the existing timer engine, including shortened
last intervals and longer Pomodoro breaks. Workdays and each activity’s weekdays
are respected. A day off does not quietly acquire new work.

Limits: 20 routine preferences, 40 day activities, 160 day intervals, 12 hours maximum
inclusive work budget in the onboarding controls. One activity cannot cross midnight;
split it across dates. The app uses device-local wall times, not a timezone-aware
calendar server. Overnight/rotating shifts and travel between timezones need manual
review in this version.

## 4. Proposed changes and small trials

**Improve future days** examines a chosen existing day and suggests a small change
when an eligible contrast exists. It does not automatically create a weekly calendar
or run background rescheduling. Possible changes include moving work away from a
lower-rated time bin, moving a preceding activity after work, or trying 25/5 rounds
instead of longer rounds. Each proposal shows before/after and a caveat.

Time/order changes preserve activity duration and rhythm. A shorter-round experiment
preserves the wall-clock work block but changes focused minutes versus break minutes;
the preview displays that difference. No started or pinned commitment is moved.
Each click applies one reviewed change. A stale preview is rejected if the calendar,
feedback, or workspace changed since it was generated.

An approved change stores an engine version, feature, baseline feedback identifiers,
and the future activity/date assignment. Applying the same feature suggestion on
another day extends the active trial. Baselines are restricted to observations
before the trial creation date; same-day observations are not retrospectively used
as pre-intervention evidence. Compare several assigned days by rating them normally.
Reports use the same minimum-evidence rules and distinguish gathering feedback,
tentative improvement, tentative worsening, and no clear change.

Users can mark a trial worth keeping or stop it. Marking it worth keeping is a user
judgment, not automatic scientific confirmation. Stopping does not undo already
approved changes. Manual edits to an assigned calendar activity invalidate that
trial’s assignments for that date conservatively. A trial supports up to 100 assigned
sessions; create another comparison after stopping a full one.

**Limitations:** before/after ratings are not a randomized experiment. Schedule
adherence, changed task difficulty, changing sleep, expectations, missing responses,
and regression to the mean remain possible explanations. The app does not independently
verify treatment compliance. Work ratings improving after gym is moved later means
“ratings improved under this arrangement,” not “gym was proven to cause fatigue.”

## 5. Privacy and persistence

The optional learning permission is separate from authentication and necessary
workspace saving. No advertising cookie, tracker, or LLM request is added. With
learning disabled, basic schedule creation and required local block check-ins remain
available. New learning records and extra learning timestamps are not collected;
local check-in answers and retained learning history are not used in suggestions.

The hosted and portable apps save in their existing local workspace. Optional
Friends does not upload check-ins, feedback, notes or learning records. No database
migration, extra account service, API key, new runtime package, or external AI
endpoint is required. Existing local-tab conflict handling remains in place.

The active feedback window is 180 days, capped at 2,000 records; trial history is
capped at 100 trials. Normalization on load and on feedback writes expires old records.
There is no background server job that purges dormant accounts at precisely 180 days.
Block check-ins and extra timing fields remain until planner-data erasure or removal
of the corresponding calendar data. A restarted block replaces its current check-in;
this does not create an unbounded per-block event log.

**Erase planner data** removes the routine, ratings, notes inside those records,
trials, dismissed suggestions, and extra learning timestamps from the active workspace
and switches learning off. The calendar, focused minutes, and other app notes remain.
**Exports and copies on other devices
are not purged by that button.** A restored older backup can restore old preferences
and feedback; review Privacy again after restoring. Account deletion and deployment
retention policies are separate controls. There is also a planner-data JSON export;
full workspace backup/import remains the supported restoration mechanism.

The UI states this scope explicitly. It is not a certification of legal compliance.
Before public launch, the operator must review privacy disclosures, retention and
backup deletion, consent behavior, security, and the applicable rules. A generic
“accept cookies” banner is not treated as a substitute for these controls.

## 6. Implementation and future revisions

| File | Responsibility |
| --- | --- |
| `static/planner-engine.js` | Pure normalization, weighted analysis, generation, proposals, trial summaries |
| `static/planner-ui.js` | Onboarding, review, feedback, trial controls, consent; integrates existing calendar/timer |
| `static/planner.css` | Scoped responsive modal and feedback styles |
| `app/planner.py` | Bounded validation before existing account workspace persistence |
| `tools/build_offline.py` | Same source compiled into downloadable HTML and versioned PWA shell |

Engine constants are centralized in `CFG`. Keep raw confirmed ratings as the source
of truth, bump engine/build versions when behavior changes, and rerun synthetic
contradictory/sparse history fixtures. Evaluate actual suggestion acceptance, missing
feedback, stability and out-of-sample ratings before tuning a threshold to claim
improved outcomes. Avoid maximizing positive ratings by quietly reducing work or
removing valued activities.

An eventual LLM adapter can interpret user text into a **reviewable structured
proposal**, while this engine continues enforcing hard constraints and protecting
history. It should use a separate opt-in, disclose what leaves the device, keep model
credentials on the server, and never give a model direct authority to rewrite the
calendar or treat language-generated explanations as observed causal evidence.
No such adapter is implemented or invoked in this release.

## References and interpretation

These references support the cautions, not the numerical engine settings:

- Australian Bureau of Statistics, “Correlation and causation,” 2 February 2023:
  https://www.abs.gov.au/statistics/understanding-statistics/statistical-terms-and-concepts/correlation-and-causation
- UK ICO, “Guidance on the use of storage and access technologies,” updated 29 April
  2026: https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/

The 28-day half-life, thresholds, four neutral prior units, feature weights and
120-minute context window are explicit engineering choices awaiting user-data
validation. They are not extracted from these references or medical studies.
