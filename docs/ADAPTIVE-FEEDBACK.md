# Adaptive feedback — proposed design

**Status: PROPOSAL, not an implemented feature.** The change accompanying this
document adds optional **Other…** free-text notes. It does not analyse those notes,
add adaptive follow-up questions, add a Lunch control, or make quick plans learn
from manual break reasons. Existing local learning remains as described below.

## Goal

Help a person choose a workable next few hours with minimal interaction. Learn
from reported experience and actual sessions, offer one understandable adjustment,
and reassess it. Time spent answering questions is a cost, not a success metric.

## Existing foundation and missing connections

The optional local engine already compares ratings by time of day, weekday,
focus-round length and preceding confirmed activity. It uses recent observations
more strongly, reduces duplicate and same-day weighting, and shrinks sparse scores
toward neutral. Preceding-activity comparisons are matched by time-of-day bins.
These are tentative associations, not explanations of cause; see [PLANNER.md](PLANNER.md).

The required completion rating is saved locally even when learning is off. Only
eligible new feedback enters the optional learning journal when learning is on.
Unknown actual timing remains unknown. Notes are retained but not interpreted.

Two connections are still missing:

- Manual BREAK history, including a food reason, is not joined to subsequent
  actual work feedback for these comparisons.
- The engine's learned slot score is used in the full-day planner, not to rank
  quick-plan rhythm candidates.

The current minimum counts, distinct-day requirements, recency weights and
shrinkage are versioned product guardrails. They are not validated significance
thresholds, confidence intervals or calibrated probabilities.

## Proposed interaction

Keep one prominent **BREAK** control. Food can remain a reason inside that flow;
a second permanent Lunch button is unnecessary for the first iteration. A later
meal shortcut should be justified by observed use, not added by default.

| Moment | Proposed interaction | Purpose |
| --- | --- | --- |
| Work ends | Existing one-tap rating | Record the reported experience |
| A clarification could change an available suggestion | One optional question with 3–4 choices | Distinguish possible explanations |
| A food break ends | Reuse the existing return flow, avoiding another modal | Record relevant context before the next session |
| Another plan is requested | One suggestion, with Try / Keep my plan | Let the user accept one modest adjustment |

For example, after a difficult session following food: **“What made it difficult?”**
with **Sleepy**, **Felt very full**, **Hard to get started**, and **Other…**.
Provide a small no-answer action. Other text remains optional and naturally takes
more effort than a button answer; do not require typing to continue.

Most sessions should need only the existing rating. Where a follow-up is useful,
the rating and a reason should normally take two choices. Do not stack a reason,
readiness question and new questionnaire into consecutive compulsory popups.

A starting budget such as **at most one extra adaptive question per day** is a
product hypothesis to evaluate, not a research-established optimum. Respect a
user's decision to decline further questions. Sometimes the best action is no
question and no suggestion, consistent with JITAI design principles [1].

## Recognize, understand and predict

1. **Recognize:** look for repeated within-person associations across distinct
   days, comparing similar sessions where possible. A bad morning is an
   observation, not a permanent “morning person” label.
2. **Understand:** ask only when a self-reported answer can distinguish useful
   next actions. Keep reported explanations separate from inferred patterns.
3. **Predict:** rank a small feasible set: the familiar rhythm, a shorter first
   block, Start slow, or an adjusted break. Preserve pinned commitments, the
   available time window and the user's explicit choices.
4. **Adapt:** show one proposed change and a short reason. Do not silently
   replace the user's calendar or infer a health condition.
5. **Reassess:** keep, revise or retire the association as comparable observations
   accumulate. Preferences can change; an old pattern need not remain active.

Example: **“Long blocks after meals have often felt difficult. Try a 20-minute
first block?”** This proposes a scheduling experiment. It does not establish
that food caused the difficulty or that the person should change their diet.

## Data and evidence safeguards

- Join an actual break to the next actual work run, using observed timestamps
  and a clearly defined time window. A planned meal or scheduled block is not
  evidence that either happened. Preserve unknowns and actual timing provenance.
- Retain the session/run identity, actual start and active duration, planned
  rhythm, actual break type/duration, recent work load, rating and optional reason.
  Link explicitly rather than guessing from overlapping schedule labels.
- A skipped answer, refused suggestion or missing observation is **missing**, not
  a bad outcome. Record question eligibility and whether it was answered so that
  selective response can be examined without pretending it is random.
- Asking about fullness only after bad ratings creates a selected sample.
  Occasionally ask the same question independently of outcome, or collect it at
  meal return before work. Keep this within the same question budget.
- Use only information available **before** a recommendation in predictive
  evaluation. A reason supplied after a session can inform later hypotheses but
  cannot be treated as a known input to that session's prediction.
- Consider time of day, task type, recent work and interruptions as competing
  explanations. Matching reduces particular confounds; it does not prove cause.
- Preserve shrinkage and distinct-day safeguards. With sparse or incomparable
  data, fall back to the user's preferred rhythm instead of confident advice.
  A heuristic score must not be displayed as a probability of success.
- Evaluate future models on later or held-out **days**, not randomly split
  overlapping sessions from the same day. Report uncertainty and coverage.

## Small accepted changes, then reassessment

Start with a user-approved change to one main parameter where feasible: a shorter
first block after food, a longer meal break with the next block unchanged, or a
different morning rhythm. Record the offered choice, acceptance, actual exposure
and later reported experience. Keep the explanation short and the change reversible.

Self-selected before/after comparisons remain observational. Task difficulty,
sleep, time and other changes can explain a difference. A later explicit experiment
mode could repeatedly randomize between acceptable options to estimate their
proximal effects; microrandomized trials provide a methodological basis [2].
That would be a new feature, not a claim about current experiments.

Track reported helpfulness alongside interruption and return behavior. Completion
rate alone can improve mechanically when blocks become shorter; timer minutes are
not proof of productive attention. Reassess both usefulness and question burden.
HeartSteps illustrates that effects of suggestions can diminish over time [3].
Its physical-activity findings do not establish a benefit for Metron productivity,
walking after meals, or any particular break duration.

Do not derive overeating, inadequate nutrition, a medical condition or a diagnosis
from negative feedback. A walk could be an optional user-selected scheduling
experiment, not a prescribed remedy inferred from the data.

## Free text and future AI

Keep the original note separate from any future inferred tags or summary. A later
language model could propose editable tags, preserving provenance, uncertainty
and user corrections. It must not invent events or turn sentiment into a diagnosis.
Structured observations should remain the evidence used for numerical comparisons.

Saving a note must not activate analysis or upload. External AI processing would
require separate explicit consent explaining which data leaves the device. Preserve
local deletion/export controls and keep feedback outside Friends time sharing.
An LLM is not required for the initial statistical comparisons. More elaborate
context-dependent learning is a later option, not a prerequisite [4].

## Proposed delivery order

1. Optional Other notes: the limited change accompanying this document.
2. Join actual break events to work outcomes; add one selective clarification and
   one transparent quick-plan suggestion, respecting optional learning.
3. Add reassessment of accepted single-parameter changes and evaluate burden.
4. Consider calibrated models or contextual learning only after suitable data and
   evaluation exist; add note interpretation separately if useful and consented.

## Primary sources

1. Nahum-Shani et al. *Just-in-Time Adaptive Interventions (JITAIs) in Mobile
   Health: Key Components and Design Principles for Ongoing Health Behavior
   Support.* Annals of Behavioral Medicine, 2018. Supports context-sensitive
   decision rules, burden management and a deliberate no-intervention option.
   https://academic.oup.com/abm/article/52/6/446/4733473
2. Klasnja et al. *Microrandomized trials: An experimental design for developing
   just-in-time adaptive interventions.* Health Psychology, 2015. Supports
   repeated randomization to estimate proximal effects and their moderation.
   https://pubmed.ncbi.nlm.nih.gov/26651463/
3. Klasnja et al. *Efficacy of Contextually Tailored Suggestions for Physical
   Activity: A Micro-randomized Optimization Trial of HeartSteps.* Annals of
   Behavioral Medicine, 2019. Primary trial illustrating changing effects of
   suggestions; the outcome was physical activity, not focus or productivity.
   https://academic.oup.com/abm/article/53/6/573/5091257
4. Liao et al. *Personalized HeartSteps: A Reinforcement Learning Algorithm for
   Optimizing Physical Activity.* 2019 preprint. Describes context-dependent
   policies learning from incoming data; it does not validate a Metron model.
   https://arxiv.org/abs/1909.03539
