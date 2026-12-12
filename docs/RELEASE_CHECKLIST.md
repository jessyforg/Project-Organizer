# Release Checklist — 1.0.0

Each item is marked **pass**, **fail**, **not tested**, or **not done**, with the evidence. Checks were re-run on the released 1.0.0 code on 2026-12-08 (Windows 11 Pro x64, Electron 44.10.1, Node.js 24) unless the evidence names another date. The results for the 0.1.0 MVP are kept [below](#history-010-mvp).

## Quality checks

| Check | Result | Evidence |
|---|---|---|
| Typecheck and lint | **pass** | `npm run typecheck`, `npm run lint` (2026-12-08) |
| Formatting | **pass** | `prettier --check` is clean for every tracked file (2026-12-08) |
| Unit, persistence, and component tests | **pass** | 840 of 840 in 84 files (`npm test`, 2026-12-08) |
| End-to-end tests (all 33 workflows in [TESTING.md](TESTING.md#5-end-to-end-workflows), launch, everyday fixes) | **pass** | 43 of 43 (`npm run test:e2e`, 2026-12-08) |
| Accessibility scan (axe-core, WCAG 2.2 A/AA), light and dark | **pass** | 0 violations; part of the end-to-end run above (`tests/e2e/accessibility.spec.ts`), including the 1.0 screens: Settings → Features, the Repeat dialog, the bell and notification centre, task details with reminders |
| Upgrade from every earlier data format | **pass** | Committed fixture databases for app v1 and profile v1–v12 (`tests/fixtures/`) upgrade to schema v13 in the unit suite |
| Keyboard operation | **pass** (automated paths) / **not tested** (full manual pass) | Shortcuts, rebinding, and Enter/Escape flows are exercised end to end; no full manual keyboard pass |
| Screen reader (NVDA or Narrator) | **not tested** | See [Still open](#still-open) |
| Performance with 5,000 tasks | **pass** (parts) | Task table renders fewer than 60 rows for 5,000 tasks (`tests/renderer/task-table.test.tsx`); quick switcher under 100 ms (`tests/unit/services/switcher.test.ts`). The full measurement through the UI was last done for 0.1.0 |

## Security

| Check | Result | Evidence |
|---|---|---|
| Production dependency vulnerabilities | **pass** | `npm audit --omit=dev`: 0 (2026-12-08) |
| Electron version | **pass** | 44.10.1, which includes the GHSA-jr5w-w6x2-84p9 fix ([STATUS](STATUS.md), 2026-11-17) |
| Electron hardening and IPC validation | **pass** | Renderer isolation and the narrow bridge are tested end to end in the run above (`tests/e2e/app.spec.ts`); checklist in [SECURITY.md](SECURITY.md#3-electron-hardening-checklist) |
| No network use | **pass** | No telemetry, update checks, or remote content; the Content Security Policy blocks remote origins |
| Third-party licence notices | **pass** | `THIRD_PARTY_NOTICES.txt` is written by every build (`scripts/third-party-notices.ts`) |
| Fuses on the packaged executable | **pass** (1.0.1) | Read back from the 1.0.1 build on 2026-12-12 ([STATUS](STATUS.md)); not read for the 1.0.0 installer |
| Code signing | **not done** | The installer is unsigned, so Windows SmartScreen warns ([ADR-0002](DECISIONS/0002-build-and-packaging.md)) |

## Installer

| Check | Result | Evidence |
|---|---|---|
| Release build | **pass** | `Katha-Setup.exe` is published on the GitHub release `v1.0.0` (download link checked 2026-12-08) |
| Install, launch, and uninstall on this machine | **not tested** for 1.0.0 | Last done for 0.1.0 (below). Removing the "Open at startup" entry on uninstall is also untested ([STATUS](STATUS.md), 2026-12-05) |
| Install on a clean Windows account or VM | **not tested** | See [Still open](#still-open) |

## Still open

These were not done before the 1.0.0 release. They are listed in the README's known limitations.

1. Install and use the app on a clean Windows account or VM.
2. Do a manual keyboard-only and screen-reader pass (NVDA or Narrator).
3. Decide on code signing.
4. Install-test the installer (the 1.0.1 fuses were read back on 2026-12-12).

Done earlier: Electron upgraded to 44.10.1 (2026-11-17); product name and `appId` frozen as Katha, `com.katha.desktop`, MIT licence ([ADR-0025](DECISIONS/0025-name-and-licence.md), 2026-10-26); third-party licence notices shipped (2026-10-26).

## History: 0.1.0 (MVP)

Recorded 2026-10-17 on Windows 11 Home (x64), Electron 44.5.1. The app was then called ProjectForge.

| Gate item | Result | Evidence |
|---|---|---|
| Clean installation and launch | **pass** (same machine, current user) | Silent per-user install (`/S`): exit code 0, Start menu shortcut and uninstall entry created; installed app launched and logged `window.loaded` |
| Uninstall | **pass** | Silent uninstall: exit code 0; program folder, shortcut, and uninstall entry removed; user data folder kept (by design) |
| Repeatable build and package process | **pass** | `npm ci` → `npm run check` → `npm run package` succeeded from a clean copy |
| Backup and restore on a separate profile | **pass** | Encrypted export → test restore → restore as a new profile → contents match (`tests/e2e/backup.spec.ts`) |
| No known critical data-loss or security defects | **pass** | The one critical defect found (rollback during database replacement could delete original data) was fixed and is guarded by a test |
| Tests | **pass** | 211 of 211 unit and component; 9 of 9 end-to-end; 0 accessibility violations |
| Performance with 5,000 tasks + 1,250 subtasks (20 projects) | **pass** | Through the real UI: Today 244 ms, My tasks (500 rows) 153 ms, project page 136 ms, complete a task 103 ms, global search 275 ms; main process 174 MB |
| Fuses | **pass** | RunAsNode, NODE_OPTIONS, CLI inspect, file-protocol privileges disabled; ASAR integrity, OnlyLoadAppFromAsar, cookie encryption enabled |
