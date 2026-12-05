// Tests for parseChangelog: the rules for turning CHANGELOG.md into site entries.
import { describe, it, expect } from 'vitest';
import { parseChangelog } from './split-changelog.mjs';

const REPO = 'https://github.com/jessyforg/Project-Organizer';

describe('parseChangelog', () => {
  it('parses version, title and date', () => {
    const md = '## 0.9.0 — Milestones and more (2026-10-24, not yet publicly released)\n\n- A\n';
    expect(parseChangelog(md, REPO)).toEqual([
      { version: '0.9.0', title: 'Milestones and more', date: '2026-10-24', body: '- A' },
    ]);
  });

  it('skips entries without a date', () => {
    const md =
      '## 1.0.0 — Everything left (unreleased, in progress)\n\n- X\n\n## 0.9.0 — Real (2026-10-24)\n\n- A\n';
    const result = parseChangelog(md, REPO);
    expect(result.map((e) => e.version)).toEqual(['0.9.0']);
  });

  it('skips a heading with the em dash missing instead of crashing', () => {
    const md = '## 0.8.0 Broken heading (2026-10-23)\n\n- X\n\n## 0.7.0 — Fine (2026-10-22)\n\n- Y\n';
    expect(parseChangelog(md, REPO).map((e) => e.version)).toEqual(['0.7.0']);
  });

  it('ignores text before the first heading', () => {
    const md = '# Changelog\n\nIntro text\n\n## 0.1.0 — MVP (2026-10-17)\n\n- A\n';
    const result = parseChangelog(md, REPO);
    expect(result).toHaveLength(1);
    expect(result[0].body).toBe('- A');
  });

  it('rewrites repo-relative links', () => {
    const md =
      '## 0.1.0 — MVP (2026-10-17)\n\n[ADR-0029](docs/DECISIONS/0029-x.md) [web](https://example.com/a) [top](#anchor)\n';
    expect(parseChangelog(md, REPO)[0].body).toBe(
      `[ADR-0029](${REPO}/blob/main/docs/DECISIONS/0029-x.md) [web](https://example.com/a) [top](#anchor)`,
    );
  });

  it('keeps ### subheadings in the body', () => {
    const md = '## 0.1.0 — MVP (2026-10-17)\n\n### Added\n\n- A\n';
    expect(parseChangelog(md, REPO)[0].body).toBe('### Added\n\n- A');
  });
});
