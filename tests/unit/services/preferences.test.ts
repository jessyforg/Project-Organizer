import { describe, expect, it } from 'vitest';
import { isFeatureOn } from '../../../src/shared/features';
import { setupProfile } from './setup';

const ALL_SECTIONS = [
  { id: 'schedule', hidden: false },
  { id: 'activity', hidden: false },
  { id: 'milestones', hidden: false },
  { id: 'projects', hidden: false },
  { id: 'completed', hidden: false },
];

function store(p: Awaited<ReturnType<typeof setupProfile>>, key: string, json: string) {
  p.db
    .prepare("INSERT INTO settings (key, value_json, updated_at) VALUES (?, ?, 'x')")
    .run(key, json);
}

describe('Preferences', () => {
  it('starts with every feature on and every section shown', async () => {
    const p = await setupProfile();
    const s = p.settings.get();
    expect(s.features).toEqual({});
    expect(s.dashboardSections).toEqual(ALL_SECTIONS);
    expect(s.textScale).toBe(100);
    expect(s.density).toBe('standard');
    expect(s.shortcuts).toEqual({});
    expect(isFeatureOn(s.features, 'notes')).toBe(true);
  });

  it('saves switches and keeps unknown feature IDs out', async () => {
    const p = await setupProfile();
    store(p, 'features', '{"notes":false,"teleport":false}');
    expect(p.settings.get().features).toEqual({ notes: false });
    expect(isFeatureOn(p.settings.get().features, 'notes')).toBe(false);
    expect(p.settings.update({ features: { calendar: false } }).features).toEqual({
      calendar: false,
    });
  });

  it('repairs a damaged section list', async () => {
    const p = await setupProfile();
    store(
      p,
      'dashboardSections',
      '[{"id":"projects","hidden":true},{"id":"projects","hidden":false},{"id":"bogus","hidden":false}]',
    );
    expect(p.settings.get().dashboardSections).toEqual([
      { id: 'projects', hidden: true },
      { id: 'schedule', hidden: false },
      { id: 'activity', hidden: false },
      { id: 'milestones', hidden: false },
      { id: 'completed', hidden: false },
    ]);
  });

  it('falls back for out-of-range text sizes and densities', async () => {
    const p = await setupProfile();
    store(p, 'textScale', '175');
    store(p, 'density', '"tiny"');
    expect(p.settings.get().textScale).toBe(100);
    expect(p.settings.get().density).toBe('standard');
  });

  it('keeps valid shortcut overrides and drops unknown actions', async () => {
    const p = await setupProfile();
    store(p, 'shortcuts', '{"palette":"Ctrl+P","fly":"Ctrl+F"}');
    expect(p.settings.get().shortcuts).toEqual({ palette: 'Ctrl+P' });
  });
});

describe('Feature usage', () => {
  it('counts the live items each feature keeps', async () => {
    const p = await setupProfile();
    const project = p.projects.create({ name: 'Site' });
    const kept = p.notes.create({ title: 'Kept' });
    const gone = p.notes.create({ title: 'Gone' });
    p.trash.trashNote(gone.id);
    p.milestones.create({ projectId: project.id, name: 'Launch' });
    p.favourites.set({ kind: 'note', id: kept.id, starred: true });
    const usage = p.features.usage();
    expect(usage).toMatchObject({
      notes: 1,
      milestones: 1,
      looks: 1,
      customFields: 0,
      templates: 0,
    });
    expect(usage.activity).toBeGreaterThan(0);
    expect(usage).not.toHaveProperty('board');
    expect(usage).not.toHaveProperty('calendar');
  });
});
