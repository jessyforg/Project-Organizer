# Katha

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/katha-wordmark-dark.svg">
  <img src="brand/katha-wordmark.svg" alt="Katha" height="56">
</picture>

A free, local-first Windows desktop application for organising projects, tasks, notes, and deadlines. All data stays on your computer; no account, subscription, or internet connection is required. (Katha was called ProjectForge during development.)

## Status

**Version 1.0.1** (1.0.0 was the first public release): everything in 0.9.0 (notes, a command palette, milestones, an activity log, a task table, custom fields, templates, a Kanban board, a calendar, and colour themes), plus recurring tasks, reminders and notifications, running in the tray, and feature preferences. See the [changelog](CHANGELOG.md) for what it does, the [release checklist](docs/RELEASE_CHECKLIST.md) for what was verified for 1.0.0 and what is still open, and the [roadmap](docs/ROADMAP.md).

## Features

- Local profiles, each in its own file, with a 30-day profile trash.
- Projects with folders, tags, colours, dates, custom workflows, archive, and calculated progress.
- Tasks with subtasks, priorities, start and due dates, tags, and dependencies.
- Recurring tasks: daily, weekly, monthly, or yearly, on a schedule or after completion. Each occurrence is a real task you can complete, skip, or move.
- Reminders before a due date, with Windows notifications and an in-app notification centre. Closing the window keeps Katha running in the tray so reminders still arrive.
- Milestones with target dates and progress, shown on Today, the calendar, and board cards.
- Today dashboard, task lists with filters, sorting, and search, a task table with editable cells, and a task details panel.
- Kanban board for each project (drag and drop, or the Move button from the keyboard).
- Calendar of due dates and milestones by month, week, or day, with upcoming repeats in the month and week views.
- Project templates (three built in, or save your own), custom task fields, and an activity log of every change.
- Command palette (Ctrl+K) and quick switcher (Ctrl+O).
- Feature preferences: switch optional features off per profile without losing their data.
- Markdown notes in projects and folders, edited visually or as Markdown, with a safe preview, tags, and search. A notes library and a separate note view with focus mode. Notes can be archived, duplicated, copied, exported as `.md` files, and imported from them; right-click a note or folder for its actions.
- Colour themes: light, dark, or match Windows, with six primary colours and three background tones, all checked for readable contrast. Tags can be renamed, recoloured, and deleted in Settings.
- Trash for tasks and projects with 30-day recovery.
- Backups, encrypted with a password if you choose one, with a test restore, automatic daily copies, and JSON export.
- Keyboard shortcuts you can rebind (press Ctrl+/ in the app to see them), adjustable text size, and a compact density.

## Installing

Download the newest installer from **[github.com/jessyforg/Project-Organizer/releases/latest/download/Katha-Setup.exe](https://github.com/jessyforg/Project-Organizer/releases/latest/download/Katha-Setup.exe)** (or run `Katha-Setup.exe` from `release/` after building it). It installs for the current user only and does not need administrator rights. The installer is not code-signed, so Windows SmartScreen may show "Windows protected your PC": choose **More info**, then **Run anyway**.

Uninstalling (Settings → Apps in Windows) removes the program but keeps your data folder, so reinstalling brings your profiles back.

## Updating to a new version

There is no automatic updater (the app never goes online). To update:

1. **Make a backup first** (recommended): in the app, Settings → Backup and restore → **Create backup…**. Keep the file somewhere outside the app's folder.
2. **Close Katha.**
3. **Run the new `Katha-Setup.exe`.** Keep the same installation folder. It replaces the program files; your data folder is not touched.
4. **Start Katha.** When a profile opens, the app upgrades its data to the new format by itself. Before upgrading, it saves a verified copy in the profile's `snapshots` folder.
5. **Check the version** in Settings → About.

You cannot go back to an older version after an upgrade: older versions refuse data in a newer format, to protect it. To undo an update, install the older version and restore the backup from step 1 as a new profile.

To build the installer from the source code, run `npm ci` once, then `npm run package`. The installer appears in `release/`.

### Moving from a ProjectForge build

Builds up to 0.9.0 were called ProjectForge and kept their data in `%APPDATA%\ProjectForge`. Katha is installed as a separate app and starts with an empty `%APPDATA%\Katha` folder. To bring your profiles across:

1. Make a backup in ProjectForge (Settings → Backup and restore → **Create backup…**), and close it.
2. In File Explorer, open `%APPDATA%` and rename the `ProjectForge` folder to `Katha`. (If Katha has already been started once, rename its empty `Katha` folder out of the way first.)
3. Install and start Katha. Your profiles open as before.
4. Uninstall ProjectForge from Settings → Apps. Uninstalling never deletes a data folder.

Backups made by ProjectForge (`.pfbackup`) restore in Katha unchanged.

## Where your data lives

| Build                                    | Folder                                                     |
| ---------------------------------------- | ---------------------------------------------------------- |
| Installed app                            | `%APPDATA%\Katha` (`C:\Users\<you>\AppData\Roaming\Katha`) |
| Development (`npm run dev`, `npm start`) | `%APPDATA%\Katha-dev`                                      |

- Each profile is a separate database: `profiles\<id>\profile.db`.
- Each profile's `snapshots` folder holds verified automatic copies: one per day for the last 7 days, plus copies made before app updates and before restores.
- Logs are in `logs\` and contain no task, note, or profile content.

**Live data is not encrypted on disk.** Anyone who can sign in to your Windows account can read it. Backups you create in Settings → Backup and restore are encrypted if you give them a password; backups without one, and JSON exports, are not encrypted.

## If something goes wrong

- **A deleted task, note, or project:** open Trash in the sidebar and choose Restore (within 30 days).
- **A deleted profile:** Settings → Profiles → Profiles in the trash → Restore (within 30 days).
- **A profile will not open:** the start screen lists its automatic copies; choose "Restore this copy". The damaged file is kept next to it, not deleted.
- **Lost or damaged data:** Settings → Backup and restore → Restore from a backup. Use "Test restore" first if unsure; "Restore as new profile" never touches existing data.
- **Forgotten backup password:** the backup cannot be opened. Nobody, including the app, can recover it.
- **The app reports an upgrade failure:** your data was not changed; a copy made before the upgrade is in the profile's `snapshots` folder.

## Known limitations

- The installer is not code-signed (SmartScreen warning).
- Profiles cannot be password-protected yet, and live data is not encrypted (planned for a later release).
- Task comments and time tracking are planned for later releases ([requirements](docs/REQUIREMENTS.md#4-later-free-local-release)). Files can be attached to notes but not yet to tasks.
- Not yet tested on a clean Windows account or with a screen reader ([release checklist](docs/RELEASE_CHECKLIST.md#still-open)).
- Tasks can be reordered on the Kanban board; the list view's "Manual order" sort shows that order but has no reorder control of its own.
- Windows only; English only.

## Development

Prerequisites: Node.js 24, npm 11, Git. No C++ build tools are needed: the SQLite driver ships a prebuilt Windows binary.

```sh
npm ci
```

`npm ci` also downloads the Electron binary (the `postinstall` script runs `install-electron`). Dependency install scripts are restricted by the `allowScripts` list in `package.json`.

| Command                  | Purpose                                                                    |
| ------------------------ | -------------------------------------------------------------------------- |
| `npm run dev`            | Run the app with hot reload                                                |
| `npm run build`          | Build main, preload, and renderer into `out/`                              |
| `npm start`              | Run the built app                                                          |
| `npm test`               | Unit, persistence, and component tests                                     |
| `npm run test:e2e`       | Build, then run end-to-end and accessibility tests, with the window hidden |
| `npm run test:e2e:watch` | The same, with the window on the second monitor                            |
| `npm run check`          | Typecheck, lint, format check, and unit/component tests                    |
| `npm run package`        | Build the Windows installer into `release/`                                |

If you run commands from inside an editor's extension or task runner and Electron starts as plain Node (errors such as `bad option: --remote-debugging-port`), unset `ELECTRON_RUN_AS_NODE`.

The logo and icon files are in [brand/](brand/) ([ADR-0026](docs/DECISIONS/0026-brand-banig-weave.md)). After changing the weave in `brand/make-marks.py`, run `python brand/make-marks.py`, then `npx electron scripts/make-app-icon.cjs` to rebuild `build/icon.ico` and `build/icon.png`.

## Documentation

- [Changelog](CHANGELOG.md)
- [Release checklist](docs/RELEASE_CHECKLIST.md)
- [Requirements register](docs/REQUIREMENTS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Data model](docs/DATA_MODEL.md)
- [Security and privacy](docs/SECURITY.md)
- [Testing strategy](docs/TESTING.md)
- [Roadmap](docs/ROADMAP.md)
- [Status log](docs/STATUS.md)
- [Architecture decision records](docs/DECISIONS/)

## Licence

[MIT](LICENSE). Third-party components keep their own licences. The installed app includes them next to `Katha.exe`: `THIRD_PARTY_NOTICES.txt` (the libraries, font, and SQLite components the app ships, written by every build) and Electron's and Chromium's licence files.
