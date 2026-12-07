# ADR-0029: Reminders, notifications, and the tray

- Status: Approved (product owner, 2026-11-17: the 1.0 design, including §8 "keep running in the tray"; built 2026-12-05 on `feature/complete-1.0`)
- Date: 2026-12-05
- Plan: `docs/superpowers/plans/2026-11-17-stage-3-reminders.md`. Requirements L3.5 and L3.6.

## Decisions

### The times model

- **A reminder** is "some days before the due date, at a local time" (0 to 60 days; HH:MM). It keeps the time zone it was set in and the instant it fires (`fire_at`, UTC). It has no moment while its task has no due date, is closed, or is in the trash. One that comes due while its project is archived is marked `suppressed`, with no entry and no Windows notification, so unarchiving brings no burst (added 2026-12-08).
- **Daylight saving:** a local time that does not exist moves forward to the first valid minute; an ambiguous one takes its first occurrence (`src/shared/local-time.ts`).
- **Recalculation:** `fire_at` is recomputed in the same transaction as any task update, so moving the due date moves the reminder. A reminder that already fired fires again only if its new moment is in the future.
- **Time zone changes** (checked on every run) move every reminder that has not fired.
- **Recurring tasks:** a series keeps its reminder rules (`task_series.reminders_json`, from its latest occurrence), and each new occurrence gets them.
- **Limits:** at most five reminders per task, and no duplicates.

### Firing once

- **The check** runs every 30 seconds, when the computer wakes or is unlocked, and at start.
- **Once:** a reminder is marked fired in the same transaction that makes its notification entry (`UPDATE … WHERE fired_at IS NULL`), so two checks at once make one entry.
- **Missed:** a reminder more than 10 minutes late becomes a "Missed" entry with no Windows notification, high priority if its task is due today or overdue. If any are missed, one summary notification says how many.
- **Past moments:** a reminder added with a moment already past fires at the next check, as a reminder or as missed by the same rule.
- **Delivery:** `notifications.shown_at` is set only from the Windows notification's own `show` event, never assumed.
- **Overdue summary:** optional, once a day after its time: "3 tasks are overdue".
- **Reminders switched off** (ADR-0027): due reminders are marked `suppressed` with no entry, so switching back on brings no burst. The bell, centre, Reminders field, and Notifications card are hidden. Closing to the tray does not depend on the switch.

### The notification centre

- **The bell** sits in the sidebar, with its unread count in its name ("Notifications, 3 unread").
- **The list:** unread first, high priority first among them, then newest. Each entry shows a kind icon, a "Missed" or "Important" label, and an unread dot. Opening an entry marks it read and opens its task; the overdue summary opens My tasks.
- **Actions:** Mark all as read, Clear read, and Notification settings.
- **Opening from Windows:** clicking a Windows notification shows the window and opens the task through `window.events.onOpenTask`. This is a separate frozen bridge, so `window.api` stays exactly the invoke channels. The preload passes on UUIDs only.

### The tray (design §8)

- **Closing** the window hides it, and Katha keeps running in the tray ("Open Katha", "Quit Katha"; a click or double-click opens it). The first close shows a one-off notice, remembered app-wide (`app_settings.trayNoticeShown`).
- **Quitting:** the tray menu, the palette's "Quit Katha" (`app:quit`), or Windows shutting down.
- **Start with Windows** is the Startup card of ADR-0030, now registered with `--hidden`, so Katha starts in the tray. A second launch shows the window.
- **The tray icon** is `build/icon.png`, built into the main bundle (`?inline`) and resized, so the installer has no extra file.

### Tests

- **`PROJECTFORGE_QUIT_ON_CLOSE=1`** (development builds only) makes closing quit, so tests can close and relaunch. `playwright.config.ts` sets it, and workflow 33 removes it.
- **Hidden test runs** (`E2E=1`) show no Windows notifications and create no tray icon when closing quits, so nothing appears on screen.

## Consequences

- **Schema v13:** `reminders`, `notifications`, and `task_series.reminders_json`. A committed `profile-v12.db` has an upgrade test, and both tables are in backups and the JSON export.
- **Channels:** eight new ones (`reminders:list|add|remove`, `notifications:list|unreadCount|markRead|clearRead`, `app:quit`) and one main→renderer event (`app:openTask`).
- **Not yet:** Windows' own Do Not Disturb hides notifications without Katha knowing; the entry stays in the centre with no `shown_at`.
