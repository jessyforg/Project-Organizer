---
title: Backups and your data
description: Where Katha keeps your data, how to back it up, and what to do if something goes wrong.
order: 6
---

## Where your data lives

The installed app keeps its data in `%APPDATA%\Katha` (`C:\Users\<you>\AppData\Roaming\Katha`). Each profile is a separate database at `profiles\<id>\profile.db`. Logs are in `logs\` and contain no task, note, or profile content.

**Live data is not encrypted on disk.** Anyone who can sign in to your Windows account can read it.

## Backups

Go to Settings → Backup and restore.

- **Create backup…** saves a file. Give it a password and it is encrypted. Without one, Katha asks you to confirm, because the backup is then not encrypted.
- **Test restore** checks a backup without changing anything.
- **Restore as new profile** never touches existing data.
- **Restore from a backup** replaces the open profile, after saving a verified copy of what was there.
- **JSON export** is available too. It is not encrypted.

Keep backups outside Katha's folder. A forgotten backup password cannot be recovered by anyone, including the app.

## Automatic copies

Katha makes a verified copy of each profile once a day for the last 7 days, plus a copy before app updates and before restores. They are in the profile's `snapshots` folder.

## If something goes wrong

- **A deleted task, note, or project:** open Trash in the sidebar and choose Restore (within 30 days).
- **A deleted profile:** Settings → Profiles → Profiles in the trash → Restore.
- **A profile will not open:** the start screen lists its automatic copies. Choose "Restore this copy". The damaged file is kept next to it.
- **An upgrade failure:** your data was not changed, and a copy from before the upgrade is in `snapshots`.
