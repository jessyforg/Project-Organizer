# ADR-0031: Sheets on a canvas, and ink-black main actions

- Status: Approved (product owner, 2026-12-05: "keep it minimalist but modern looking", from a reference with floating panels and black actions; keep Atkinson Hyperlegible Next)
- Date: 2026-12-05
- Refines [ADR-0011](0011-interface-refresh.md) and [ADR-0015](0015-notes-views-archive-colours-menus.md). Features, layouts, and markup are unchanged; only styles and colour tokens changed.

## Decisions

- **Canvas and sheets:** the window background (`--bg`) is a tinted canvas. The sidebar sits on it with no border, and the page and the task details are separate sheets (`--radius-sheet`, 20 px; `--shadow-sheet`, a faint outline in dark mode). Panels inside a sheet have an outline and no shadow, so only sheets float.
- **Main actions:** `.btn--primary`, selected filter chips, the logo tile, and the profile avatar use `--primary` (ink-black in light, near-white in dark) with `--primary-ink`. These are the same for every primary colour. The primary colour (ADR-0015) still marks the selected row, focus rings, links, checkboxes, and today on the calendar.
- **Shape:** buttons, search fields, inline selects, chips, and segmented controls are pills; other fields have a 10 px radius, panels 16 px, and dialogs 20 px.
- **Type:** Atkinson Hyperlegible Next stays (ADR-0008); page titles are 28 px at weight 600 with tighter tracking. Small labels are in sentence case instead of capitals.
- **Surface tones:** the cool, neutral, and warm palettes were redrawn for a canvas behind white (or dark) sheets. A unit test checks that the sheet stands out from the canvas (1.12:1 in light, 1.08:1 in dark) and that `--primary-ink` on `--primary` reaches 4.5:1, alongside the existing text contrast checks.
- **The formatting bubble** (ADR-0017) is kept within the note's text, so it never covers the editor's toolbar. On a first line it now appears below the selection instead of above it. The accessibility scan found the overlap once the new spacing moved the text.
- **Scrollbars** are thin, so they fit inside the rounded sheets.

## Consequences

- The shell has a 12 px margin around the sheets, so content is 12–24 px narrower than before.
- The main button no longer follows the chosen primary colour.
