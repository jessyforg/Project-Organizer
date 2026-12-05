# ADR-0030: Everyday fixes, optional backup passwords, and hidden test windows

- Status: Approved (product owner, 2026-12-05; on `feature/complete-1.0`, not merged)
- Date: 2026-12-05
- Note: ADR-0029 is reserved for stage 3 (reminders, notifications, and the tray).

## Context

The product owner used Katha and listed nine problems and wishes. They also wanted end-to-end tests that do not open windows on their screen. A wider visual redesign is a separate decision and is not covered here.

## Decisions

### Dates

- **The bug:** date fields in task details saved on every change. While "2026" is typed, the browser reports the years 0002, 0020, 0202, and 2026. The first two were refused with "This date does not exist", and 0202 was **saved**.
- **Saving:** a typed date saves on Enter or on leaving the field. A date picked from the calendar saves at once. Escape restores the saved date.
- **Earliest date:** 1 January 1900, checked in the field and at the IPC boundary. Dates already stored are not changed.
- **Due in (days):** another view of the due date, counted from today (0 to 3,650). Nothing new is stored.

### Lists and panels

- **Clickable rows:** the title's own button is stretched over the row with CSS, so each row still has one control with one name. The checkbox stays on top and only completes the task.
- **Task details:** the header with the close button is sticky.
- **The Inbox** moved from the sidebar's Projects list to the main links. It is still a project in the data, because tasks and notes without a project live there.

### Copying tasks as Markdown

- **Select mode** is in the list views of My tasks and projects. Closed groups open in it, so "Select all" never chooses tasks that are out of sight, and only tasks still in the list are copied.
- **The text** is built in the main process (`tasks:copyMarkdown`), which also writes the clipboard, as for notes (ADR-0014). It is grouped by project, with status, priority, dates, tags, description, and subtasks.

### Opening at startup

- **Windows holds the setting** (Electron's login item), so it is for the computer, not a profile, and is read back each time. An entry disabled in Task Manager shows as off.
- **Development builds** cannot set it: they would register a bare `electron.exe`.
- **Stage 3** will add starting hidden in the tray. Until then Katha opens its window.

### Backups without a password (changes ADR-0006)

- **Choice:** leaving both password fields empty saves an unencrypted backup, after a dialog says that anyone who can open the file can read everything in it. A half-filled form is an error, never "no password".
- **Format:** the same SQLite file and manifest, without the encryption step, with the same checks before success is reported. The format version is unchanged.
- **Restoring:** the file's first 16 bytes say whether it is encrypted, so a password is asked for only when needed.
- **Older versions** of Katha cannot restore an unencrypted backup; they report a wrong password or a damaged file.
- **Alternative rejected:** encrypting with a built-in password. It would look protected without being so.

### End-to-end tests

- **`E2E=1`** keeps the window hidden (`show: false`). `playwright.config.ts` sets it by default, so it also applies to `npx playwright test`.
- **`E2E_SHOW=1`**, with `E2E=1`, shows the window on the second monitor, or on the main one if it is alone, without taking the focus.
- **Frame rate:** a window that is never shown dropped to one frame a second after its first use, and Playwright waits for frames before each click. Hidden mode therefore sets Chromium's `disable-frame-rate-limit` (four clicks: 7,968 ms before, 128 ms after).
- **The installed app** ignores both variables.
- **New development dependency:** `cross-env` 10.1.0, which sets the variables in npm scripts on Windows.

## Consequences

- No schema change. Three new channels: `app:getStartup`, `app:setStartup`, and `tasks:copyMarkdown`.
- Uninstalling Katha while "Open Katha when Windows starts" is on may leave its entry in Windows' startup list. This was not tested with the installer.
