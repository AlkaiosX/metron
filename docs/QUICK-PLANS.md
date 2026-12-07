# Plan the next few hours

Metron's main Plan page now starts with three choices: **Next 2 hours**, **Next 3 hours**, and **Start slow**. Choose one, review its exact start/end and work/break split, then **Add plan**. The Focus page also has large planning and add-block buttons.

The application finds the next continuous free slot using exact calendar minutes. It keeps every existing block, including completed history, and never shifts old floating schedules when inserting new intervals. The selected date is shown in the preview. On today, the default start is the later of the current displayed minute and the saved work/routine start; on future dates it uses the saved start. **Change name or start time** lets the user choose another time. Overlaps and cross-midnight plans are rejected.

**Same plan again** recalls the last successfully added rhythm, duration and Start slow settings. It opens a new preview positioned around the current calendar. **Add a block** is a separate short form for work, a break or personal time, with common durations and an optional name. Neither action starts or pauses an existing focus or tiny-start timer. **Add & start** is available only for a plan at the current displayed minute, on today, with no timer already running; that explicit action starts the new first interval using the actual current timestamp.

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

The app keeps profiles, plans and quick preferences in the existing local workspace. Progressive rhythm settings survive normalization, export and reload. This update makes no additional network service or account necessary. Existing Firebase Friends behavior is unchanged.

## Validation

Run `npm test` for the pure time/planner tests and actual-app DOM workflows. The quick-plan suites cover complete progressive cycles, long-break frequencies, normalization, exact-minute placement, repeat, preserved calendar/history/timers, explicit start, stale previews, local-tab conflicts, and activity/interval limits. See `QUICK-PLANS-CHECKS.md` for the validation performed on this release.
