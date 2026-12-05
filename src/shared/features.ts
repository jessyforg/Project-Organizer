import { z } from 'zod';

export const FEATURE_GROUPS = ['Planning', 'Notes', 'Tracking', 'Organisation'] as const;
export type FeatureGroup = (typeof FEATURE_GROUPS)[number];

/**
 * Features a profile can switch off (ADR-0027). Off means hidden, never deleted: the data
 * stays in the database, backups, exports, and the trash. The core (projects, tasks, Today,
 * My tasks, search, trash, settings, backups) is always on and is not listed.
 */
export const FEATURES = [
  {
    id: 'notes',
    group: 'Notes',
    label: 'Notes',
    description: 'Markdown documents with links, mentions, and attachments',
  },
  {
    id: 'board',
    group: 'Planning',
    label: 'Board view',
    description: 'Move tasks between status columns',
  },
  {
    id: 'calendar',
    group: 'Planning',
    label: 'Calendar',
    description: 'Due dates and milestones by day, week, and month',
  },
  {
    id: 'milestones',
    group: 'Planning',
    label: 'Milestones',
    description: 'Target dates with progress',
  },
  {
    id: 'recurrence',
    group: 'Planning',
    label: 'Recurring tasks',
    description: 'Repeat tasks on a schedule or after completion',
  },
  {
    id: 'reminders',
    group: 'Planning',
    label: 'Reminders and notifications',
    description: 'Reminders before due dates, in Windows and in Katha',
  },
  {
    id: 'activity',
    group: 'Tracking',
    label: 'Activity',
    description: 'A history of every change (still recorded while off)',
  },
  {
    id: 'customFields',
    group: 'Organisation',
    label: 'Custom fields',
    description: 'Your own fields on tasks',
  },
  {
    id: 'templates',
    group: 'Organisation',
    label: 'Templates',
    description: 'Start projects from a template',
  },
  {
    id: 'looks',
    group: 'Organisation',
    label: 'Favourites, icons, and covers',
    description: 'Star items and decorate projects and notes',
  },
] as const satisfies readonly {
  id: string;
  group: FeatureGroup;
  label: string;
  description: string;
}[];

export type FeatureId = (typeof FEATURES)[number]['id'];
export type FeatureSwitches = { [K in FeatureId]?: boolean | undefined };
/** How many items of its own each feature keeps, for "kept while off". */
export type FeatureUsage = Partial<Record<FeatureId, number>>;

export const FEATURE_IDS = FEATURES.map((f) => f.id) as [FeatureId, ...FeatureId[]];

/** Unknown IDs (from another version) are dropped; a missing ID means on. */
export const featureSwitchesSchema = z.object(
  Object.fromEntries(FEATURE_IDS.map((id) => [id, z.boolean().optional()])) as Record<
    FeatureId,
    z.ZodOptional<z.ZodBoolean>
  >,
);

export function isFeatureOn(switches: FeatureSwitches, id: FeatureId): boolean {
  return switches[id] !== false;
}

export function featureLabel(id: FeatureId): string {
  return FEATURES.find((f) => f.id === id)?.label ?? id;
}
