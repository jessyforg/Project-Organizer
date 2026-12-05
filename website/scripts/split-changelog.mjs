// Turns the repo's CHANGELOG.md into one Markdown file per release, so Astro's content collection can render them.
// Runs before dev/build (see package.json), so the site can never drift from the real changelog.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

// "## 0.9.0 — Title (2026-10-24, note)". Headings that don't match (no date, no em dash) are skipped.
const HEADING = /^## (\S+) — (.+?) \((\d{4}-\d{2}-\d{2})[^)]*\)\s*$/;

// Links like (docs/x.md) would 404 on the website, so point them at the file on GitHub.
// Left alone: anything with a scheme (https:, mailto:), #anchors, and /absolute paths.
function rewriteLinks(body, repoUrl) {
  return body.replace(/\]\(([^)\s]+)\)/g, (match, target) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#') || target.startsWith('/')) {
      return match;
    }
    return `](${repoUrl}/blob/main/${target.replace(/^\.\//, '')})`;
  });
}

/** Pure function: Markdown in, entries out (newest first, the order of the file). */
export function parseChangelog(markdown, repoUrl) {
  const entries = [];
  // The lookahead split keeps each "## " line at the start of its chunk; text before the first one is chunk 0.
  for (const chunk of markdown.split(/^(?=## )/m)) {
    const newline = chunk.indexOf('\n');
    const heading = (newline === -1 ? chunk : chunk.slice(0, newline)).trimEnd();
    const match = HEADING.exec(heading);
    if (!match) continue;
    const body = newline === -1 ? '' : chunk.slice(newline + 1).trim();
    entries.push({
      version: match[1],
      title: match[2],
      date: match[3],
      body: rewriteLinks(body, repoUrl),
    });
  }
  return entries;
}

// Only when run directly (not when the tests import this file).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repoUrl = 'https://github.com/jessyforg/Project-Organizer';
  const source = fileURLToPath(new URL('../../CHANGELOG.md', import.meta.url));
  const outDir = new URL('../src/content/changelog/', import.meta.url);

  const entries = parseChangelog(readFileSync(source, 'utf8'), repoUrl);
  // A format drift (e.g. a renamed heading style) must fail the build, not ship an empty changelog.
  if (entries.length === 0) {
    throw new Error('split-changelog: no entries parsed from CHANGELOG.md; did the heading format change?');
  }
  // Clear first so a removed release doesn't linger as a stale page.
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  for (const e of entries) {
    // JSON.stringify gives safe quoted YAML strings (titles can contain colons or quotes).
    const front = `---\nversion: ${JSON.stringify(e.version)}\ntitle: ${JSON.stringify(e.title)}\ndate: ${e.date}\n---\n\n`;
    writeFileSync(new URL(`${e.version}.md`, outDir), front + e.body + '\n');
  }
  console.log(`split-changelog: wrote ${entries.length} entries`);
}
