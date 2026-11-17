# ADR-0028: Recurring tasks (1.0.0 stage 2, schema v12)

- Status: Approved (part of the 1.0.0 design approved on 2026-11-17; stage 2 on `feature/complete-1.0`, not merged)
- Date: 2026-11-17
- Requirements: L3.1, L3.2, L3.3, the rest of L3.4, and L6.11

## Context

Tasks need to repeat: daily, weekly, monthly, yearly, or at an interval of each, either on a fixed schedule or a set time after the last one was completed. Each occurrence must be a real task with its own status, due date, and history. It must be possible to skip or move a single occurrence. Missed occurrences must stay overdue. The time Recurring tasks is switched off must not come back as a pile of overdue tasks (ADR-0027). The app is often closed for days, so generation has to survive restarts and offline periods without making a date twice.

## Decisions

### Model

- **`task_series`:** one row per repeating task. It holds the rule (`rule_json`, checked by `recurrenceRuleSchema`), the copy each occurrence starts from (title, description, priority, tags, and milestone), and `stopped_at`. It goes to the trash with its project and comes back with it.
- **`series_dates`:** the ledger, one row per date already handled, with the outcome `generated` or `skipped`. Its primary key (series, date) is what makes generation idempotent. Because the ledger is separate from the tasks, an occurrence deleted for good is never made again.
- **New task columns:**
  - `series_id` and `occurrence_date`, which is the date the occurrence stands for. Its due date can be moved away from it, which is how one occurrence is rescheduled.
  - `skipped_at`.
  - A partial unique index on (series, occurrence date) is the second guard against duplicates. A trigger refuses a series on a subtask.

### Rules (`src/shared/recurrence.ts`)

- **Dates:** local ISO dates with no time of day, so daylight saving cannot move an occurrence. The arithmetic is done in UTC on `YYYY-MM-DD` strings.
- **Counting:** intervals count from the rule's start date. Weeks start on Monday.
- **Monthly and yearly:** they keep the start's day of the month. A short month uses its last day (31 Jan → 28 Feb → 31 Mar), and 29 February falls on the 28th in other years. The next date is always computed from the start, so a series does not drift.
- **Completion mode:** the next date is one interval after the day the occurrence was closed. Weekdays do not apply in this mode.
- **Descriptions** (`describeRule`): sentence case, for example "Every 2 weeks on Mon and Thu until 1 Mar 2027".

### Generation (`RecurrenceService.generate`)

- **When it runs:** on profile open (maintenance), every hour while Katha runs, and straight after a rule is set (the `recurrence:set` channel).
- **Schedule mode:** every missing date up to today, plus the next date after today, so tomorrow's occurrence is already visible.
- **The cap:** at most 60 occurrences per series per run. A series left for months fills in over the following runs instead of freezing the app.
- **Completion mode:** the next occurrence is made inside the task update that closes the current one (done, cancelled, or skipped), and only when the series has no open occurrence. Reopening and completing again makes nothing more, because the ledger already has the date.
- **Archived projects** make no occurrences.
- **Repeats from (`active_from`):** each series has a "repeats from" date. A new series starts at its rule's start, which may be in the past, so missed dates are made. Changing a rule, resuming a stopped series, and bringing a project back from the archive or the trash all set it to today, so none of those fill in the past as a pile of overdue tasks.
- **Completion mode with no open occurrence:** each run gives such a series its next occurrence, one interval after the last one closed and not before today. This covers an occurrence completed while the feature was off, or an open one deleted.
- **Recurring tasks switched off:** nothing is made. The day it was switched off is stored in settings (`recurrenceOffSince`). Switching it back on records every schedule date from then until yesterday as skipped (with no task), then generates as usual.

### Occurrences

- **Copied fields:** an occurrence copies the series' title, description, priority, live tags, and a live milestone, and gets the default status with the due date on its date. Changing the rule applies to occurrences made from then on; existing ones keep their values.
- **Edits carry forward:** editing the title, description, priority, or tags of a series' latest occurrence updates the series copy, so later occurrences follow.
- **Moving an occurrence** to another project moves its series too, and clears its milestone.
- **Reopening a skipped occurrence** clears its "Skipped" mark.
- **Skip** sets the project's first Cancelled status and `skipped_at`, and records the activity "Skipped this occurrence". A project whose workflow has no Cancelled status cannot skip; the message says how to add one.
- **"Stop repeating"** sets `stopped_at`. Existing occurrences are kept, and setting a rule again resumes the series.
- **Making a task repeat:** the task becomes the first occurrence, and its due date is the rule's start (today if it had none). It stays the first occurrence even if its date is not one of the chosen weekdays.

### Progress rules (L6.11)

- **Project settings:** `progress_cancelled` and `progress_skipped` ('exclude' | 'done'), set under "Progress" in the Edit project dialog.
- **Defaults:** both keep today's behaviour: cancelled and skipped work is left out. "Count as done" counts it in the total and as done.
- **Scope:** milestones use their project's rules.
- **While Recurring tasks is off:** the skipped rule is not shown.

### Interface

- **Task details:** a Repeat field (top-level tasks only) opens the Repeat dialog:
  - frequency, interval, and the weekday toggle buttons;
  - On a schedule or After I complete it;
  - Ends never or on a date;
  - the next five dates and the rule in words;
  - Stop repeating.
- **Open occurrences** offer "Skip this occurrence".
- **Rows and board cards** show a repeat mark (named "Repeats") and "Skipped" for skipped occurrences. The rule's words are shown in task details only, which saves a query per row. The table has no Repeat column.
- **Calendar:** the month and week views show upcoming dates that have no occurrence yet as dashed entries ("Water plants, repeats"), which open the latest occurrence. The day view lists real tasks only.
- **Feature switch:** everything above is hidden while Recurring tasks is off (ADR-0027). Settings counts live series as "kept while off".

## Consequences

- **Schema:** v12 adds two tables, three task columns, and two project columns. `profile-v11.db` is committed with an upgrade test. Both new tables are in backups and the JSON export.
- **Channels:** six new ones — `recurrence:set`, `recurrence:skip`, `recurrence:get`, `recurrence:preview`, and `recurrence:projected` — plus the switch's usage count.
- **Not yet:**
  - Templates do not carry repeat rules.
  - Generation that runs in the background (the hourly timer) shows in the window on its next refresh, not at once.
  - Reminders for occurrences come with stage 3.
