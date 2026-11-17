# Stage 3 — Reminders, notifications, and the tray: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tasks with a due date can have reminders, which also repeat with recurring tasks. Optionally, a daily summary of overdue tasks arrives. Each reminder fires once, at the right local time across time zones and daylight saving; changing the due date recalculates it. Reminders show as Windows notifications and in an in-app notification centre (read/unread, priorities, preferences). Katha keeps running in the system tray when its window is closed, so reminders arrive on time, and can start with Windows.

**Architecture:**
- **Schema v13:**
  - `reminders`: per-task rules with a computed `fire_at` instant;
  - `notifications`: the centre's entries;
  - `task_series.reminders_json`, so occurrences get the same reminders.
- **Services:**
  - A `ReminderService`, in the profile, computes and recomputes `fire_at` in the same transaction as any due-date change.
  - A main-process `ReminderScheduler` checks every 30 seconds, turns due reminders into notifications, and shows Windows toasts through an injected notifier.
- **Tray:** a `TrayController` changes window close into hide, owns the tray icon and menu, and the Start with Windows login item.
- **Renderer:** a bell with an unread count, the notification centre panel, a Reminders field in task details, and a Notifications card in Settings.

**Tech stack:** Electron `Notification`, `Tray`, `Menu`, `app.setLoginItemSettings`, and `Intl` time zones. No new dependencies.

**Spec:** [docs/superpowers/specs/2026-11-17-katha-1.0-design.md](../specs/2026-11-17-katha-1.0-design.md) — stage 3 in §6, reminders in §7, and §8 (the tray, decided by the product owner). Requirements L3.5 and L3.6.

## Global constraints

- **Times:**
  - A reminder's moment is a local date and time in the user's IANA time zone (`Intl.DateTimeFormat().resolvedOptions().timeZone`). It is stored as a UTC instant (`fire_at`) together with the zone and the local date and time it came from.
  - When the zone changes (detected on each check), every unfired reminder is recomputed.
  - A local time that does not exist on a daylight-saving spring-forward day moves forward to the first valid minute. An ambiguous time on a fall-back day uses its first occurrence.
- **Firing:**
  - Once: a reminder is fired only if `fired_at IS NULL`, set in the same transaction that creates its notification. There is a unique `(task_id, local_date, local_time, kind)` on reminders.
  - "Never claims delivery that cannot be confirmed": `notifications.shown_at` is set only from the Electron `Notification` `show` event.
  - Missed reminders (more than 10 minutes late, because Katha was closed or the computer was asleep) become centre entries marked "Missed", with no toast. If there are any, at most one summary toast is shown ("3 reminders were missed").
- **Feature switches** (ADR-0027):
  - **Reminders off:** due reminders are marked fired with the outcome `suppressed`, with no notification, so switching it back on causes no burst. The bell, the centre, the Reminders field, and the Notifications card are hidden.
  - **Window close behaviour:** independent of the switch; it always hides to the tray.
- **Tests:** in unpackaged builds only, `PROJECTFORGE_QUIT_ON_CLOSE=1` makes closing the window quit (like `PROJECTFORGE_TEST_DIALOG_DIR`), so existing end-to-end tests that close and relaunch still work. The tray workflow runs without it.
- **Schema:** v13 is forward only. Add a `profile-v12.db` fixture and an upgrade test, and include the new tables in backups, the export, and the trash (reminders go with their task).
- `npm run check` passes after every task. Commit after each. Do not merge or push.

## Review focus

1. **A due date moved after the reminder already fired.** Expected: the new reminder moment fires again only if it is in the future; the old notification stays. *Test: Task 2.*
2. **A daylight-saving change** (Europe/London 2026-03-29 01:30, which does not exist; 2026-10-25 01:30, which is ambiguous). Expected: the reminder fires once at 02:00 or at the first 01:30 respectively. *Test: Task 1.*
3. **Katha closed for two days with five reminders due.** Expected: five "Missed" entries and one summary toast, not five toasts. *Test: Task 3.*
4. **Two checks running at the same moment** (the timer and profile open). Expected: one notification per reminder. *Test: Task 3.*
5. **Closing the window while a note has unsaved changes.** Expected: the existing save guard still runs before the window hides. *Test: Task 6 (end to end).*

---

### Task 1: Local times to instants

**Files:**
- Create: `src/shared/local-time.ts`
- Test: `tests/unit/local-time.test.ts`

**Interfaces — produces:**
- `zonedToInstant(date: 'YYYY-MM-DD', time: 'HH:MM', zone: string): string` returns an ISO UTC instant.
  - It uses `Intl.DateTimeFormat` with `timeZone`, iterating the offset (two passes).
  - A nonexistent time moves forward to the first valid minute; an ambiguous time takes the earlier instant.
- `instantToZoned(iso, zone): { date, time }`
- `currentZone(): string`
- `reminderMoment(due: string, daysBefore: number, time: string, zone: string): string` gives the instant of `due − daysBefore` at `time`.

- [ ] **Step 1: Failing tests:**
  - Europe/London 2026-06-01 09:00 → `2026-06-01T08:00:00.000Z`.
  - America/New_York 2026-01-15 09:00 → `14:00Z`.
  - Europe/London 2026-03-29 01:30 → `01:00Z` (02:00 local).
  - Europe/London 2026-10-25 01:30 → `00:30Z` (the first 01:30).
  - Asia/Kolkata (+05:30) 09:00 → `03:30Z`.
  - A round trip through `instantToZoned`.
- [ ] **Step 2: Run** `npx vitest run tests/unit/local-time.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: local times to instants across time zones and daylight saving (L3.5)`

---

### Task 2: Schema v13 and `ReminderService`

**Files:**
- Modify: `src/main/db/migrations/profile.ts`, `src/main/backup/manifest.ts`, `src/main/services/index.ts`, `src/main/services/tasks.ts` (`update` and `move`: recompute in the same transaction), `src/main/services/recurrence.ts` (copy `reminders_json` to new occurrences; `setRepeat` stores the task's reminders on the series), `src/main/services/trash.ts` (reminders follow their task through trash, restore, and permanent delete by FK cascade), `tests/unit/fixtures.test.ts` (`fillV12`, `profile-v12.db`)
- Create: `src/main/services/reminders.ts`, `tests/fixtures/profile-v12.db`
- Test: `tests/unit/services/reminders.test.ts`, `tests/unit/fixtures.test.ts`

**Schema v13 (`name: 'reminders'`):**
```sql
CREATE TABLE reminders (
  id TEXT PRIMARY KEY NOT NULL,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  days_before INTEGER NOT NULL CHECK (days_before BETWEEN 0 AND 60),
  local_time TEXT NOT NULL CHECK (local_time GLOB '[0-2][0-9]:[0-5][0-9]'),
  zone TEXT NOT NULL,
  fire_at TEXT,              -- null while the task has no due date or is closed
  fired_at TEXT,
  outcome TEXT CHECK (outcome IN ('shown', 'missed', 'suppressed')),
  created_at TEXT NOT NULL,
  UNIQUE (task_id, days_before, local_time)
) STRICT;
CREATE INDEX reminders_due ON reminders (fire_at) WHERE fired_at IS NULL;
CREATE TABLE notifications (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('reminder', 'overdue', 'missed')),
  priority TEXT NOT NULL CHECK (priority IN ('normal', 'high')),
  task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  shown_at TEXT,
  read_at TEXT
) STRICT;
CREATE INDEX notifications_unread ON notifications (read_at, created_at);
ALTER TABLE task_series ADD COLUMN reminders_json TEXT NOT NULL DEFAULT '[]';
```

**Interfaces — produces:**
- `type ReminderRule = { daysBefore: number; time: string }`, with `reminderRuleSchema`.
- `ReminderService`:
  - `list(taskId): Reminder[]`, where `Reminder = { id; daysBefore; time; fireAt: string | null; firedAt: string | null; outcome }`.
  - `add(taskId, rule): Reminder[]`. It needs a due date ("Add a due date first."), allows at most 5 per task, and refuses duplicates.
  - `remove(id): Reminder[]`
  - `recompute(taskId, zone = currentZone())` sets `fire_at` for each unfired reminder: null when the task has no due date or is closed, else `reminderMoment`. A reminder that already fired but whose new moment is in the future and differs from the old one gets `fired_at` and `outcome` reset, so it fires again (review focus 1).
  - `recomputeAll(zone)` runs when the zone changes.
- `TaskService.update` and `setCompleted` call `recompute` inside their transaction when the due date or the status category changes. `move` keeps reminders.
- **Recurrence:** occurrences get the series' reminders. `setRepeat` copies the task's current reminder rules into `reminders_json`.

- [ ] **Step 1: Failing tests:**
  - add → `fireAt` for "1 day before at 09:00" in Europe/London.
  - No due date → refused.
  - Due date moved → `fireAt` moves.
  - Completed → `fireAt` null; reopened → back.
  - A fired reminder whose due date moves into the future fires again.
  - Duplicates refused.
  - An occurrence of a series inherits the reminders.
  - The v12 fixture upgrades; backups count both tables.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement**, then regenerate fixtures (`profile-v12.db` is the only new file).
- [ ] **Step 4: Run** `npx vitest run tests/unit`. Expected: PASS.
- [ ] **Step 5: Commit:** `feat: schema v13 and reminders recalculated with due dates (L3.5)`

---

### Task 3: Firing reminders and the overdue summary

**Files:**
- Create: `src/main/services/notifications.ts` (centre), `src/main/reminder-scheduler.ts`
- Modify: `src/main/services/settings.ts` (notification preferences), `src/shared/domain.ts` (`ProfileSettings.notifications`), `src/shared/features.ts` (`reminders`), `src/main/services/features.ts` (usage: active reminders), `src/main/index.ts` (start the scheduler)
- Test: `tests/unit/services/notifications.test.ts`

**Interfaces — produces:**
- **The setting:** `ProfileSettings.notifications = { windows: boolean; overdueSummary: boolean; overdueTime: 'HH:MM'; defaultTime: 'HH:MM' }`, with the fallback `{ windows: true, overdueSummary: false, overdueTime: '09:00', defaultTime: '09:00' }`.
- **The feature:** `{ id: 'reminders', group: 'Planning', label: 'Reminders and notifications', description: 'Reminders before due dates, in Windows and in Katha' }`.
- **`NotificationService`:**
  - `list({ unreadOnly?, limit })`
  - `unreadCount()`
  - `markRead(ids | 'all')`
  - `markShown(id)`
  - `clearRead()`
- **`fireDue(now: Date, zone): { show: Notice[]; missedSummary: number }`** (in `notifications.ts`), in one transaction:
  - Recompute everything if the stored zone differs.
  - For each reminder with `fire_at <= now` and `fired_at IS NULL`:
    - if Reminders is off → `suppressed`;
    - else if `now − fire_at > 10 min` → a `missed` entry (high priority if the task is due today or overdue), `outcome = 'missed'`;
    - else → a `reminder` entry, `outcome = 'shown'`, and a returned `Notice`.
  - **Overdue summary:** if it is on and the local time is past `overdueTime` and no summary was made today (settings key `overdueSummaryDate`), one `overdue` entry: "3 tasks are overdue", high priority.
  - **Wording:** reminder title = the task title; body = "Due today", "Due tomorrow", or "Due Mon 23 Nov", plus the project name.
- **`ReminderScheduler`** (main), with a `notifier` injected (`(n: Notice) => { onShown: () => void }`, wrapping `new Notification({ title, body })`, `show`, and `click` → focus the window and send `app:openTask`):
  - `start()` runs every 30 seconds and on resume (`powerMonitor` `resume` and `unlock-screen`).
  - It shows each `Notice` only when `settings.notifications.windows` is true, and one summary toast if `missedSummary > 0`.
  - It calls `markShown` from the toast's `show` event.
- **Opening a task:** a new main→renderer event `app:openTask` (preload `onOpenTask(cb)`), allowed through the existing bridge pattern, opens task details.

- [ ] **Step 1: Failing tests** (`fireDue` with a fixed clock and zone):
  - Due → one entry and one Notice; a second call → none.
  - Two calls on the same instant inside one test (sequential) → still one (review focus 4).
  - 5 reminders two days late → 5 missed entries, 0 Notices, `missedSummary` 5 (review focus 3).
  - Reminders off → suppressed, nothing; switched on → no burst.
  - Overdue summary once a day.
  - A zone change recomputes.
  - `markRead('all')` and `unreadCount`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit:** `feat: reminders fire once, missed ones listed, overdue summary (L3.5)`

---

### Task 4: Channels, the bell, and the notification centre (L3.6)

**Files:**
- Modify: IPC channels, contract, and schemas:
  - `reminders:list|add|remove` (`{ taskId }`, `{ taskId, daysBefore, time }`, `{ id }`);
  - `notifications:list|unreadCount|markRead|clearRead`.
- Modify the preload `onOpenTask` and `Shell.tsx` (subscribe; open the task).
- Create: `src/renderer/features/notifications/NotificationBell.tsx` (in the sidebar footer, above Settings) and `NotificationCentre.tsx`
- Test: `tests/renderer/notifications.test.tsx`

**The bell and the centre:**
- **The bell:** a button with the accessible name "Notifications, 3 unread", and a count badge when the count is above 0. It polls `unreadCount` every 30 seconds and on invalidate.
- **The centre:** a dialog named "Notifications".
  - **List:** newest first, with high priority first among unread. Each row shows an icon by kind, the title, the body, a relative time, a "Missed" label, and an unread dot (with the visible text "Unread"). It opens the task (and marks the entry read).
  - **Buttons:** "Mark all as read", "Clear read", and "Notification settings…", which opens the Settings card.
  - **Empty state:** "No notifications."
- **Gating:** all of it is hidden while Reminders is off.

- [ ] **Step 1: Failing tests:**
  - The bell's name and count.
  - The centre lists entries in order; opening one calls `markRead` and opens the task.
  - Mark all as read.
  - Hidden while off.
- [ ] **Step 2–4:** Run (Expected: FAIL), implement, run (Expected: PASS).
- [ ] **Step 5: Commit:** `feat: notification centre and bell (L3.6)`

---

### Task 5: The Reminders field and the Notifications card

**Files:**
- Create: `src/renderer/features/notifications/RemindersField.tsx`, `src/renderer/features/settings/NotificationsPanel.tsx`
- Modify: `TaskDetails.tsx` (below Repeat), `SettingsPage.tsx` (after Today screen)
- Test: `tests/renderer/notifications.test.tsx`

**The Reminders field:**
- A list of the task's reminders ("1 day before at 09:00", "On the day at 08:30"), each with a Remove button ("Remove reminder 1 day before at 09:00").
- **Adding:** "Add reminder" opens an inline row with a When select (On the day, 1 day before, 2 days before, 1 week before), a Time input (default `defaultTime`), and an Add button.
- **No due date:** the field shows "Add a due date to set reminders."
- **Past moments:** a reminder whose moment has passed shows "Sent" or "Missed".

**Settings → Notifications:**
- Switches for "Show Windows notifications" and "Daily summary of overdue tasks" (with a time).
- A "Default reminder time" input.
- "Keep Katha running in the tray" is explained (always on), and "Start with Windows" is a switch backed by `app:loginItem` get and set channels in the main process (app-level, not per profile).

- [ ] **Step 1: Failing tests:**
  - Add "1 day before at 08:30" calls `reminders:add`.
  - Remove.
  - The no-due-date message.
  - Settings saves `notifications` and calls `app:setLoginItem`.
- [ ] **Step 2–4:** Run (Expected: FAIL), implement, run (Expected: PASS).
- [ ] **Step 5: Commit:** `feat: reminders in task details and notification settings`

---

### Task 6: The tray and Start with Windows

**Files:**
- Create: `src/main/tray.ts` (`TrayController`), `resources/tray.png` (32×32, made from `build/icon.png` by a one-off step in `scripts/make-app-icon.cjs`) — imported with Vite `?inline` so no extra installer file is needed
- Modify: `src/main/index.ts` (create it after the window; `window-all-closed` no longer quits; `before-quit` sets `quitting`), `src/main/window.ts` (close → hide unless quitting, after the unsaved-changes guard), IPC `app:getLoginItem` and `app:setLoginItem` (`{ openAtLogin: boolean }`, with `openAsHidden` / `--hidden` argument handling), `src/main/index.ts` (start hidden when launched with `--hidden`)
- Test: `tests/unit/tray.test.ts` (controller logic with fakes), `tests/e2e/reminders.spec.ts`

**`TrayController`:**
- **Icon:** tooltip "Katha".
- **Menu:** "Open Katha" and "Quit Katha". A double-click opens the window.
- **First close:** a one-off toast, or a centre entry when toasts are off: "Katha is still running in the tray. Quit from the tray menu to close it." It is remembered in `app_settings` (`trayNoticeShown`).
- **Quitting:** "Quit" in the tray menu, `app.quit()` on Windows shutdown or session end, and the palette action "Quit Katha" (renderer → `app:quit`).
- **Single instance:** a second launch shows the window (already handled; also restore from hidden).

- [ ] **Step 1: Failing tests:**
  - **Unit:** close while not quitting → hide and no quit; close while quitting → close; first-close notice once.
  - **End to end, workflow 33** (without `PROJECTFORGE_QUIT_ON_CLOSE`):
    - a task due today gets a reminder in 1 minute (the test sets the fake clock through `PROJECTFORGE_TEST_NOW_OFFSET` in unpackaged builds);
    - close the window → the app process is still running;
    - wait for the check → the centre has the entry, and `shown_at` is set when toasts are supported;
    - "Open Katha" from the second-instance path → the window shows;
    - quit through `app:quit`.
- [ ] **Step 2–4:** Run (Expected: FAIL), implement, run (Expected: PASS).
- [ ] **Step 5: Commit:** `feat: Katha keeps running in the tray, with Start with Windows (§8)`

---

### Task 7: Accessibility, all end-to-end runs, and docs

- [ ] **Accessibility scans** in light and dark: the notification centre with unread, missed, and high entries; task details with reminders; Settings → Notifications.
- [ ] **End to end:** set `PROJECTFORGE_QUIT_ON_CLOSE=1` in every existing spec's launch env, then `npm run test:e2e` twice. Expected: all pass.
- [ ] **Docs:**
  - ADR-0029: the times model, firing once, missed entries, the feature-off rule, the tray, the login item, and the test-only environment variables.
  - CHANGELOG, STATUS, REQUIREMENTS (L3.5, L3.6), TESTING (workflow 33), DATA_MODEL (v13), and SECURITY: the new main→renderer event and the login item; the renderer still has no Notification permission.
- [ ] **Checks:** a screenshot review; `npm run check`; `npm audit --omit=dev`.
- [ ] **Commit:** `feat: reminders, notifications, and the tray (1.0 stage 3, ADR-0029)`
