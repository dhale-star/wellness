# How the data is stored

Everything is plain text. You don't need the app to read it.

## Export file
`Wellness YYYY-MM-DD HHMMSS.txt` (before Wellness: `Headache Log YYYY-MM-DD HHMMSS.txt`, same layout): line 1 is a JSON description, then one JSON entry per line, then `END`.
Line 1: `format` ("wellness", earlier "headache-log"), `v` (format version), `app`, `log` (id of this log), `exported`, `count` (entries), `sha256` (of the entry lines joined by a line feed, UTF-8). Each export holds the full history.

## Every entry
`id` (unique), `type`, `v`, `app` ("wellness 1.0.0"; only a number for Headache Log), `ms` (when saved, milliseconds since 1970; always rising on one phone, so it gives the order), `logged` (the same moment as local time), and for things that happen at a time, `at` (local time with its UTC offset). Entries are never changed. A day runs from 4 am to 4 am in the local time written in `at`.

| type | fields |
|---|---|
| `episode_start` | `at`, `stage` (tight, mild, moderate, severe), optional `side`, `woke` (true start unknown), `added` (entered later). Its `id` is the headache's id |
| `episode_stage` | `ep`, `at`, `stage` |
| `episode_still` | `ep`, `at`: confirmed as still going |
| `episode_end` | `ep`, `at`, `precision` (exact, estimate, unknown). With `unknown`, count it only up to the last thing logged about it (a step, still going, or a dose taken for the headache) |
| `episode_reopen` | `ep`, `at`, `stage`, optional `side`, `woke`: came back within 24 hours. Side and waking belong to each start or return |
| `symptoms` | `ep`, `list` (short, full), `worst` (1-10 or null), `core` (list; empty = none of the four), `groups` (full list only; key to chosen items; a group that isn't there had nothing marked, which can mean no or not answered), `note`; or `skipped: true` = not answered. The newest one that isn't skipped counts |
| `dose` | `pid`, `pills`, `at`, `reason` (headache, neck, other), `ep` (headache that was open when it was logged, or null). A dose belongs to the headache whose times it falls in; after an unknown end, only doses logged before that end count |
| `relief` | `dose`, `value` (none, some, most, all, asleep) two hours after. The newest one counts |
| `product` | `pid`, `name`, `ing` (mg per pill), `other`, `confirmed`, `hidden`, `from` (null = replaces the current version, so past doses change too; a time = a new version from then on) |
| `bedtime` | `day`, `late`, `grade` (none, mild, moderate, severe), `tight` (0-10), `side`, `place` (home, office, both, off), `work` (0-2, 3-5, 6-8, 9+, or null when off), `game` (0, 1-2, 3-4, 5+), `mood` (1-5, 5 = best; null = skipped; no `mood` at all = it wasn't asked yet), `note`, `after` (null or `{ep, signs}`: how the day after a moderate or severe one felt). One per day; the newest counts |
| `morning` | `day`, `late`, `sleep_q`, `rested`, `sore`, `stress`, `mot` (1-5; for `sore` and `stress` 5 is the worst), `wakeups` (times woken up in the night before `day`: 0 = slept through, 1-4, 5 = 5 or more), `act_min`, `sleep_h`, `z2_min` (numbers), `note`. Anything not answered is null, and so is `wakeups` in checks from before it was asked (no such field). 0 is an answer. One per day; the newest counts |
| `weekly` | `week` (its Monday), `day` (when it was measured), `late`, `bw_kg`, `arm_l_cm`, `chest_cm`, `waist_cm`, `thigh_l_cm`, `note`. One per week; the newest counts |
| `who5` | `month`, `day`, `a` (the five answers in the official order, 0-5, null = not answered), or `skipped: true`. Score = sum x 4, only when all five are there |
| `question` | `key` (entry type and field), `text`, `heading`, `help`, `scale`, `from` (first day it was asked this way), `retired: true` when it is no longer asked. A new entry is added whenever any of it changes; the newest per `key` counts |
| `marker` | `day`, `kind` (treatment, setup), `text` |
| `correction` | `target` (an entry's id) and `set` (fields to replace) and/or `deleted` (true or false). Applied in `ms` order. It never changes `id`, `type`, `ms`, `v`, `logged` or `app` |

## Copy for the training tracker
Not part of the log. localStorage `well_daily_v1` = `{v: 1, updated, days: {date: answers}, weeks: {monday: answers}}`, the last 120 days, worked out again from the entries at every start, after every save and before switching to Training. Only the fields of `morning` and `weekly`, without `wakeups`, which the tracker doesn't ask. A day that was never answered is left out, and so is one where only `wakeups` was answered. A day whose check was deleted stays in with every answer null, so the tracker lets go of it. The same goes for days and weeks that were erased with “Start fresh”: their dates (never an answer) are kept on the phone as `gone`, outside the log and the exports, until they are answered again.

## Note from the training tracker
localStorage `trk_home_v1`, written by the tracker (its MAINTAINING.md has the format) and only read here, for the Training button and the backup line. If it is missing or not as expected, only those details are left out.
