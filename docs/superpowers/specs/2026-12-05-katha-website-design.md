# Katha website — design

- Status: Draft, awaiting product owner approval
- Date: 2026-12-05

## Intent

A public website for Katha with two jobs, in this order:

1. **Get people to download Katha.** A visitor should understand what it is and reach a download button within one screen.
2. **Show it in Jester Perez's portfolio.** The site itself (its code, structure, and polish) is part of the portfolio, so the code must be clean, simple, and commented well enough that a junior developer can explain every file.

## Goals

- Pages: Home, Download, Changelog, Docs, FAQ, Privacy Policy.
- The Download page always shows the latest GitHub Release, without hand edits.
- Mobile-responsive, accessible (WCAG 2.2 AA), clean and minimal.
- Every component and config file has short comments explaining what it does and why.

## Non-goals

- macOS or Linux builds. Katha is Windows x64 only (`electron-builder.yml`); the site says so honestly.
- Analytics, cookies, newsletter sign-up, contact forms, a blog, search, or translations.
- A CMS. Content is Markdown files in the repo.

## Anti-goals (failure even if it works)

- A generic "AI landing page" look (gradients, glowing blobs, stock icons in rounded squares).
- A Download button that points to a broken or missing file.
- Claiming features the app does not have, or platforms it does not support.
- Code a junior developer cannot follow: clever abstractions, deep component nesting, or uncommented magic.

## Constraints

- **No GitHub Release exists yet** (`jessyforg/Project-Organizer` has none). The build must succeed without one and show a "coming soon" state.
- **Windows only.** OS detection is used to reassure Windows visitors and inform macOS/Linux visitors, not to choose between installers.
- **The installer is unsigned.** The Download page explains the SmartScreen "More info → Run anyway" step, as the README does.
- **The app never goes online.** The Privacy Policy and copy must stay consistent with that.
- Static output on Vercel, no adapter.

## Approaches considered

| Decision        | Options                                                                                         | Chosen                                                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Where it lives  | A. `website/` folder in this repo · B. separate repo                                            | **A** (product owner). App and site sit together for portfolio viewers; the site reads `CHANGELOG.md` and screenshots directly, no copies. |
| Styling         | A. Astro scoped CSS + `global.css` · B. Tailwind CSS                                            | **B** (product owner). In demand with employers; one consistent utility system.                                                            |
| Changelog source | A. build script splits `CHANGELOG.md` into one file per version · B. split by hand, keep both | **A** (product owner). `CHANGELOG.md` stays the single source of truth.                                                                    |

## Decided by the product owner

- Astro, static output, deployed on Vercel.
- `website/` folder in this repo; Vercel project **Root Directory** = `website`.
- Tailwind CSS.
- Changelog generated from `CHANGELOG.md` at build time, as an Astro content collection (one Markdown file per version).
- Docs as Markdown (a content collection): getting started plus feature guides.
- GitHub Actions workflow: on `release: published`, POST to the Vercel deploy hook stored in the `VERCEL_DEPLOY_HOOK` secret.
- Latest release fetched from the GitHub Releases API at build time.
- Shared layout with Navbar and Footer components.
- Home sections: hero, problem, features, how it works, screenshots, built with, about the developer.
- Download page: OS detection, main button, other-OS info, version / size / date, system requirements, SmartScreen note.

## The design

### Structure

```
website/
  package.json            own dependencies and scripts (separate from the app)
  astro.config.mjs        site URL, Tailwind plugin
  scripts/
    split-changelog.mjs   runs before dev/build: ../CHANGELOG.md → src/content/changelog/*.md
  src/
    content.config.ts     defines the changelog and docs collections (schemas with Zod)
    content/
      changelog/          generated, git-ignored
      docs/               hand-written guides
    lib/
      github.ts           fetches the latest release; returns null if none or on error
    layouts/
      BaseLayout.astro    <html>, <head>, skip link, Navbar, <main>, Footer
      DocsLayout.astro    BaseLayout + docs sidebar
    components/           Navbar, Footer, Screenshot, FeatureCard, DownloadButton, ...
    pages/
      index.astro, download.astro, faq.astro, privacy.astro
      changelog/index.astro
      docs/index.astro, docs/[...slug].astro
    styles/global.css     Tailwind import + brand colour and font tokens
  public/                 favicon, mark, og image
  src/assets/screenshots/ copied from docs/screenshots/portfolio (optimised by astro:assets)
.github/workflows/deploy-website.yml
```

The root `eslint.config.mjs` and `.prettierignore` gain `website/` so the app's checks don't lint the site.

### Latest release (build time)

`lib/github.ts` calls `GET https://api.github.com/repos/jessyforg/Project-Organizer/releases/latest`. It uses an optional `GITHUB_TOKEN` environment variable if present (avoids the 60 requests/hour anonymous limit). It picks the first asset whose name ends in `.exe` and returns `{ version, date, sizeBytes, url, notesUrl }`. On 404, no `.exe` asset, or a network error it returns `null` and logs a warning. The build never fails because of GitHub.

With `null`, the Download page and the Home hero show "Coming soon" with a link to watch the repository's releases.

### OS detection (Download page)

The page is rendered for Windows by default, so it works without JavaScript. A small inline script reads `navigator.userAgentData?.platform`, falling back to `navigator.userAgent`:

- Windows: "Download for Windows" stays the main button.
- macOS or Linux: a notice above the button: "Katha is for Windows only for now. You can still download it for a Windows PC."
- Below: "Other platforms": macOS and Linux listed as "not available", with a link to the GitHub issues to ask for them.

### Changelog

`split-changelog.mjs` reads `../CHANGELOG.md`, splits on `## ` headings of the form `## <version> — <title> (<YYYY-MM-DD>...)`, and writes `src/content/changelog/<version>.md` with frontmatter `{ version, title, date }`. Entries without a date (the in-progress `1.0.0`) are skipped. It runs automatically via `predev` and `prebuild` npm scripts. Links in entries that point at repo files (such as `docs/DECISIONS/...`) are rewritten to GitHub URLs.

The Changelog page lists versions newest first, each with an anchor (`/changelog#v0-9-0`).

### Docs

Hand-written Markdown in `src/content/docs/`, based on the README and changelog:

1. Getting started (install, SmartScreen, first profile)
2. Projects and tasks
3. Notes
4. Board and calendar
5. Reminders and notifications
6. Backups and your data
7. Updating Katha

Frontmatter: `{ title, description, order }`. The sidebar is built from `order`. Docs describe 0.9.0 features plus anything in 1.0 already merged; where a feature isn't released yet, it is left out.

### Home page (text sketch)

```
[mark] Katha        Features  Docs  Changelog  FAQ        [Download]
-------------------------------------------------------------------
  Your projects, tasks, and notes,
  on your computer.                      [ screenshot: Today, light ]
  Free, no account, works offline.
  [Download for Windows]  v0.9.0 · 98 MB
-------------------------------------------------------------------
  The problem        (2–3 sentences: cloud tools want accounts,
                      subscriptions, and your data)
  Features           6 cards: projects & tasks, notes, board & calendar,
                      reminders, backups, themes & shortcuts
  How it works       1 Download → 2 Create a profile → 3 Organise
  Screenshots        tabbed gallery: Today, Board, Calendar, Note,
                      Palette (light and dark)
  Built with         Electron, React, TypeScript, SQLite, TipTap, Zod
                      — one line on why each
  About the developer  Jester Perez, short bio, links
-------------------------------------------------------------------
Footer: mark · Download · Docs · Changelog · FAQ · Privacy · GitHub · MIT
```

### Design direction

Taken from the app's own brand (`brand/README.md`, ADR-0026, ADR-0031) so the site and app feel like one product:

- **Canvas and sheets:** a softly tinted background with content on white rounded sheets, as in the app.
- **Ink-black main action:** primary buttons are black (light in dark mode); the brand blue `#3566c8` marks links and focus; amber `#e39a2d` only in the mark and tiny accents.
- **Type:** Atkinson Hyperlegible Next (self-hosted via Fontsource), sentence case, generous line height.
- **Pill-shaped buttons**, real screenshots in a simple window frame, no illustrations or gradients.
- **Light and dark** follow the visitor's system setting (`prefers-color-scheme`), with screenshots switching to match.
- Motion: none beyond hover/focus transitions; respects `prefers-reduced-motion`.

### Accessibility

Skip link; landmarks (`header`, `nav`, `main`, `footer`); one `h1` per page; visible focus rings; mobile menu as a `<button>` with `aria-expanded` and `aria-controls`; alt text on every screenshot; colour contrast at least 4.5:1; usable at 320 px wide and 200% zoom.

### Deploy workflow

`.github/workflows/deploy-website.yml`:

```yaml
on:
  release:
    types: [published]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - run: curl --fail --silent --show-error -X POST "$HOOK"
        env:
          HOOK: ${{ secrets.VERCEL_DEPLOY_HOOK }}
```

The secret is passed through `env`, never written inline into the command.

Vercel project settings (set once by the owner, documented in `website/README.md`): Root Directory `website`, and "Include files outside the Root Directory" left on (the default), because the build reads `../CHANGELOG.md` and the screenshots. Optional env var `GITHUB_TOKEN`. Normal pushes also deploy through Vercel's own Git integration; the hook only covers releases, which don't change any file.

### Verification

- `npm run build` and `astro check` (type checks) pass in `website/`.
- Build tested both with no release (current state) and with a mocked release object.
- The running site checked in a browser at mobile and desktop widths, light and dark, with an automated axe accessibility scan of every page.

## Builder's calls (made by Claude, open to change)

- Branch `feature/website` off `main`, independent of the 1.0 work.
- npm as package manager (same as the app); Node version from the current Astro requirement, pinned in `package.json` `engines`.
- Exact Astro and Tailwind versions chosen at install time from current docs (Tailwind v4 via its Vite plugin).
- Unreleased changelog entries are skipped.
- Privacy Policy covers the app (collects nothing, never connects to the internet) and the website (hosted on Vercel, which keeps standard server logs; no cookies or analytics). It is plain-language and not legal advice.
- FAQ about 8 questions: cost, data location, offline, Mac/Linux, SmartScreen, updating, backups, open source.

## Open for the product owner

- Links for "About the developer" (GitHub is known: `jessyforg`; others?) and a one-line bio.
- The site's URL: the default `*.vercel.app` name, or a custom domain? (Used for canonical links, sitemap, and social previews; can be changed later.)
