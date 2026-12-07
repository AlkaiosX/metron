# Plan the next few hours

Metron's Plan page starts with **Next 2 hours**, **Next 3 hours**, and **Start slow**. The Focus page has the same planning shortcuts and **Add block**.

Today's plan preview has two prominent choices:

| Choice | Behavior |
|---|---|
| **Start now** | Build from the current minute and replace unused flexible work. The primary action saves the new plan and starts its first block. |
| **After my plan** | Preserve the existing schedule and append after its last block. |

**Start now** is the default for a new short plan today. Its consequence line shows how many unused blocks will be replaced and how much work is already recorded. Partly used blocks are moved to local history with their exact tracked and remaining milliseconds; they are not marked completed or converted into manual entries. Completed history, personal commitments and fixed activities are retained. A protected conflict is shown explicitly, with a shorter-work-block option when there is space before it. The planner does not move an immediate plan into the evening without telling the user.

**Save plan** applies the replacement without starting a timer. Both immediate actions pause the previous timer first. Required completion feedback, readiness and open BREAK flows still gate any new timer start. Since release **20261207.6**, an active BREAK or explicit break extension also holds structural edits to its affected program until Continue, keeping the draft. Unrelated future dates remain editable. Future dates use after-plan or explicitly chosen-time scheduling. **Change name or start time** remains available for a custom non-overlapping start.

**Same plan again** recalls the last successfully saved rhythm, duration and Start slow settings and opens a fresh preview. **Add a block** remains a separate add-only flow for work, breaks or personal time, with common durations and an optional name. Adding one block does not replace the day's remaining work or pause a running timer. Appended/custom plans keep their existing calendar and timer protections.

## Rhythms

| Choice | Work | Breaks |
|---|---|---|
| Steady | 50-minute rounds | 10 minutes |
| Short rounds | 25-minute rounds | 5 minutes; 15 after every fourth round |
| Start slow | Default 10 → 15 → 20 → 25 → 30 → 35 → 40 minutes, then capped at 40 | Default 5 minutes; 15 after every fourth round |

**Adjust Start slow** exposes first work duration, increment, cap, short break, long break and a long-break frequency of **3, 4 or 5** work blocks. Complete work/break cycles are fitted inside the requested two- or three-hour horizon. The quick planner does not shorten a final focus round into a smaller one or silently stretch the breaks. Remaining time is shown as free space: with the defaults, a two-hour horizon contains a 100-minute session and 20 free minutes; a three-hour horizon contains 175 planned minutes and 5 free minutes.

Planning does not record elapsed time. Existing timer controls continue to govern each interval, and the next interval does not start automatically. Work and breaks remain separate in recorded totals and optional Friends sharing.

## Advanced tools and existing plans

The calendar remains underneath the quick choices. Full-day planning, individual interval editing, the starting routine and other detailed tools are available under **More planning tools**. The full-day preview now shows kept blocks visibly, with start/end times and durations, plus inclusive existing/new work totals. Its **Rebuild unstarted blocks** action creates another preview; the calendar changes only after **Use this plan**.

Inclusive budget accounting counts explicit standalone work breaks that directly follow work, matching grouped rhythm breaks. Personal activities, unrelated relaxation, leading breaks and gaps are not silently counted as work. The existing full-day engine still uses a 15-minute candidate grid; quick planning uses exact minutes.

The app keeps profiles, plans and quick preferences in the existing local workspace. Progressive rhythm settings survive normalization, export and reload. This update makes no additional network service or account necessary. Friends continues to receive aggregate time only, including actual time retained from interrupted blocks. Replanning history, titles and notes stay local.

## Validation

Run `npm test` for the pure time/planner tests and actual-app DOM workflows. The quick-plan suites cover complete progressive cycles, long-break frequencies, normalization, exact-minute placement, repeat, preserved calendar/history/timers, explicit start, stale previews, local-tab conflicts, and activity/interval limits. See `QUICK-PLANS-CHECKS.md` for the validation performed on this release.
