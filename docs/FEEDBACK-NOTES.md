# Optional feedback notes

Release **20261207.5**.

## What changed

The usual completion check-in still needs one tap: **Great**, **OK**, or
**Not good**. **Other / add a note…** reveals an optional text box above those
answers. Choosing a rating saves the rating and note together; opening the note
box does not bypass the required rating. Typing is never required.

After an open-ended **BREAK**, the five preset reasons still save and continue in
one tap. **Other…** opens an optional text box with **Save & continue**. An empty
note is valid. **Back to reasons** preserves the draft while choosing a reason;
**Back to break** or Escape explicitly cancels the return and keeps the timer
paused. A draft belonging to a cancelled return is discarded only after that
cancellation saves successfully.

There is no new permanent Lunch button or adaptive questionnaire in this release.
See [the adaptive-feedback proposal](ADAPTIVE-FEEDBACK.md) for possible next steps.

## Saving and privacy

- Notes stay in the local workspace. They are not sent to Friends or an AI
  provider, and the current engine does not interpret their text.
- Text is optional, trimmed and limited to 1,000 UTF-16 code units, matching the
  existing note field and HTML input limit. Truncation does not leave a trailing
  half of an emoji surrogate pair. Rendering treats all notes as plain text.
- Completion notes are saved with the completed block even when learning is off.
  With learning on, an eligible check-in also updates the existing deduplicated
  learning entry; adding text does not create another observation.
- A previous interval note survives the ordinary one-tap completion answer.
  Opening the editor prefills it; explicitly clearing it removes that text.
- Notes on completed blocks last with those blocks until removed or erased.
  Optional learning entries retain their existing 180-day/2,000-record limits.
  Break notes share the existing 180-day/500-record break-history limits.
- Unsaved editor text is an in-memory draft, not a saved note. It is preserved
  through local recovery and blocks a silent incoming-tab replacement after blur.
  Closing the browser before saving can discard it.
- Save failures retain the pending completion or break and its draft. A failed
  save never resumes the interrupted timer or claims the note was saved.

## Reviewing, exporting and removing

**Feedback → History** shows saved notes, including while learning is off. A block
note already shown identically in its learning entry is not displayed twice.
The local notes section shows the latest 20; the break section shows the latest 10.

The optional learning editor mirrors an edited interval note back to its answered
block check-in. Removing a local block note keeps its rating and recorded time;
it also clears the matching interval learning note. Deleting a break check-in
removes its reason, note and duration, without altering recorded focus time.

**Export planner data** includes `localCheckInNotes` and `breakHistory`, in addition
to the optional learning data. This export contains all saved block notes, including
mirrored notes; date and block identity allow a consumer to deduplicate them. The
normal workspace backup also includes saved notes and supports restoring them.

**Erase planner data** removes answered block check-ins, their notes, the learning
journal and break history. Required unanswered completion gates remain, without
their optional learning timing. Calendar blocks and recorded focus time remain.
Earlier downloaded copies are not modified by a deletion.

## Validation

`npm test` passed **215/215 tests**, with no failures or skips: the existing 188
checks plus 27 new note tests/subtests.

The integration suite covers note persistence with learning on/off, required
ratings, preserved and explicitly cleared notes, preset break reasons, optional
empty text, cancellation, save failures and recovery, stale owners/tokens,
cross-tab drafts, normalization, escaping, reload, backup restore, history
deduplication, deletion/erasure including failed saves and explicit recovery,
advanced edits and Friends-payload exclusion.

Real Chromium checks passed at **1280 × 900** and **390 × 844**, covering default
one-tap paths, optional note entry, exact interrupted countdowns, reload and
plain-text history. Long unbroken notes wrapped, mirrored notes appeared once,
and no horizontal overflow, uncaught page errors or external requests occurred.
The portable file passed direct `file://` note/history checks and was rebuilt
after the final persistence guards. Physical Safari and the macOS wrapper are
not independently tested by these checks.
