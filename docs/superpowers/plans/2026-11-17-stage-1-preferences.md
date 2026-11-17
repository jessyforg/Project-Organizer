# Stage 1 — Feature preferences and personalisation: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each profile can switch features off and on (hidden, never deleted), reorder and hide Today's sections, choose text size and density, and rebind the app's shortcuts.

**Architecture:**
- **Shared:** a registry, `src/shared/features.ts`, lists the features that can be switched off. Five new profile settings are stored in the existing key–value `settings` table, so there is no schema change. A new read-only channel, `features:usage`, counts the data each feature keeps.
- **Renderer:** one hook, `useFeature`, gates every entry point.
- **Appearance:** text size and density are applied as CSS variables and a data attribute, the same way the palettes are.

**Tech stack:** Electron 44, React 19, TypeScript, zod 4, Vitest with Testing Library, Playwright with axe. No new dependencies.

**Spec:** [docs/superpowers/specs/2026-11-17-katha-1.0-design.md](../specs/2026-11-17-katha-1.0-design.md), §5 and stage 1 in §6.

## Global constraints

- No new dependencies. No change to the Content Security Policy.
- No schema change in this stage. Settings are key–value rows, and invalid or unknown stored values fall back to defaults (as `SettingsService` already does).
- Every new channel has a zod request schema in `src/shared/schemas.ts`, an entry in `ipc-channels.ts` and `ipc-contract.ts`, and a preload method.
- **Off means hidden, never deleted.** Data stays in the database, backups, exports, and the trash.
- Missing feature IDs mean **on**. Unknown IDs are ignored. Existing and new profiles start with everything on.
- **Activity keeps recording** while the Activity feature is off.
- Text must stay at WCAG AA 4.5:1 contrast at every text size. The axe scans run in light and dark.
- UI wording uses sentence case and British spelling ("colour", "favourites"), matching the existing app.
- Branch `feature/complete-1.0`. Commit after each task. Do not merge or push.
- `npm run check` must pass at the end of every task.

## Review focus

1. **A feature is switched off while its screen is open** (a note open in the editor, or the calendar). Expected: the app goes to Today, unsaved note edits are saved first through the existing leave guard, and nothing crashes. *Test: Task 4.*
2. **Stored settings from another version or damaged:** unknown feature IDs, a dashboard list with duplicates or unknown IDs, a text size of 175. Expected: unknown entries are dropped, missing sections are added back in the default order, and invalid values fall back. *Test: Task 1.*
3. **A backup made before this stage is restored** (no `features` key). Expected: everything is on. *Test: Task 1 (a missing key means on).*
4. **A shortcut is rebound to a key the editor or Windows uses** (Ctrl+B, Ctrl+S, or no Ctrl at all). Expected: it is refused, with a reason naming the conflict. *Test: Task 9.*
5. **130% text in the minimum 900×600 window.** Expected: no sideways scrolling of the page, and the sidebar stays usable. *Test: Task 10 (end to end).*

---

### Task 1: Settings and the feature registry

**Files:**
- Create: `src/shared/features.ts`, `src/shared/shortcuts.ts`
- Modify: `src/shared/domain.ts` (`ProfileSettings`), `src/shared/schemas.ts` (`updateSettingsSchema`), `src/main/services/settings.ts`, `tests/renderer/harness.tsx` (`settings:get` default)
- Test: `tests/unit/services/preferences.test.ts`, `tests/unit/shortcuts.test.ts`; update the two `toEqual` objects in `tests/unit/services/archive-tags-appearance.test.ts`

**Interfaces:**
- Produces (`src/shared/features.ts`):
  - `FEATURES`: a readonly array of `{ id, group, label, description }`. Rows, in this order:
    - `notes` · Notes · "Notes" · "Markdown documents with links, mentions, and attachments"
    - `board` · Planning · "Board view" · "Move tasks between status columns"
    - `calendar` · Planning · "Calendar" · "Due dates and milestones by day, week, and month"
    - `milestones` · Planning · "Milestones" · "Target dates with progress"
    - `activity` · Tracking · "Activity" · "A history of every change (still recorded while off)"
    - `customFields` · Organisation · "Custom fields" · "Your own fields on tasks"
    - `templates` · Organisation · "Templates" · "Start projects from a template"
    - `looks` · Organisation · "Favourites, icons, and covers" · "Star items and decorate projects and notes"
  - `type FeatureId`
  - `type FeatureSwitches = Partial<Record<FeatureId, boolean>>`
  - `featureSwitchesSchema`, which drops unknown keys
  - `isFeatureOn(switches: FeatureSwitches, id: FeatureId): boolean`, where a missing ID means `true`
  - `FEATURE_GROUPS = ['Planning', 'Notes', 'Tracking', 'Organisation'] as const`
- Produces (`src/shared/shortcuts.ts`):
  - `SHORTCUT_ACTIONS`: `newTask` Ctrl+N, `palette` Ctrl+K, `switcher` Ctrl+O, `goToday` Ctrl+1, `goTasks` Ctrl+2, `goProjects` Ctrl+3, `goTrash` Ctrl+4, `settings` Ctrl+,, `help` Ctrl+/. Each entry is `{ id, defaultKeys, description, feature?: FeatureId }`, and the descriptions are the existing `SHORTCUTS` texts.
  - `type ShortcutAction`
  - `type ShortcutOverrides = Partial<Record<ShortcutAction, string>>`
  - `shortcutOverridesSchema`
  - `RESERVED_SHORTCUTS`: `{ keys, reason }[]` with Ctrl+A, Ctrl+B, Ctrl+C, Ctrl+I, Ctrl+V, Ctrl+X, Ctrl+Y, Ctrl+Z, Ctrl+Shift+Z ("editing"), Ctrl+S ("save note"), Ctrl+Shift+F ("focus mode"), and every other key bound in `src/renderer/features/editor/editor-config.ts` or by a Tiptap extension it loads. Grep those for `Mod-` and add them with the reason "editing".
  - `normaliseCombo(e: { key: string; ctrlKey: boolean; shiftKey: boolean; altKey: boolean; metaKey: boolean }): string | null`. It returns `"Ctrl+Shift+K"`-style text (modifiers in the order Ctrl, Alt, Shift; the key upper-cased if it is a letter), or `null` for a lone modifier or a combo with Meta.
  - `resolveShortcuts(overrides: ShortcutOverrides): Record<ShortcutAction, string>`
  - `shortcutProblem(bindings: Record<ShortcutAction, string>, action: ShortcutAction, keys: string): string | null`. It returns `null` when the combo is allowed, or one of these messages:
    - "Shortcuts need Ctrl." (no Ctrl)
    - "Ctrl+B is used for editing." (reserved)
    - "Ctrl+K is already Command palette." (another action)
- Produces (`ProfileSettings` additions):
  - `features: FeatureSwitches`, fallback `{}`
  - `dashboardSections: DashboardSection[]`, with `DashboardSection = { id: DashboardSectionId; hidden: boolean }` and `DASHBOARD_SECTIONS = ['schedule', 'activity', 'milestones', 'projects'] as const`. The fallback is all four in that order, shown.
  - `textScale: TextScale`, with `TEXT_SCALES = [90, 100, 110, 120, 130] as const`, fallback 100
  - `density: 'standard' | 'compact'`, fallback `'standard'`
  - `shortcuts: ShortcutOverrides`, fallback `{}`

- [ ] **Step 1: Write the failing tests**

`tests/unit/services/preferences.test.ts` (uses `setupProfile` from `./setup`):
- `it('starts with every feature on and every section shown')`: `get()` has `features` `{}`, `dashboardSections` the four in default order shown, `textScale` 100, `density` 'standard', and `shortcuts` `{}`. `isFeatureOn({}, 'notes')` is `true`.
- `it('saves switches and keeps unknown feature IDs out')`: insert the row `('features', '{"notes":false,"teleport":false}')`, then `get().features` equals `{ notes: false }`. `update({ features: { calendar: false } }).features` equals `{ calendar: false }` (the whole map is replaced).
- `it('repairs a damaged section list')`: stored `[{"id":"projects","hidden":true},{"id":"projects","hidden":false},{"id":"bogus","hidden":false}]` reads back as `[{projects, hidden true}, {schedule,false}, {activity,false}, {milestones,false}]`.
- `it('falls back for out-of-range text sizes and densities')`: stored `175` gives 100, and stored `"tiny"` gives 'standard'.

`tests/unit/shortcuts.test.ts`:
- `normaliseCombo({ key: 'k', ctrlKey: true, shiftKey: true, altKey: false, metaKey: false })` is `'Ctrl+Shift+K'`.
- `normaliseCombo` of a lone `Control` key is `null`.
- `resolveShortcuts({ palette: 'Ctrl+P' }).palette` is `'Ctrl+P'`, and `.newTask` is `'Ctrl+N'`.
- `shortcutProblem` returns:
  - "Shortcuts need Ctrl." for `'Shift+K'`;
  - "Ctrl+B is used for editing." for `'Ctrl+B'`;
  - "Ctrl+K is already Command palette." when giving `newTask` `'Ctrl+K'`;
  - `null` for giving `palette` its own current keys.

- [ ] **Step 2: Run them and confirm they fail**

Run: `npx vitest run tests/unit/services/preferences.test.ts tests/unit/shortcuts.test.ts`
Expected: FAIL (modules or properties missing).

- [ ] **Step 3: Implement**

- Add the two shared modules.
- Add the five keys to `ProfileSettings`, to `SETTINGS` in `settings.ts`, to `get()`, and as optional fields in `updateSettingsSchema`.
- `dashboardSections` needs a read-time repair: keep the first entry of each known ID, then add the missing IDs in default order, shown. Do it in a `normaliseSections(list)` exported from `src/shared/domain.ts`. The renderer uses the same function, so put it there, not in the service.
- Update the harness default and the two existing `toEqual` objects.

- [ ] **Step 4: Run them and confirm they pass**

Run: `npx vitest run tests/unit` — Expected: PASS.

- [ ] **Step 5: Commit** — `feat: feature switches, Today sections, text size, density, and shortcut settings (1.0 stage 1)`

---

### Task 2: `useFeature` and the route guard

**Files:**
- Create: `src/renderer/app/features.tsx`
- Modify: `src/renderer/app/Shell.tsx`
- Test: `tests/renderer/features.test.tsx`

**Interfaces:**
- Consumes: `isFeatureOn` and `FeatureId` (Task 1).
- Produces:
  - `useFeatures(): (id: FeatureId) => boolean`
  - `useFeature(id: FeatureId): boolean`

  Both read `useQuery('settings', …)`. While settings load, every feature counts as on, so nothing flickers away.
  - `routeFeature(route: Route): FeatureId | null`: `notes` for the `notes` route, `calendar` for `calendar`, otherwise `null`.

- [ ] **Step 1: Failing test**

`it('leaves a screen whose feature is switched off')`:
- Render `Shell` with `settings:get` answering `features: {}`.
- Navigate to Notes.
- Change the fake to answer `{ notes: false }` and invalidate.
- Expect the Today heading, and expect the Notes link to be gone from the `Main` navigation.

`it('treats features as on while settings load')`: with `settings:get` pending, the sidebar shows Notes.

- [ ] **Step 2: Run** `npx vitest run tests/renderer/features.test.tsx` — Expected: FAIL.

- [ ] **Step 3: Implement** the hook. In `Shell`, add an effect: when `routeFeature(route)` is off, `navigate({ name: 'dashboard' })`. Going through `navigate` keeps the existing note leave guard, so pending edits save first.

- [ ] **Step 4: Run** — Expected: PASS. (The sidebar part passes after Task 4. Mark that assertion `it.todo` here and enable it in Task 4.)

- [ ] **Step 5: Commit** — `feat: useFeature and leaving switched-off screens`

---

### Task 3: The Features card and `features:usage`

**Files:**
- Create: `src/main/services/features.ts`, `src/renderer/features/settings/FeaturesPanel.tsx`
- Modify: `src/main/services/index.ts`, `src/shared/ipc-channels.ts`, `src/shared/ipc-contract.ts`, `src/preload/api.ts`, the IPC handler registration (follow how `activity:recent` is registered), `SettingsPage.tsx` (the card goes first, above Appearance), `PaletteHost.tsx` (the "Choose features…" action in General, which navigates to settings and focuses the card heading), and the styles in `src/renderer/styles/controls.css`
- Test: `tests/unit/services/preferences.test.ts` (add to it), `tests/renderer/features.test.tsx` (add to it)

**Interfaces:**
- Produces:
  - Channel `features:usage`, with request `emptySchema` and response `FeatureUsage = Partial<Record<FeatureId, number>>`.
  - `FeatureUsageService.usage(): FeatureUsage`, counting what the matching services list as live (not in the trash):
    - `notes`: notes, including archived ones
    - `milestones`: milestones
    - `customFields`: fields
    - `templates`: saved templates (not built-in)
    - `looks`: favourites
    - `activity`: events
    - `board` and `calendar` are not included (they have no data of their own).
  - `FeaturesPanel`: a `<section className="panel settings-card" aria-labelledby="features-heading">` with the heading "Features" and the intro text "Choose what Katha shows. Turning a feature off hides it; nothing is deleted."
    - One `<fieldset>` per group, with a `<legend>`.
    - One `role="switch"` checkbox per feature, named by its label, with the description and, when the count is above 0 and the feature is off, the line "{n} {item(s)} kept while off".
    - Toggling saves at once with `settings.update({ features })` and invalidates.

- [ ] **Step 1: Failing tests**
  - **Service:** create 2 notes (trash 1), 1 milestone, and 1 favourite. Expect `usage()` to include `{ notes: 1, milestones: 1, looks: 1, customFields: 0, templates: 0 }`.
  - **Component:**
    - Turning off "Milestones" calls `settings:update` with `{ features: { milestones: false } }`.
    - With `features:usage` answering `{ milestones: 3 }` and milestones off, the panel shows "3 milestones kept while off".
    - Each switch has an accessible name equal to its label.
- [ ] **Step 2: Run** `npx vitest run tests/unit/services/preferences.test.ts tests/renderer/features.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement** as above. Use the item words: notes → note, milestones → milestone, customFields → field, templates → template, looks → favourite, activity → event.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `feat: the Features card and feature usage counts`

---

### Task 4: Gate the shell: sidebar, palette, switcher, search

**Files:**
- Modify: `src/renderer/app/Sidebar.tsx`, `SidebarFavourites.tsx`, `PaletteHost.tsx`, `CommandPalette.tsx` (item results), and `src/renderer/features/search/SearchPage.tsx`
- Test: `tests/renderer/features.test.tsx`

**What is gated:**
- **Sidebar:** the Calendar entry (`calendar`), the Notes entry (`notes`), and the Favourites section (`looks`). Starred notes are left out when `notes` is off.
- **Palette actions:**
  - "New note" and "Go to Notes" (`notes`)
  - "Go to Calendar" (`calendar`)
  - "New project from a template" (`templates`)
- **Switcher and search:** results and recent items of kind `note` are dropped when `notes` is off. Template results on the search page are dropped when `templates` is off.

**Not gated (my call, recorded in the ADR):**
- **The Trash** lists every item whatever is switched on, so that "Empty trash" never permanently deletes something the user cannot see. Items of a feature that is off show the badge "Notes is off" (the feature's label + " is off").

- [ ] **Step 1: Failing test**

`it('hides switched-off features from the sidebar, palette, switcher, and search')`. With `{ notes: false, calendar: false, templates: false, looks: false }`, check that:
- the `Main` navigation has no "Notes", "Calendar", or "Favourites";
- opening the palette shows no "New note", "Go to Notes", "Go to Calendar", or "New project from a template";
- the switcher, given a fake recent note, does not show it;
- the search page with a fake note hit does not show it.

Enable the `it.todo` from Task 2.

`it('lists trashed items of switched-off features with a badge')`: the Trash shows the note, with the text "Notes is off".

- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement**. Add `feature?: FeatureId` to `NavEntry`, and filter with `useFeatures()`. For the palette actions, wrap each gated entry in a conditional.
- [ ] **Step 4: Run** `npx vitest run tests/renderer` — Expected: PASS.
- [ ] **Step 5: Commit** — `feat: hide switched-off features from the sidebar, palette, and search`

---

### Task 5: Gate project pages, task details, and tables

**Files:**
- Modify: `src/renderer/features/projects/ProjectPage.tsx`, `ProjectsPage.tsx`, `src/renderer/features/tasks/TaskDetails.tsx`, `FilterBar.tsx`, `TaskTable.tsx` (and its Columns dialog), `src/renderer/features/milestones/*`, `src/renderer/features/looks/useLooks.tsx`
- Test: `tests/renderer/features.test.tsx`

**What is gated:**

| Place | Feature | When off |
|---|---|---|
| Project page: List/Board/Table switch | `board` | The Board option is gone. A saved Board choice shows List. |
| Project page: Notes section | `notes` | Gone |
| Project page: Milestones section and the Milestone filter | `milestones` | Gone. An active milestone filter (route `milestoneId`) is ignored. |
| Project page: Work/Activity tabs | `activity` | No tabs: the Work content is shown directly. |
| Project ⋯ menu and right-click menu: "Save as template…", "Custom fields…", icon, cover, star | `templates`, `customFields`, `looks` | Items gone |
| Projects page: "New from template" | `templates` | Gone |
| Task details: Milestone field, Fields section, Activity tab, "Mentioned in N notes" | `milestones`, `customFields`, `activity`, `notes` | Gone. With activity off there are no tabs, only the details. |
| Task table: the Milestone column and custom-field columns, also in the Columns dialog | `milestones`, `customFields` | Not shown. The saved layout keeps them, so they come back in place. |
| Covers and icons on project and note headers | `looks` | Not shown. Projects fall back to the colour swatch. |

- [ ] **Step 1: Failing tests**, one per row group:
  - `it('project page without board, notes, milestones, and activity')`
  - `it('project menus without templates, fields, and looks')`
  - `it('task details without milestone, fields, activity, and mentions')`
  - `it('table columns of switched-off features hide and come back in place')`: turn customFields off, then on. The saved layout passed to `settings:update` is unchanged, and the column order is as before.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** with `useFeature` at each place. Do not change any service call.
- [ ] **Step 4: Run** `npx vitest run tests/renderer` — Expected: PASS.
- [ ] **Step 5: Commit** — `feat: hide switched-off features on project pages, task details, and tables`

---

### Task 6: Gate Today, the calendar, the board, and notes

**Files:**
- Modify: `src/renderer/features/dashboard/DashboardPage.tsx`, `src/renderer/features/calendar/CalendarPage.tsx`, `src/renderer/features/board/TaskBoard.tsx`, `src/renderer/features/notes/*` (covers and icons)
- Test: `tests/renderer/features.test.tsx`

**What is gated:**
- **Today:** the Recent activity section (`activity`) and the Milestones section (`milestones`).
- **Calendar:** milestone entries (`milestones`).
- **Board cards:** the milestone badge (`milestones`).
- **Notes:** note covers and icons (`looks`).

- [ ] **Step 1: Failing tests:**
  - `it('Today without activity and milestones')`
  - `it('calendar and board without milestones')`
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `feat: hide switched-off features on Today, the calendar, and boards`

---

### Task 7: Today's sections (L1.4)

**Files:**
- Modify: `DashboardPage.tsx`, `SettingsPage.tsx`
- Create: `src/renderer/features/settings/TodayPanel.tsx`
- Modify: `src/renderer/styles/layout.css` (the `.columns` grid on Today)
- Test: `tests/renderer/features.test.tsx`

**Interfaces:**
- Consumes: `dashboardSections` and `normaliseSections` (Task 1).
- **Sections:**
  - `schedule`: Overdue, Due today, Next 7 days, and the empty state, kept together
  - `activity`
  - `milestones`
  - `projects`
- **On Today:** visible sections render in the saved order as items of one two-column grid, flowing row by row. A section whose feature is off is skipped (Task 6).
- **`TodayPanel`:** a "Today screen" card below Features.
  - One row per section, labelled Schedule, Recent activity, Milestones, and Active projects.
  - Each row has a "Show" checkbox and "Move up" and "Move down" buttons (named "Move Milestones up" and so on), disabled at the ends.
  - A section whose feature is off shows "Hidden while Milestones is off", and its checkbox is disabled.
  - A "Reset" button restores the default order.
  - Each change saves at once.

- [ ] **Step 1: Failing tests:**
  - `it('renders Today sections in the saved order and skips hidden ones')`: saved as `[projects, schedule(hidden), activity, milestones]`, the section headings in DOM order are "Active projects", "Recent activity", "Milestones".
  - `it('moves and hides sections from Settings')`: "Move Active projects up" saves the swapped order.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** — `feat: show, hide, and reorder Today's sections (L1.4)`

---

### Task 8: Text size and density (L6.13)

**Files:**
- Modify: `src/renderer/styles/tokens.css`, `src/renderer/app/Shell.tsx` (`applyAppearance`), `SettingsPage.tsx` (Appearance card), the profile screen that resets the palette (`src/renderer/features/profiles/ProfileSetup.tsx` and wherever `resetPalette` is called), `tests/unit/palettes.test.ts`
- Test: `tests/renderer/settings-appearance-tags.test.tsx`

**Interfaces:**
- `applyAppearance(settings: Pick<ProfileSettings, 'theme' | 'accent' | 'surface' | 'textScale' | 'density'>)` sets:
  - `--text-scale` on `<html>` (`textScale / 100`);
  - `data-density="compact"`, or removes it for standard.
- **`tokens.css`:**
  - Each `--text-*` becomes `calc(<px> * var(--text-scale, 1))`.
  - `[data-density='compact']` overrides `--space-2` to 6px, `--space-3` to 8px, and `--space-4` to 12px, plus the row-height tokens the task list and table use. Find them with `grep -n "height" src/renderer/styles/tasks.css table.css`, and scale each by 0.8, rounded to whole pixels.
- **The table virtualiser's row height** must read the same value. Find its constant in `TaskTable.tsx`, and derive it from `density`.
- **Appearance card:**
  - A "Text size" select with options 90%, 100% (default), 110%, 120%, and 130%.
  - A "Density" radio group with Standard and Compact.
- **Profile screen:** it resets both, like the palette.

- [ ] **Step 1: Failing tests:**
  - `it('applies text size and density')`: choosing 120% calls `settings:update` with `{ textScale: 120 }`, and `document.documentElement.style.getPropertyValue('--text-scale')` is `'1.2'`. Choosing Compact sets `data-density`.
  - **Table rows:** in `task-table.test.tsx`, with density compact, the rendered row height equals the compact constant.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.** Contrast does not change with size; `palettes.test.ts` needs no change unless a token moved.
- [ ] **Step 4: Run** `npx vitest run tests` — Expected: PASS.
- [ ] **Step 5: Commit** — `feat: text size and compact density (L6.13)`

---

### Task 9: Customisable shortcuts (L6.8)

**Files:**
- Modify: `src/renderer/app/shortcuts.ts` (`useShortcuts` reads bindings; `SHORTCUTS` is replaced by `SHORTCUT_ACTIONS` plus the fixed rows), `Shell.tsx`, `PaletteHost.tsx` (shortcut hints show current bindings), `SettingsPage.tsx` (`ShortcutTable`)
- Create: `src/renderer/features/settings/ShortcutsPanel.tsx`
- Test: `tests/renderer/shortcuts.test.tsx`

**Interfaces:**
- Consumes: `resolveShortcuts`, `normaliseCombo`, `shortcutProblem`, `RESERVED_SHORTCUTS`, and `ShortcutAction` (Task 1).
- **`useShortcuts(handlers: Record<ShortcutAction, () => void> & { closeDetails: () => void }, bindings: Record<ShortcutAction, string>)`:**
  - It matches `normaliseCombo(event)` against the bindings.
  - An action whose `feature` is off is inactive.
  - Open dialogs and Escape behave as today.
- **`ShortcutTable`** (in the help dialog) shows current bindings, then the fixed rows (Ctrl+S, Ctrl+Shift+F, Shift+F10, Esc).
- **`ShortcutsPanel`** replaces the Keyboard shortcuts card's table in Settings:
  - one row per action, with its description, current keys, a "Change" button, and a "Reset" button shown only when the binding is not the default;
  - a "Reset all" button.
- **"Change" flow:**
  - Pressing "Change" puts the row into recording. It is announced by `aria-live` as "Press the new shortcut for New task, or Esc to cancel".
  - The next key press with a modifier is checked with `shortcutProblem`. A problem shows the message in the row, and nothing is saved.
  - A combo that is allowed saves `shortcuts` with the override (or without it, when it equals the default).
  - While recording, global shortcuts are paused.

- [ ] **Step 1: Failing tests:**
  - `it('rebinds an action and the new keys work')`: change "Command palette" to Ctrl+P. `settings:update` gets `{ shortcuts: { palette: 'Ctrl+P' } }`. Then Ctrl+P opens the palette, and Ctrl+K does nothing.
  - `it('refuses reserved and taken keys')`: Ctrl+B shows "Ctrl+B is used for editing.", Ctrl+O shows "Ctrl+O is already Go to a project, note, or task.", and there is no `settings:update` call.
  - `it('Esc cancels recording')`
  - `it('Reset all restores the defaults')`
- [ ] **Step 2: Run** `npx vitest run tests/renderer/shortcuts.test.tsx` — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run tests` — Expected: PASS.
- [ ] **Step 5: Commit** — `feat: customisable shortcuts with conflict checks (L6.8)`

---

### Task 10: First-run pointer, end-to-end workflow, accessibility, docs

**Files:**
- Modify: `src/renderer/features/profiles/ProfileSetup.tsx` (or the first-run card on Today, wherever the first-run text lives): one line, "Make Katha yours: choose features in Settings.", with a link that opens Settings at the Features card.
- Create: `tests/e2e/features.spec.ts`, `docs/DECISIONS/0027-feature-preferences.md`
- Modify: `tests/e2e/accessibility.spec.ts`, `CHANGELOG.md` (an "Unreleased — 1.0.0" section), `docs/STATUS.md`, `docs/REQUIREMENTS.md` (rows L1.4, L6.8, and L6.13 marked implemented, plus a new row for feature preferences), `docs/TESTING.md` (if it lists the workflows)

- [ ] **Step 1: End-to-end workflow 33** (`features.spec.ts`, following the launch helper in `personal.spec.ts`):
  - Create a project with a milestone, a note, a custom field, and a favourite.
  - In Settings, switch every feature off. Then check that:
    - the sidebar shows only Today, My tasks, Projects, Trash, and Settings;
    - the palette has no gated actions;
    - the project page has no Board, Notes, Milestones, Activity, or field column;
    - the task details have no Milestone, Fields, or Activity;
    - Today has no Recent activity or Milestones;
    - Ctrl+O does not find the note.
  - Restart. The features are still off.
  - Switch everything on. The milestone, note, field value, and favourite are all back, unchanged.
  - Then, in the same file, a second test:
    - set text to 130% and Compact;
    - resize the window to 900×600;
    - assert `document.documentElement.scrollWidth <= innerWidth` on Today, My tasks (Table view), a project, and Settings;
    - rebind the palette to Ctrl+P, restart, and Ctrl+P opens it.
- [ ] **Step 2: Accessibility scans** in light and dark:
  - Settings with the Features, Today screen, and Shortcuts cards;
  - the Shortcuts card while recording, with a conflict message shown;
  - Today at 130% Compact.
- [ ] **Step 3: Run** `npm run test:e2e` — Expected: all pass (33 workflows plus scans). Run it a second time — Expected: all pass.
- [ ] **Step 4: Docs.**
  - **ADR-0027:** the registry, the off-means-hidden rule, activity still recording, the Trash exception, everything on by default, the reserved shortcut list, and the section IDs.
  - **CHANGELOG** and a STATUS entry with the verification results.
  - **Screenshots:** take them in light and dark at 1280×800, plus 900×600 at 130%. Review them and fix what they show.
- [ ] **Step 5: Final checks** — `npm run check` and `npm audit --omit=dev`. Expected: clean, 0 vulnerabilities.
- [ ] **Step 6: Commit** — `feat: feature preferences and personalisation (1.0 stage 1, ADR-0027)`
