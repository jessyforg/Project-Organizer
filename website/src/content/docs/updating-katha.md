---
title: Updating Katha
description: How to move to a new version safely, and how to bring data over from a ProjectForge build.
order: 7
---

Katha never goes online, so there is no automatic updater. You update by hand.

## Update steps

1. **Make a backup first** (see [Backups and your data](/docs/backups-and-your-data)). In the app, Settings → Backup and restore → **Create backup…**. Keep the file somewhere outside the app's folder.
2. **Close Katha.** If it is running in the tray, quit it from the tray menu.
3. **Run the new `Katha-Setup.exe`** from the [latest release](https://github.com/jessyforg/Project-Organizer/releases/latest). Keep the same installation folder. It replaces the program files and does not touch your data.
4. **Start Katha.** When a profile opens, the app upgrades its data to the new format by itself. Before upgrading, it saves a verified copy in the profile's `snapshots` folder.
5. **Check the version** in Settings → About.

## Going back

You cannot go back to an older version after an upgrade. Older versions refuse data in a newer format, to protect it. To undo an update, install the older version and restore your backup from step 1 as a new profile.

## Moving from a ProjectForge build

Builds up to 0.9.0 were called ProjectForge and kept their data in `%APPDATA%\ProjectForge`. Katha is a separate app with its own empty `%APPDATA%\Katha` folder.

1. Make a backup in ProjectForge, and close it.
2. In File Explorer, open `%APPDATA%` and rename the `ProjectForge` folder to `Katha`. If Katha has already been started once, rename its empty `Katha` folder out of the way first.
3. Install and start Katha. Your profiles open as before.
4. Uninstall ProjectForge from Settings → Apps. Uninstalling never deletes a data folder.

Backups made by ProjectForge (`.pfbackup`) restore in Katha unchanged.
