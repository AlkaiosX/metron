# Plan ahead

Open Calendar and choose **Plan ahead**. Pick a source day, a date range and weekdays. The range starts tomorrow by default and covers two weeks. Shortcuts extend the selected start through 2, 4, 8 or 12 weeks. Dates use the device's local calendar, including around daylight saving changes.

**Use my routine’s workdays** follows your routine on each date, including changes to your schedule and individual workday overrides. Selecting weekdays yourself switches to manual selection. Your choices stay in place as you adjust the range. Dates explicitly marked as rest days stay protected in both modes.

- **Repeat a day** copies planned blocks, breaks and activity groups to dates without a schedule. For a complete activity, the copy uses the original rhythm even if a longer break delayed later intervals. A partial or inconsistent group prevents the copy. Include goals to copy their names and pacing settings. Existing goals with the same name keep their original settings. The source day stays unchanged.
- **Repeat goals only** adds missing goals and leaves schedules alone. Use it when opening a calendar date already created a starter plan. Goal names that differ only by letter case or extra spaces count as the same goal. A new date in this mode starts with an empty schedule.
- **Shift scheduled blocks** moves the whole schedule earlier or later by 15, 30, 60, 90 or 120 minutes. It skips days with fixed activities or active experiments and any shift that would overlap blocks or cross midnight.

Always review the date list before applying. The preview shows the first and last scheduled times, the number of goals to add and why particular dates would be skipped. The controls only change future dates. Days with recorded work or active timers are protected. New copies start without tracked time, ratings, completion marks or selected directions. Each copy is independent, so later edits to the source affect only that day.

**Undo last change** restores the last batch while the same workspace is open, provided its affected dates remain future, unstarted and unchanged. Reloading or replacing the workspace clears the undo history. Another batch replaces the previous undo point.

## Checks

Run `TZ=Europe/Athens node --test tests/week-plan.test.js`. The tests cover DST, fresh IDs and groups, preservation of existing data, guarded time shifts, stale previews, date and history limits, undo and local save failure. The tests use a local adapter and leave personal workspace data untouched.
