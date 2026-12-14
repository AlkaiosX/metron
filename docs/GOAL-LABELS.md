# Goal label suggestions

Metron suggests **Deep** or **Shallow** from the words in a goal title. You know the work best. Use the label that fits this particular task.

| Goal title | Suggestion | Reason |
| --- | --- | --- |
| Write a paper | Deep | The action is writing the paper. |
| Email supervisor about the paper | Shallow | The immediate action is email. |
| Σύνταξη αγωγής | Deep | Drafting a claim calls for legal reasoning. |
| Κατάθεση αγωγής | Shallow | The phrase describes filing the claim. |
| Έρευνα και emails | No suggestion | The title combines different kinds of work. |
| Project X | No suggestion | There is no recognised activity. |

## How matching works

The [local dictionary](../static/goal-labels.js) contains 1,588 distinct normalised words and phrases across 18 categories. The 1,047 Deep entries and 541 Shallow entries include spelling variants and inflections. Of these entries, 919 use the Latin alphabet, 653 use Greek and 16 combine both. The counts are available from `MetronGoalLabels.stats`.

1. The matcher reads up to 300 UTF-16 code units, the goal field’s limit. It normalises case, accents, Greek final sigma and common punctuation. It looks for whole words, so “mail” will not match “mailbox2”.
2. Within each part of a title, an identifiable action takes priority over a subject and then a generic verb. The earliest specific action wins. A longer phrase at the same position takes priority over a single word.
3. Separators such as “and”, “και”, “or”, “ή”, a comma, a slash or a plus sign can identify different tasks. The accent in “ή” distinguishes the conjunction from the article “η”. Conflicting task or topic labels give an unknown result. A generic verb can share an object with another action, as in “read and reply to emails”. “Review” on its own is ambiguous. “Review code” and “review invoices” use the rest of the title.
4. The result includes the suggested label, the matched words and a category. A mixed result uses `unknown` with category `Mixed`. An unrecognised title returns `unknown` with an empty category.

This is a fixed rule set. It uses no AI, external services or browsing history. The matcher never reads or changes saved goals, timers or feedback. It cannot infer the difficulty of a specific email, understand every Greek inflection or reliably interpret negation. A label describes an intended kind of activity. It cannot measure concentration or quality.

## Checks

From the app directory, run `node --test tests/goal-labels.test.js`. The examples check English, Greek, mixed-language input, punctuation, ambiguous tasks, boundaries and equivalent results in CommonJS and a browser-like script context. They do not measure accuracy on real user goals.
