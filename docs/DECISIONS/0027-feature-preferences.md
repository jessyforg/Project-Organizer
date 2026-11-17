# ADR-0027: Feature preferences and personalisation (1.0.0 stage 1)

- Status: Approved (design approved by the product owner on 2026-11-17; stage 1 on `feature/complete-1.0`, not merged)
- Date: 2026-11-17
- Design: [docs/superpowers/specs/2026-11-17-katha-1.0-design.md](../superpowers/specs/2026-11-17-katha-1.0-design.md) §5

## Context

Release 1.0.0 finishes every remaining later-release item. Katha is a personal project for the product owner's portfolio, so a feature-rich app should still be easy to keep simple. The product owner asked for preferences that let each profile switch features on and off. Three requirements share the same settings and screen, and are part of this stage: Today's sections (L1.4), customisable shortcuts (L6.8), and text size and density (L6.13).

## Decisions

### Feature switches

- **One registry:** `src/shared/features.ts` lists the features that can be switched off:
  - Notes; Board view; Calendar; Milestones; Activity; Custom fields; Templates; and Favourites, icons, and covers.
  - Later stages add their own feature to the list.
  - The core cannot be switched off: projects, tasks, Today, My tasks, search, the trash, settings, and backups.
- **Storage:** one profile setting, `features`, holding only the IDs that are off. A missing ID means on, and unknown IDs (from another version) are dropped. Existing and new profiles start with everything on, and a restored older backup has everything on. Settings are key–value rows, so there is no schema change.
- **Off means hidden, never deleted.** The data stays in the database, backups, exports, and the trash, and comes back unchanged when the feature is switched on.
- **Hidden everywhere:** every entry point checks `useFeature` / `useFeatures`, read from one `FeaturesProvider` that loads settings once for the app, so a screen that opens later never shows a switched-off feature for a moment. That covers:
  - sidebar entries;
  - palette actions, and note items in the switcher and search;
  - project page sections, tabs, menus, the Board view, and the milestone filter;
  - task details fields, the Fields section, the Activity tab, and "Mentioned in";
  - table columns, groups, and the field filter;
  - Today's sections, calendar milestones, and activity entries about notes and milestones (still recorded);
  - icons and covers (gated centrally in `ItemIcon`, `CoverBanner`, `LooksRow`, and `useLooks`).
- **Screens:** a screen whose feature is switched off while it is open (Notes, Calendar) goes to Today through the normal navigation, so the note editor's leave guard saves pending edits first.
- **Background work:** Activity keeps recording while its screens are hidden. It is a safety net, and gaps would make later version history unreliable.
- **Hidden data keeps its place:**
  - Table layouts keep the columns of switched-off features, and they come back in place.
  - Reordering favourites puts hidden ones back in their slots, since the service needs every favourite.
- **The trash is the one exception.** It lists items of every feature, with a badge such as "Notes is off", so "Empty trash" never permanently deletes something the user cannot see.
- **Settings → Features:** grouped switches (`role="switch"`) with descriptions. A switched-off feature with data says how much it keeps ("3 milestones kept while off"), counted by the new read-only channel `features:usage`. The palette has "Choose features…".
- **First run:** the welcome screen says where features are chosen.

### Today's sections (L1.4)

- **Sections:** Schedule (Overdue, Due today, Next 7 days), Recent activity, Milestones, Active projects, and Recently completed. The design listed four; Recently completed was already on Today, so it is the fifth.
- **Storage:** the setting `dashboardSections` is repaired on read (`normaliseSections`): duplicates and unknown IDs go, and missing sections are added at the end, shown.
- **Layout:** Today shows the visible sections in that order, down the first column and then the second (CSS columns), so a tall section leaves no gap beside a short one, and the reading order is the saved order.
- **Settings → Today screen:** "Show" checkboxes, Move up and Move down buttons, and Reset. A section of a switched-off feature says "Hidden while Milestones is off".

### Text size and density (L6.13)

- **Text size:** 90%, 100%, 110%, 120%, or 130%. It scales the `--text-*` tokens through `--text-scale` on `<html>`. Icon and emoji sizes do not change.
- **Compact density:** smaller `--space-2/3/4`, task rows 48 → 38 px, and table rows 40 → 32 px.
- **Larger text:** table rows grow with it, so 130% compact rows are 42 px. The table sets `--table-row-height` from the same number its virtualiser uses, so the two cannot drift.
- **Checked:** at 130% and compact in a 900×600 window, Today, My tasks (list and table), a project, and Settings do not scroll sideways (end to end), and the axe scan of Today at 130% compact passes.

### Customisable shortcuts (L6.8)

- **What can be rebound:** the app-wide shortcuts (New task, Command palette, the switcher, Go to Today / My tasks / Projects / Trash, Settings, and the shortcut list).
- **What stays fixed:** the editor's and menus' keys (Ctrl+S, Ctrl+Shift+F, Shift+F10, Esc).
- **Rules (`shortcutProblem`):**
  - A shortcut needs Ctrl.
  - Ctrl+Alt is refused, because it types characters (AltGr) on many keyboards.
  - Keys the note editor uses are refused: Ctrl+A/B/C/E/I/V/X/Y/Z/Enter, Ctrl+Shift+Z/S/B/V/7/8/9, and Ctrl+S.
  - Keys that move through and edit text are refused, with and without Shift: arrows, Home, End, Page Up and Page Down, Backspace, and Delete. So is Ctrl+Esc.
  - Keys another action uses are refused, naming it.
  - Digits are named by the physical key (`code`), so Ctrl+Shift+7 is recorded as that and not as "Ctrl+Shift+&".
- **Keys that are already handled:** a key a field, the editor, or the table has already handled (`defaultPrevented`) never runs an app shortcut.
- **Recording:** "Change" records the next key press. The app's shortcuts wait while it records, Esc cancels, a refused combination shows why and keeps recording, and an action's own keys end recording without a change. Only bindings that differ from the defaults are stored (`shortcuts`), and "Reset" and "Reset all" remove them.
- **Note-only shortcuts:** Ctrl+S and Ctrl+Shift+F leave the shortcut list while Notes is off.
- **Saving changes:** a change in the Features, Today screen, or Shortcuts card shows at once and applies until newer settings arrive, so a second quick change builds on the first.
- **Hints:** palette shortcut hints, the sidebar's New task tooltip, the search page, and the shortcut list show the current bindings.

## Consequences

- No new dependency, no schema change, and no change to the Content Security Policy. There is one new read-only channel (`features:usage`).
- Later stages register their feature in `FEATURES` and gate their entry points with `useFeature`. Their shortcuts declare `feature` in `SHORTCUT_ACTIONS`.
- The 0.9.0 left and right columns on Today are replaced by the ordered columns.
