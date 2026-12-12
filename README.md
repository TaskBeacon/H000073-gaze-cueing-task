# Gaze Cueing Task

Browser-native companion to canonical
`T000073-gaze-cueing-task`, implemented for the shared `psyflow-web` runner.

The port preserves the six validity-by-SOA conditions, six practice trials,
48 scored trials, nonpredictive gaze balance, H/SPACE letter mapping, all
phase timings, feedback, trigger meanings, and cueing-effect summaries.

The web runtime uses browser events for stage triggers. The checked-in SVG source and PNG runtime assets are identical
to the canonical task. The notify workflow expects
`TASKBEACON_ORG_DISPATCH_TOKEN` to have access to `TaskBeacon/psyflow-web`
with Contents read/write permission.


## Analysis notes

The six practice and 48 scored rows share the same seed-based ordering on both platforms. Rows include the phase event fields, subject ID, run mode, and `soa_observed_ms`. This last field measures the interval from the gaze flip to the target flip on desktop or between browser stage onsets. It is a software estimate. A missing correct-response cell gives an unavailable contrast (N/A). Check physical display timing before data collection.
