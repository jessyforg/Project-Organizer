# Katha Website Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static Astro website for Katha (Home, Download, Changelog, Docs, FAQ, Privacy) in `website/`, deployed on Vercel and rebuilt whenever a GitHub Release is published.

**Architecture:** A separate npm package in `website/`. Astro renders every page to static HTML at build time. Two pure, unit-tested modules do the logic: `split-changelog.mjs` turns `../CHANGELOG.md` into one content file per version, and `lib/release.ts` turns a GitHub API response into a `Release | null`. Everything else is layouts, components and Markdown content, styled with Tailwind.

**Tech Stack:** Astro 7.4, Tailwind CSS 4.3 (via `@tailwindcss/vite`), TypeScript, Vitest 5 for unit tests, `@astrojs/check` for type checks, Fontsource Atkinson Hyperlegible Next.

**Spec:** `docs/superpowers/specs/2026-12-05-katha-website-design.md`

## Global Constraints

- Branch `feature/website` off `main`. `main`'s `CHANGELOG.md` starts at 0.9.0, which is what the site shows.
- Everything lives in `website/`, with its own `package.json` and `package-lock.json`. No changes to the app's dependencies.
- Node `>=22.23.4` (Astro 7's floor), pinned in `website/package.json` `engines`.
- Exact dependency versions (no `^`), as in the app's `package.json`.
- Static output, no Vercel adapter. `site: 'https://katha.vercel.app'` in `astro.config.mjs` (change it when the real name is known).
- **Check Astro 7 APIs against docs.astro.build before writing them** (content collections in `src/content.config.ts` with the `glob()` loader, `astro:assets` `<Image>`, `render()`). The training-data version of these APIs may be out of date.
- Windows x64 is the only platform. Never offer a macOS or Linux download.
- Repo: `jessyforg/Project-Organizer`. Developer: Jester Perez, GitHub `https://github.com/jessyforg`.
- Copy: plain, sentence case, no claims beyond the README and `CHANGELOG.md`.
- Brand: link/focus blue `#3566c8` (dark `#6f98e8`), amber `#e39a2d` (dark `#f0a948`) only in small accents. Primary buttons ink-black (`#16181d`, light text), reversed in dark mode. Font Atkinson Hyperlegible Next. Pill buttons, rounded white sheets on a tinted canvas. No gradients or illustrations.
- Accessibility: skip link, landmarks, one `h1` per page, visible focus, contrast ≥ 4.5:1, usable at 320 px width.
- Every file starts with a short comment saying what it is for. Comments explain *why*, for a junior reader.
- No secrets in code or logs. `VERCEL_DEPLOY_HOOK` is only read through `env` in the workflow. `GITHUB_TOKEN` is optional and never printed.
- No commit trailers crediting Claude (user's global rule).

## Review Focus

1. **The GitHub API fails, is rate-limited, or there is no release** (the current state): the build still succeeds and shows "Coming soon". Pinned by `pickRelease` tests (Task 3) and a `fetchLatestRelease` test that mocks a rejected `fetch`.
2. **A release with no `.exe` asset** (for example, only source archives): treated as no release, not a broken button. Test in Task 3.
3. **A changelog heading without a date** (`1.0.0 … (unreleased, in progress)`), or with an em dash missing: skipped, not a crash. Tests in Task 2.
4. **Repo-relative links in changelog entries** (`docs/DECISIONS/0029-….md`, `CHANGELOG.md`) would 404 on the site: rewritten to GitHub `blob/main` URLs. Test in Task 2.
5. **Visitors without JavaScript, or browsers without `userAgentData`** (Firefox, Safari): the Download page still shows the Windows button, and detection falls back to `navigator.userAgent`. `detectOs` tests in Task 3.

---

### Task 1: Scaffold, shared layout, navbar, footer

**Files:**
- Create: `website/package.json`, `website/astro.config.mjs`, `website/tsconfig.json`, `website/.gitignore`, `website/vitest.config.ts`
- Create: `website/src/styles/global.css`
- Create: `website/src/site.ts` (site-wide constants)
- Create: `website/src/layouts/BaseLayout.astro`, `website/src/components/Navbar.astro`, `website/src/components/Footer.astro`
- Create: `website/src/pages/index.astro` (placeholder `h1`, replaced in Task 4)
- Create: `website/public/favicon.svg` (copy of `brand/katha-tile.svg`), `website/public/katha-mark.svg`, `website/public/katha-mark-dark.svg`
- Modify: `eslint.config.mjs` (add `'website/'` to `ignores`), `.prettierignore` (add `website/`)

**Interfaces:**
- Produces: `BaseLayout` props `{ title: string; description: string }`, with a default `<slot />` inside `<main id="main">`.
- Produces: `src/site.ts` exports `SITE = { name: 'Katha', repo: 'jessyforg/Project-Organizer', repoUrl: string, releasesUrl: string, issuesUrl: string }` and `NAV_LINKS: { href: string; label: string }[]` (Features `/#features`, Docs `/docs`, Changelog `/changelog`, FAQ `/faq`). The navbar's Download button is separate.
- Produces: Tailwind theme tokens in `global.css` via `@theme`: `--color-canvas`, `--color-sheet`, `--color-ink`, `--color-muted`, `--color-accent`, `--color-amber`, `--font-sans`. Dark values under `@media (prefers-color-scheme: dark)`.

- [ ] **Step 1:** `git switch main; git switch -c feature/website`.
- [ ] **Step 2:** Create `website/package.json` with scripts `dev`, `build` (`astro build`), `preview`, `check` (`astro check`), `test` (`vitest run`), and `predev`/`prebuild` (filled in Task 2, leave them out for now). Install exact versions: `astro@7.4.14`, `tailwindcss@4.3.5`, `@tailwindcss/vite@4.3.5`, `@fontsource/atkinson-hyperlegible-next@5.3.0`. Dev: `@astrojs/check@0.9.12`, `typescript` (same version as the root `package.json`), `vitest@5.1.2`. `.gitignore`: `node_modules/`, `dist/`, `.astro/`, `src/content/changelog/`.
- [ ] **Step 3:** `astro.config.mjs` sets `site` and adds the Tailwind Vite plugin. `tsconfig.json` extends `astro/tsconfigs/strict`.
- [ ] **Step 4:** Build `BaseLayout`: `<html lang="en">`, title `"{title} · Katha"`, meta description, favicon, a skip link to `#main`, Navbar, `<main id="main">`, Footer. Import `global.css` and the Fontsource weights 400 and 700.
- [ ] **Step 5:** Build `Navbar`: the mark plus "Katha" linking home, `NAV_LINKS`, and an ink "Download" pill linking `/download`. Under 768 px, a `<button aria-expanded aria-controls="mobile-menu">` toggles the links using a small inline script. Mark the current page with `aria-current="page"` (compare against `Astro.url.pathname`).
- [ ] **Step 6:** Build `Footer`: the mark, links (Download, Docs, Changelog, FAQ, Privacy, GitHub), "MIT licence", and "Made by Jester Perez" linking to `https://github.com/jessyforg`.
- [ ] **Step 7:** Verify. In `website/`, run `npm run build` and `npm run check`. Expected: both exit 0 and `dist/index.html` exists. From the repo root, `npm run lint` and `npm run format:check` still pass.
- [ ] **Step 8:** Commit: `feat(website): scaffold Astro site with shared layout, navbar, and footer`.

### Task 2: Changelog from CHANGELOG.md

**Files:**
- Create: `website/scripts/split-changelog.mjs`, `website/scripts/split-changelog.test.mjs`
- Create: `website/src/content.config.ts`
- Create: `website/src/pages/changelog/index.astro`
- Modify: `website/package.json` (`"predev"` and `"prebuild": "node scripts/split-changelog.mjs"`)

**Interfaces:**
- Produces: `parseChangelog(markdown: string, repoUrl: string): { version: string; title: string; date: string; body: string }[]` (exported, pure, newest first, same order as the file).
- Produces: running the script as `main` writes `src/content/changelog/<version>.md` with frontmatter `version`, `title`, `date`, after first clearing that folder.
- Produces: the `changelog` collection with schema `{ version: z.string(), title: z.string(), date: z.coerce.date() }`, and the `docs` collection (used in Task 5) with schema `{ title: z.string(), description: z.string(), order: z.number() }`, loading from `src/content/docs`.

- [ ] **Step 1: Write the failing tests** in `split-changelog.test.mjs`:
  - `parses version, title and date`: given `## 0.9.0 — Milestones and more (2026-10-24, not yet publicly released)\n\n- A\n`, it returns `[{ version: '0.9.0', title: 'Milestones and more', date: '2026-10-24', body: '- A' }]`.
  - `skips entries without a date`: a `## 1.0.0 — Everything left (unreleased, in progress)` section is not returned. The dated section after it is.
  - `ignores text before the first heading`: the `# Changelog` line is not part of any entry.
  - `rewrites repo-relative links`: `[ADR-0029](docs/DECISIONS/0029-x.md)` becomes `[ADR-0029](https://github.com/jessyforg/Project-Organizer/blob/main/docs/DECISIONS/0029-x.md)`. `https://…` and `#anchor` links are left alone.
  - `keeps ### subheadings in the body`.
- [ ] **Step 2:** `npm test`. Expected: FAIL (module not found).
- [ ] **Step 3:** Implement `parseChangelog`. Split on lines starting with `## `. Match the heading with `/^## (\S+) — (.+?) \((\d{4}-\d{2}-\d{2})[^)]*\)\s*$/`. Rewrite links matching `](` followed by a path that has no scheme and doesn't start with `#` or `/`. The `main` block reads `../CHANGELOG.md`, so it only runs when the file is executed directly (compare `import.meta.url` with `process.argv[1]` via `pathToFileURL`).
- [ ] **Step 4:** `npm test`. Expected: PASS.
- [ ] **Step 5:** Add the `predev`/`prebuild` scripts and `content.config.ts`. Build `changelog/index.astro`: entries sorted by date descending. Each is a `<section id="v0-9-0">` (dots become dashes) with an `h2` reading "0.9.0 — title", a `<time>`, and the rendered body. Write our own small prose styles in `global.css`, without the `@tailwindcss/typography` plugin, to save a dependency: (a `.prose` class for headings, lists, links and code), reused by docs.
- [ ] **Step 6:** `npm run build`. Expected: exit 0, and `dist/changelog/index.html` contains `0.9.0` and `0.1.0`, but not `1.0.0`.
- [ ] **Step 7:** Commit: `feat(website): changelog page generated from CHANGELOG.md`.

### Task 3: Latest release and the Download page

**Files:**
- Create: `website/src/lib/release.ts`, `website/src/lib/release.test.ts`
- Create: `website/src/lib/os.ts`, `website/src/lib/os.test.ts`
- Create: `website/src/components/DownloadButton.astro`
- Create: `website/src/pages/download.astro`

**Interfaces:**
- Produces: `type Release = { version: string; date: Date; sizeBytes: number; downloadUrl: string; fileName: string; pageUrl: string }`.
- Produces: `pickRelease(json: unknown): Release | null`. Reads GitHub's `tag_name` (strips a leading `v`), `published_at`, `html_url`, and the first `assets[]` item whose `name` ends with `.exe` (case-insensitive), using `size` and `browser_download_url`. Returns `null` for anything malformed or with no `.exe`.
- Produces: `fetchLatestRelease(repo: string): Promise<Release | null>`. GETs `https://api.github.com/repos/${repo}/releases/latest` with `Accept: application/vnd.github+json`, plus `Authorization: Bearer ${process.env.GITHUB_TOKEN}` only if it is set. Any non-OK status or thrown error → `console.warn` (no token in the message) → `null`.
- Produces: `formatBytes(n: number): string` → `"98.4 MB"` (MB with one decimal, base 1024×1024).
- Produces: `detectOs(platform: string | undefined, userAgent: string): 'windows' | 'mac' | 'linux' | 'other'`. Uses `platform` first, then `userAgent`. Android counts as `'other'`, not linux. iPhone/iPad count as `'other'`.
- Produces: `DownloadButton` props `{ release: Release | null; size?: 'lg' | 'md' }`. With a release: an ink pill reading "Download for Windows", with a sub-line "v{version} · {formatBytes}". Without one: a disabled-looking note, "Coming soon", plus a link "Watch releases on GitHub" to `SITE.releasesUrl`.

- [ ] **Step 1: Write the failing tests:**
  - `pickRelease` returns `{ version: '1.0.0', sizeBytes: 103179264, fileName: 'Katha Setup 1.0.0.exe', … }` for a fixture with `tag_name: 'v1.0.0'` and assets `[source.zip, 'Katha Setup 1.0.0.exe', 'latest.yml']`.
  - `pickRelease` returns `null` for: `{ message: 'Not Found' }`, `null`, and a release whose assets have no `.exe`.
  - `fetchLatestRelease` returns `null` when `fetch` (stubbed with `vi.stubGlobal`) rejects, and when it resolves `{ ok: false, status: 404 }`.
  - `formatBytes(103179264) === '98.4 MB'`.
  - `detectOs('Windows', '') === 'windows'`; `detectOs(undefined, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)…') === 'mac'`; `detectOs(undefined, '… X11; Linux x86_64 …') === 'linux'`; `detectOs(undefined, '… Linux; Android 14 …') === 'other'`; `detectOs(undefined, '… iPhone …') === 'other'`.
- [ ] **Step 2:** `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement `release.ts` and `os.ts` to the signatures above.
- [ ] **Step 4:** `npm test`. Expected: PASS.
- [ ] **Step 5:** Build `download.astro`. In frontmatter, call `const release = await fetchLatestRelease(SITE.repo)`. Sections:
  - **Hero:** `h1` "Download Katha", `DownloadButton size="lg"`, and with a release, "Released {date formatted en-GB long}" plus a link to its notes (`pageUrl`).
  - **OS notice:** `<p id="os-notice" hidden>` "Katha is for Windows only for now. You can still download it for a Windows PC." An inline `<script>` imports `detectOs` and un-hides the notice for `mac`/`linux`/`other`.
  - **Other platforms:** macOS and Linux listed as "Not available yet", with a link to `SITE.issuesUrl`.
  - **System requirements:** Windows 10 or 11, 64-bit (x64); about 300 MB of disk space; no administrator rights (installs for the current user); no internet connection needed.
  - **"Windows protected your PC"** (`h2` with `id="smartscreen"`, linked from the FAQ): why it appears (the installer is not code-signed, which costs money every year; the source is open on GitHub), then the numbered steps: **More info**, then **Run anyway**.
- [ ] **Step 6:** `npm run build`. Expected: exit 0 with the "Coming soon" state, since there's no release yet. Then run `npm run build` again with a temporary local fixture. Simplest way: comment out the fetch and pass `pickRelease(fixture)`, then revert. Expected: the button links to the `.exe` and shows "98.4 MB".
- [ ] **Step 7:** Commit: `feat(website): download page with latest GitHub release and OS notice`.

### Task 4: Home page

**Files:**
- Create: `website/src/assets/screenshots/` (copy all 10 of `docs/screenshots/portfolio/*.png`)
- Create: `website/src/components/Screenshot.astro`, `website/src/components/FeatureCard.astro`, `website/src/components/Section.astro`
- Create: `website/src/components/icons/` only if needed; inline SVG in `FeatureCard` is fine
- Modify: `website/src/pages/index.astro`

**Interfaces:**
- Consumes: `fetchLatestRelease`, `DownloadButton` (Task 3), `BaseLayout`, `SITE` (Task 1).
- Produces: `Screenshot` props `{ light: ImageMetadata; dark?: ImageMetadata; alt: string; eager?: boolean }`. Renders a simple window frame. When `dark` is given, uses `<picture>` with a `prefers-color-scheme: dark` source. Uses `astro:assets` for optimised `webp`.
- Produces: `Section` props `{ id?: string; title: string; intro?: string }` plus a slot, giving the same vertical rhythm and `h2` styling everywhere.

- [ ] **Step 1:** Hero. `h1` "Your projects, tasks, and notes, on your computer." Sub-line "Katha is a free project organiser for Windows. No account, no subscription, and it works offline." `DownloadButton size="lg"`, a secondary link "Read the docs", and `Screenshot` of `01-today-light` / `06-today-dark` with `eager`.
- [ ] **Step 2:** Problem section (`id="problem"`): 2–3 sentences. Most project tools live in the cloud: they want an account and a subscription, and they keep your plans on someone else's server. Katha keeps everything in a file on your own PC.
- [ ] **Step 3:** Features (`id="features"`): six `FeatureCard`s, each with a title and one sentence, drawn from the README features list: projects and tasks; notes; board and calendar; today dashboard and command palette; backups and trash; themes and keyboard shortcuts. Leave out reminders, which are 1.0 and not released yet.
- [ ] **Step 4:** How it works: an ordered list of 3 steps. Download and install, with no admin rights. Create a profile, which is a separate file per profile. Organise.
- [ ] **Step 5:** Screenshots: Board (`07`), Calendar (`08`), Note (`05`), Task details (`04`), Command palette (`09`) in a responsive grid. Each has a `<figure>` with a `<figcaption>`. Lazy-loaded.
- [ ] **Step 6:** Built with: Electron, React, TypeScript, SQLite (`better-sqlite3-multiple-ciphers`), TipTap, Zod, Vitest and Playwright. Each gets one line on why, taken from the ADRs (`docs/DECISIONS/0001`, `0003`, `0012`). End with a link "Read the source on GitHub" → `SITE.repoUrl`.
- [ ] **Step 7:** About the developer: "Jester Perez", the line "IT graduate who designed and built Katha, from the database to the installer.", and links from a `DEVELOPER_LINKS` array in `site.ts` (for now only GitHub; a comment says to add more there).
- [ ] **Step 8:** Verify. Run `npm run build` (exit 0, and `dist/_astro/*.webp` exist), then open `npm run preview` in a browser at 375 px and 1280 px wide, in light and dark: no horizontal scroll, and the screenshots swap with the theme.
- [ ] **Step 9:** Commit: `feat(website): home page`.

### Task 5: Docs

**Files:**
- Create: `website/src/layouts/DocsLayout.astro`
- Create: `website/src/pages/docs/index.astro`, `website/src/pages/docs/[...slug].astro`
- Create in `website/src/content/docs/`: `getting-started.md` (order 1), `projects-and-tasks.md` (2), `notes.md` (3), `board-and-calendar.md` (4), `backups-and-your-data.md` (5), `updating-katha.md` (6)

**Interfaces:**
- Consumes: the `docs` collection (Task 2), `BaseLayout`, the `.prose` styles.
- Produces: `DocsLayout` props `{ title: string; description: string; currentSlug?: string }`. A sidebar on desktop and a `<details>` "On this page" on mobile, listing every doc sorted by `order`, with `aria-current` on the current one.

The spec lists 7 guides, including "Reminders and notifications". That feature isn't on `main` or in any release, and the spec says to leave unreleased features out, so this plan writes 6. Add the reminders guide when 1.0 ships.

- [ ] **Step 1:** Write the six guides from the README sections (Installing, Updating, Where your data lives, If something goes wrong) and the 0.1–0.9 changelog entries, in the app's own words and UI labels. Each is 150–400 words, with `##` subheadings.
- [ ] **Step 2:** Build the layout, the index page (cards with title and description, sorted by `order`), and `[...slug].astro` using `getStaticPaths` over the collection.
- [ ] **Step 3:** `npm run build`. Expected: exit 0, plus 6 files under `dist/docs/*/index.html`.
- [ ] **Step 4:** Commit: `feat(website): docs`.

### Task 6: FAQ and Privacy Policy

**Files:**
- Create: `website/src/pages/faq.astro`, `website/src/pages/privacy.astro`

- [ ] **Step 1:** FAQ as `<details>`/`<summary>` items. Questions:
  - Is it free? (yes, MIT)
  - Where is my data stored? (`%APPDATA%\Katha`, one file per profile)
  - Does it need the internet? (no, never connects)
  - Is my data encrypted? (backups with a password; live data not, per README)
  - Mac or Linux? (not yet)
  - Why does Windows warn me? (unsigned, link to `/download#smartscreen`)
  - How do I update? (link to the docs)
  - Is it open source? (yes, link to the repo)
- [ ] **Step 2:** Privacy Policy, with a "Last updated 5 December 2026" line.
  - **The app:** collects nothing, has no accounts, never connects to the internet, and keeps logs that hold no task, note or profile content.
  - **This website:** hosted by Vercel, which keeps standard server logs (IP address, browser) for security and operations, with a link to Vercel's privacy policy. No cookies, no analytics, no tracking.
  - **GitHub:** downloads come from GitHub, which has its own policy.
  - **Contact:** GitHub issues.
  - Include no legal-advice disclaimer in the page, but tell the user in the handover that it is not reviewed by a lawyer.
- [ ] **Step 3:** `npm run build`. Expected: exit 0.
- [ ] **Step 4:** Commit: `feat(website): FAQ and privacy policy`.

### Task 7: Deploy workflow and website README

**Files:**
- Create: `.github/workflows/deploy-website.yml` (exactly as in the spec's "Deploy workflow" section, plus `name: Deploy website` and `permissions: {}`)
- Create: `website/README.md`

- [ ] **Step 1:** Write the workflow. Add a comment at the top saying what it does and where the secret comes from.
- [ ] **Step 2:** Write `website/README.md`:
  - **Project structure:** a tree with one line per folder and file.
  - **Run it:** `npm ci`, `npm run dev`, `npm test`, `npm run build`.
  - **How the Download page gets the version.**
  - **How the changelog is generated.**
  - **Vercel setup, once:** import the repo, set Root Directory `website`, keep "Include files outside the Root Directory" on, and optionally set `GITHUB_TOKEN`. Create a Deploy Hook (Settings → Git → Deploy Hooks) and save it as the repo secret `VERCEL_DEPLOY_HOOK`.
- [ ] **Step 3:** Validate the YAML: `npx --yes js-yaml .github/workflows/deploy-website.yml`. Expected: it prints the parsed JSON with `on.release.types` = `["published"]`. Whether the hook actually fires can only be checked after a push and a real release; report that as unverified.
- [ ] **Step 4:** Commit: `ci: redeploy website when a release is published`.

### Task 8: Verification

- [ ] **Step 1:** In `website/`, run `npm test`, `npm run check` and `npm run build`. All exit 0. At the root, run `npm run lint` and `npm run format:check`. Both pass.
- [ ] **Step 2:** Run `npm run preview`. Using the playwright-cli skill, visit every page at 375 px and 1280 px wide, in light and dark. Check:
  - no horizontal scroll;
  - the mobile menu opens and closes with the keyboard;
  - the skip link works;
  - Tab order is sensible.
- [ ] **Step 3:** Run an axe scan (`@axe-core/playwright`, already a root dev dependency) on all pages. Expected: 0 serious or critical violations.
- [ ] **Step 4:** Fix anything found, re-run, and commit `fix(website): …` as needed.
