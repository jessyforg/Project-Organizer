# Stage 2 — Recurring tasks: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tasks can repeat on a schedule or after completion. Each occurrence is a real task, generated once per scheduled date, even across restarts and offline periods. A single occurrence can be skipped or rescheduled. Projects choose how cancelled and skipped work counts in progress. The calendar shows upcoming occurrences. All of it sits behind a new "Recurring tasks" feature switch.

**Architecture:**
- **Rules:** a pure rule module (`src/shared/recurrence.ts`) computes dates.
- **Storage:** schema v12 adds a `task_series` table, a `series_dates` ledger (one row per date already handled, whether generated or skipped), and three task columns.
- **Generation:** a `RecurrenceService` generates idempotently. The ledger's primary key makes a second run a no-op. It runs when a profile opens, every hour, and after any change that can need a new occurrence.
- **Renderer:** a Repeat editor in task details, badges on rows, occurrence actions, and projected calendar entries.

**Tech stack:** unchanged. No new dependencies.

**Spec:** [docs/superpowers/specs/2026-11-17-katha-1.0-design.md](../specs/2026-11-17-katha-1.0-design.md) — stage 2 in §6, recurrence in §7, and rule 3 in §5. Requirements L3.1, L3.2, L3.3, the rest of L3.4, and L6.11 ([REQUIREMENTS.md](../../REQUIREMENTS.md)).

## Global constraints

- **Dates:** local ISO dates (`YYYY-MM-DD`) only, compared as strings, with arithmetic through `src/main/domain/dates.ts` (`addDays`). Recurrence has no times of day, so daylight saving cannot shift an occurrence.
- **Migration:** a forward-only v12 after the verified snapshot.
  - Add a committed `profile-v11.db` fixture with an upgrade test.
  - Include the new tables in the trash, backups (manifest `TABLES`), and the JSON export.
- **Off means hidden, never deleted** (spec §5).
  - While Recurring tasks is off, no new occurrences are made.
  - When it is switched back on, the dates missed while it was off are recorded as skipped in the ledger, with no task. They are not created as overdue tasks (spec §5 rule 3).
- **Missed dates while it is on:** dates missed while Katha was closed, with the feature on, become real overdue occurrences (L3.2), up to the cap below.
- **Catch-up cap:** at most 60 occurrences per series per run. The rest are generated on the next run (hourly), so a daily series left for a year cannot freeze the app.
- Every new channel uses zod, and so does every change written to the database. Activity is recorded in the same transaction as each write.
- `npm run check` passes at the end of every task. Commit after each task. Do not merge or push.

## Review focus

1. **Monthly on the 29th–31st, and yearly on 29 February.** Expected: short months use their last day (Jan 31 → Feb 28/29 → Mar 31). The rule keeps its own day and does not drift to the 28th. *Test: Task 1.*
2. **A second generator run, or two runs at once** (profile open and the hourly timer). Expected: no duplicate occurrence. The ledger's primary key and the single transaction guarantee it. *Test: Task 3.*
3. **Permanently deleting an occurrence from the trash.** Expected: it is not regenerated, because the ledger keeps its date. *Test: Task 3.*
4. **A completion-based series whose occurrence is reopened, then completed again.** Expected: still exactly one next occurrence. *Test: Task 3.*
5. **Switching Recurring tasks off for days, then on.** Expected: those days are skipped, not flooded as overdue; the next date after today is generated. *Test: Task 4.*

---

### Task 1: Recurrence rules

**Files:**
- Create: `src/shared/recurrence.ts`
- Test: `tests/unit/recurrence.test.ts`

**Interfaces — produces:**
- **Rule type:**
  ```ts
  type RecurrenceRule = {
    frequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
    interval: number;            // 1–99
    weekdays?: number[];         // weekly only; 0 = Sunday … 6 = Saturday; empty → the start date's weekday
    mode: 'schedule' | 'completion';
    start: string;               // ISO date; the first occurrence and the anchor
    end?: string | null;         // last date allowed, inclusive
  }
  ```
  `recurrenceRuleSchema` is the zod schema for it. It rejects interval < 1 or > 99, weekdays outside 0–6, and an end before the start.
- `occurrencesBetween(rule, from: string, to: string, limit = 60): string[]` lists the schedule dates in `[from, to]`, in ascending order. It counts intervals from `rule.start`, not from `from`.
- `nextOccurrence(rule, after: string): string | null` gives the first schedule date after `after`, or null after the end.
- `nextAfterCompletion(rule, completedOn: string): string | null` gives `completedOn` plus one interval (weekly: the next listed weekday at least `interval` weeks later counted from the week of `completedOn`), or null after the end.
- `describeRule(rule): string`, in sentence case, for example:
  - "Every day", "Every 3 days"
  - "Every week on Mon and Thu", "Every 2 weeks on Fri"
  - "Every month on day 31 (or the last day)"
  - "Every year on 29 Feb (28 Feb in other years)"
  - suffixes: " after completion", " until 1 Mar 2027"

**Monthly and yearly anchoring:** the day of the month comes from `start`. Each occurrence clamps to the month's last day, but the next one is computed from the anchor, not from the clamped date.

- [ ] **Step 1: Failing tests**
  - Daily every 3 days from 2026-01-30 → 01-30, 02-02, 02-05.
  - Weekly every 2 weeks on Mon and Thu from Mon 2026-11-16 → 11-16, 11-19, 11-30, 12-03.
  - Monthly on the 31st from 2026-01-31 → 01-31, 02-28, 03-31, 04-30.
  - Yearly from 2028-02-29 → 2029-02-28, 2032-02-29.
  - The end date is inclusive; `limit` is respected.
  - `nextAfterCompletion` daily(2) on 11-20 → 11-22.
  - `describeRule` for each example above.
  - The schema refuses `interval: 0` and an end before the start.
- [ ] **Step 2: Run** `npx vitest run tests/unit/recurrence.test.ts`. Expected: FAIL (the module is missing).
- [ ] **Step 3: Implement.** No dependency: date arithmetic works on `YYYY-MM-DD` through UTC `Date.UTC` maths inside the module.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: recurrence rules (1.0 stage 2, L3.1)`

---

### Task 2: Schema v12, fixture, backups, and export

**Files:**
- Modify: `src/main/db/migrations/profile.ts`, `src/main/backup/manifest.ts` (`TABLES`), `src/main/backup/json-export.ts`, `src/main/services/rows.ts` (`TASK_SELECT`, `toTask`), `src/shared/domain.ts` (`Task`), `tests/unit/fixtures.test.ts` (`fillV11`, build `profile-v11.db`, upgrade list)
- Create: `tests/fixtures/profile-v11.db` (`REGENERATE_FIXTURES=1 npx vitest run tests/unit/fixtures.test.ts`)
- Test: `tests/unit/fixtures.test.ts`, `tests/unit/services/recurrence.test.ts` (schema guards)

**Schema v12 (`name: 'recurring_tasks'`):**
```sql
CREATE TABLE task_series (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  rule_json TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) > 0),
  description TEXT,
  priority TEXT,
  tag_ids_json TEXT NOT NULL DEFAULT '[]',
  milestone_id TEXT REFERENCES milestones(id) ON DELETE SET NULL,
  stopped_at TEXT,
  deleted_at TEXT, deletion_batch_id TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  CHECK ((deleted_at IS NULL) = (deletion_batch_id IS NULL))
) STRICT;
CREATE TABLE series_dates (
  series_id TEXT NOT NULL REFERENCES task_series(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('generated', 'skipped')),
  PRIMARY KEY (series_id, date)
) STRICT;
ALTER TABLE tasks ADD COLUMN series_id TEXT REFERENCES task_series(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN occurrence_date TEXT;
ALTER TABLE tasks ADD COLUMN skipped_at TEXT;
CREATE UNIQUE INDEX tasks_series_occurrence ON tasks (series_id, occurrence_date)
  WHERE series_id IS NOT NULL;
ALTER TABLE projects ADD COLUMN progress_cancelled TEXT NOT NULL DEFAULT 'exclude'
  CHECK (progress_cancelled IN ('exclude', 'done'));
ALTER TABLE projects ADD COLUMN progress_skipped TEXT NOT NULL DEFAULT 'exclude'
  CHECK (progress_skipped IN ('exclude', 'done'));
```
A trigger refuses `series_id` on a subtask (`parent_task_id IS NOT NULL`), with the message "Only top-level tasks can repeat."

**`Task` gains:**
- `seriesId: string | null`
- `occurrenceDate: string | null`
- `skippedAt: string | null`

**`Project` gains:** `progressCancelled: 'exclude' | 'done'` and `progressSkipped: 'exclude' | 'done'`.

- [ ] **Step 1: Failing tests**
  - The v11 fixture upgrades with integrity intact, and its data is kept.
  - A backup's manifest counts `task_series` and `series_dates`.
  - The JSON export contains `taskSeries` and `seriesDates`.
  - The trigger refuses a series on a subtask.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement**, then regenerate the fixtures. Only `profile-v11.db` should be new: confirm `git status` shows the older fixtures unchanged.
- [ ] **Step 4: Run** `npx vitest run tests/unit`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat: schema v12 for recurring tasks and progress rules`

---

### Task 3: `RecurrenceService`

**Files:**
- Create: `src/main/services/recurrence.ts`
- Modify: `src/main/services/index.ts` (register it; call `generate()` in `runProfileMaintenance`), `src/main/services/tasks.ts` (`update`: after a status change of an occurrence, call `recurrence.afterOccurrenceClosed(taskId)` in the same transaction), `src/main/services/trash.ts` (series go to the trash with their project and are restored with it; permanent delete cascades)
- Test: `tests/unit/services/recurrence.test.ts`

**Interfaces — produces (methods on `RecurrenceService`):**
- `setRepeat(taskId, rule | null): Task`
  - On a top-level task, it makes the task the first occurrence of a new series. Its `occurrence_date` and `due_date` become `rule.start`, and the ledger records `rule.start` as generated. A later rule sets the series rule.
  - `null` stops the series: `stopped_at` is set, existing occurrences are kept, and the task keeps its dates.
  - Activity on the task: `repeat` set, changed, or stopped.
- `getSeries(seriesId): { id; rule; title; stoppedAt; nextDate: string | null }`
- `skipOccurrence(taskId): Task` sets the project's first `cancelled` status and `skipped_at`, and records activity (`skipped`).
  - If the project has no cancelled status, it fails with the CONFLICT "Add a Cancelled status to this project's workflow to skip occurrences."
  - For a completion-based series, it triggers the next occurrence.
- `generate(today = today(ctx)): number`, in one transaction. For each live, unstopped series whose project is live and not archived, it returns the number of tasks created:
  - **Schedule mode:** every date from `occurrencesBetween(rule, rule.start, today, 60)` not yet in the ledger, plus the first `nextOccurrence(rule, today)` if it is missing. Each one inserts the task (copying title, description, priority, tags, and milestone; due date = date; default status), a ledger row (`generated`), and activity (`created`).
  - **Completion mode:** nothing here. The next occurrence comes only from `afterOccurrenceClosed`.
  - **Recurring tasks switched off** (settings `features.recurrence === false`): it returns 0 and changes nothing.
- `afterOccurrenceClosed(taskId)`:
  - For a completion-based series, when the occurrence moves to done or cancelled (including skip) and no open occurrence of the series exists, it inserts the occurrence for `nextAfterCompletion(rule, today)` if that date is not in the ledger.
  - Reopening and then completing again produces no second one, because the ledger has the date.
- `onFeatureSwitched(on: boolean, today)`:
  - **Off:** stores `recurrenceOffSince = today` in settings.
  - **On:** records each schedule date from `recurrenceOffSince` to yesterday as `skipped` in the ledger, with no task. It then clears the marker and runs `generate`.

  `SettingsService.update` calls it when `features.recurrence` changes. The marker is a settings key with zod; it is not shown in the UI.

- [ ] **Step 1: Failing tests** (fixed clock):
  - setRepeat → one task, ledger has the start date; generate on the same day → +1 (the next date) and a second run → 0.
  - Daily, three days offline → three missed occurrences overdue plus tomorrow's; titles, tags, priority, and milestone copied.
  - The 60 cap: a daily series 100 days back → 60 the first run; the next run continues.
  - Permanent delete of an occurrence from the trash → not regenerated.
  - Completion mode: complete → exactly one next at completion + interval; reopen and complete again → still one.
  - skip → cancelled status + skippedAt; activity "skipped"; refused without a cancelled status.
  - stop (rule null) → no further occurrences; existing kept.
  - Archived project → no generation; trashed project → series trashed and restored with it.
  - Subtask → refused ("Only top-level tasks can repeat.").
- [ ] **Step 2: Run** `npx vitest run tests/unit/services/recurrence.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run tests/unit`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat: recurring task series with idempotent generation (L3.1–L3.3)`

---

### Task 4: Switch, hourly run, and channels

**Files:**
- Modify:
  - `src/shared/features.ts` — add `{ id: 'recurrence', group: 'Planning', label: 'Recurring tasks', description: 'Repeat tasks on a schedule or after completion' }`.
  - `src/main/services/settings.ts` — call `onFeatureSwitched` on a change, and add the `recurrenceOffSince` key, which is internal and not in `ProfileSettings`'s UI.
  - `src/main/services/features.ts` — usage: live series count.
  - `src/main/index.ts` — an hourly `setInterval` calling `generate()` on the active profile, logged as `recurrence.generated` with a count when it creates any.
  - IPC channels, contract, and schemas: `recurrence:set` `{ taskId, rule | null }` → `Task`; `recurrence:skip` `{ taskId }` → `Task`; `recurrence:get` `{ seriesId }` → series; `recurrence:preview` `{ rule, from, to }` → `string[]` (for the editor and the calendar, max 60).
  - `tests/renderer/harness.tsx` — nothing to change; missing keys mean on.
- Test: `tests/unit/services/recurrence.test.ts`, `tests/unit/services/preferences.test.ts`

- [ ] **Step 1: Failing tests:**
  - Off for 3 days then on: no tasks for those days, ledger `skipped`, and the next date generated.
  - Off: `generate()` returns 0.
  - Usage counts series.
  - The channels list matches the schemas (the existing contract test).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: Recurring tasks switch, hourly generation, and channels`

---

### Task 5: Progress rules per project (L6.11)

**Files:**
- Modify:
  - `src/main/domain/progress.ts` — `computeProgress(tasks, rules = { cancelled: 'exclude', skipped: 'exclude' })`. `ProgressTask` gains `skipped: boolean`. A skipped leaf follows `rules.skipped`; any other cancelled leaf follows `rules.cancelled`. `'done'` counts it in the total and as done.
  - `src/main/services/projects.ts` (`progressFor`) and `src/main/services/milestones.ts` (progress) — pass each project's rules.
  - `updateProjectSchema` + `ProjectService.update` — accept `progressCancelled` and `progressSkipped`.
  - `src/renderer/features/projects/ProjectDialog.tsx` — a "Progress" fieldset with two selects:
    - "Cancelled tasks": options "Not counted" and "Count as done";
    - "Skipped occurrences": same options, shown only while Recurring tasks is on.
- Test: `tests/unit/domain.test.ts` (progress), `tests/unit/services/projects.test.ts`, `tests/renderer/tasks.test.tsx` (or the dialog's existing test file)

- [ ] **Step 1: Failing tests:**
  - Default: unchanged (existing tests stay green).
  - `cancelled: 'done'` → 2 of 3 with one done and one cancelled.
  - `skipped: 'done'` affects only skipped leaves.
  - The dialog saves both.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: per-project progress rules for cancelled and skipped work (L6.11)`

---

### Task 6: Repeat editor, badges, and occurrence actions

**Files:**
- Create: `src/renderer/features/recurrence/RepeatField.tsx`, `src/renderer/features/recurrence/RepeatBadge.tsx`
- Modify:
  - `TaskDetails.tsx` — a Repeat field below Due date, for top-level tasks only; with an occurrence, the actions "Skip this occurrence" and "Stop repeating" in the task's ⋯ / trash row.
  - `TaskList.tsx` (`TaskRow`), `TaskBoard.tsx` cards, `TaskTable.tsx` (a Repeat column, default hidden).
  - `src/renderer/styles/tasks.css`.
- Test: `tests/renderer/recurrence.test.tsx`

**The Repeat field:**
- A button showing `describeRule(rule)` or "Does not repeat", which opens a dialog, "Repeat":
  - **Frequency:** a select — Daily, Weekly, Monthly, Yearly.
  - **Every:** a number input, with the unit following the frequency ("days", "weeks", …).
  - **Weekdays:** weekly only; seven toggle buttons (`aria-pressed`) named Monday … Sunday, with the visible text Mon … Sun, in locale order.
  - **Repeat:** radios "On a schedule" and "After I complete it".
  - **Ends:** radios "Never" and "On" + a date.
  - **Preview:** the next 5 dates from `recurrence:preview`, as a list.
  - **Buttons:** "Save" and "Cancel"; plus "Stop repeating" when the task has a series.
- The start is the task's due date, or today when there is none, which then becomes its due date (a hint says so).

**Badges:** `RepeatBadge` (a lucide `Repeat` icon + `describeRule` in a `title`, with an accessible name "Repeats: Every week on Mon") on rows, cards, and the table. A skipped occurrence shows the label "Skipped".

**Gating:** everything here is hidden while Recurring tasks is off (`useFeature('recurrence')`).

- [ ] **Step 1: Failing tests:**
  - Choosing Weekly + Mon/Thu + every 2 sends `recurrence:set` with that rule and `start` = the due date.
  - The preview lists 5 dates.
  - "Skip this occurrence" sends `recurrence:skip`.
  - The badge's name.
  - Hidden while off.
  - Not shown on subtasks.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run tests/renderer`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat: repeat editor, badges, and skip (L3.1–L3.2)`

---

### Task 7: Upcoming occurrences on the calendar (L3.4)

**Files:**
- Modify: `src/main/services/recurrence.ts` (`projected(from, to)` lists, for each live unstopped schedule-mode series, the dates in range after its last ledger date: `{ seriesId, taskTitle, projectId, projectName, projectColor, date }`, max 200), the channel `recurrence:projected`, and `CalendarPage.tsx` (entries with a dashed border and the Repeat icon, named "Website check, repeats"; selecting one opens the latest occurrence task)
- Test: `tests/unit/services/recurrence.test.ts`, `tests/renderer/calendar.test.tsx`

- [ ] **Step 1: Failing tests:**
  - A daily series projects only dates not yet generated.
  - The calendar shows projected entries, and none while the feature is off.
  - Project and closed filters apply.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: upcoming occurrences on the calendar (L3.4)`

---

### Task 8: End-to-end workflow, accessibility, and docs

**Files:**
- Create: `tests/e2e/recurrence.spec.ts`, `docs/DECISIONS/0028-recurring-tasks.md`
- Modify: `tests/e2e/accessibility.spec.ts`, `CHANGELOG.md`, `docs/STATUS.md`, `docs/REQUIREMENTS.md` (L3.1–L3.3, L3.4, and L6.11 rows), `docs/TESTING.md` (workflow 32), `docs/DATA_MODEL.md` (v12 tables, if it lists tables)

- [ ] **Step 1: Workflow 32:**
  - A task due today repeats every day → tomorrow's occurrence appears.
  - Complete today's → it stays done, and the next one is unchanged.
  - Skip tomorrow's → "Skipped".
  - Set a completion-based task, complete it → the next one appears at the right date.
  - The calendar shows projected entries.
  - Switch Recurring tasks off → no badges, no Repeat field, no projected entries.
  - Restart → still off; on → nothing flooded.
  - No console errors.
- [ ] **Step 2: Accessibility scans** (light and dark): the Repeat dialog (weekly with the preview), task details with a repeating task, and the calendar with projected entries.
- [ ] **Step 3: Run** `npm run test:e2e` twice. Expected: all pass both times.
- [ ] **Step 4: Docs:**
  - ADR-0028: the model, the ledger, the cap, the feature-off rule, skip = cancelled + `skipped_at`, edits apply to future occurrences only, and templates not yet carrying repeats.
  - CHANGELOG, STATUS, REQUIREMENTS, TESTING.
  - A screenshot review in light and dark.
- [ ] **Step 5: Final checks:** `npm run check`; `npm audit --omit=dev`.
- [ ] **Step 6: Commit:** `feat: recurring tasks (1.0 stage 2, ADR-0028)`
