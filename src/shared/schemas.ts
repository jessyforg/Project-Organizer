import { z } from 'zod';
import { APP_LINK_KINDS } from './app-links';
import { parseCover } from './covers';
import { featureSwitchesSchema } from './features';
import { recurrenceRuleSchema } from './recurrence';
import { ICON_VALUES } from './icons';
import { shortcutOverridesSchema } from './shortcuts';
import {
  COLOR_TOKENS,
  PRIORITIES,
  PROJECT_KINDS,
  PROJECT_STATES,
  STATUS_CATEGORIES,
  THEMES,
  ACCENTS,
  ACTIVITY_KINDS,
  CUSTOM_FIELD_TYPES,
  ACTIVITY_RETENTION_DAYS,
  SURFACES,
  DASHBOARD_SECTIONS,
  PROGRESS_RULES,
  TEXT_SCALES,
  DENSITIES,
  DATE_TOO_EARLY,
  MIN_DATE,
} from './domain';

/** Input validation for domain operations. Used at the IPC boundary and by forms. */

export const LIMITS = {
  name: 200,
  title: 500,
  description: 1_000_000,
  searchText: 200,
  listPageSize: 20_000,
  /** Markdown files imported as notes at once (ADR-0014). */
  importFiles: 50,
} as const;

function isRealDate(value: string): boolean {
  const [y, m, d] = value.split('-').map(Number);
  if (y === undefined || m === undefined || d === undefined) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** A calendar date (YYYY-MM-DD) in the user's local calendar; never converted through UTC. */
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine((value) => value >= MIN_DATE, { message: DATE_TOO_EARLY, abort: true })
  .refine(isRealDate, 'This date does not exist.');

const id = z.uuid();
const name = z
  .string()
  .trim()
  .min(1, 'Name is required.')
  .max(LIMITS.name, `Name must be at most ${LIMITS.name} characters.`);
const title = z
  .string()
  .trim()
  .min(1, 'Title is required.')
  .max(LIMITS.title, `Title must be at most ${LIMITS.title} characters.`);
const description = z.string().max(LIMITS.description, 'Description is too long.');
const color = z.enum(COLOR_TOKENS);
const priority = z.enum(PRIORITIES);
const idList = z.array(id).max(1000);

// Folders
export const createFolderSchema = z.strictObject({ name });
export const renameFolderSchema = z.strictObject({ id, name });
export const reorderSchema = z.strictObject({ ids: idList });

// Tags
export const createTagSchema = z.strictObject({ name, color: color.nullable().optional() });
export const updateTagSchema = z.strictObject({
  id,
  name: name.optional(),
  color: color.nullable().optional(),
});
export const setTaskTagsSchema = z.strictObject({ taskId: id, tagIds: idList });
export const setProjectTagsSchema = z.strictObject({ projectId: id, tagIds: idList });

// Projects
export const createProjectSchema = z.strictObject({
  name,
  description: description.nullable().optional(),
  kind: z.enum(PROJECT_KINDS).optional(),
  color: color.nullable().optional(),
  folderId: id.nullable().optional(),
  startDate: isoDateSchema.nullable().optional(),
  targetDate: isoDateSchema.nullable().optional(),
  tagIds: idList.optional(),
});
export const updateProjectSchema = z.strictObject({
  id,
  name: name.optional(),
  description: description.nullable().optional(),
  kind: z.enum(PROJECT_KINDS).optional(),
  color: color.nullable().optional(),
  folderId: id.nullable().optional(),
  startDate: isoDateSchema.nullable().optional(),
  targetDate: isoDateSchema.nullable().optional(),
  progressCancelled: z.enum(PROGRESS_RULES).optional(),
  progressSkipped: z.enum(PROGRESS_RULES).optional(),
});
export const setProjectStateSchema = z.strictObject({ id, status: z.enum(PROJECT_STATES) });

// Workflow statuses
export const addStatusSchema = z.strictObject({
  projectId: id,
  name,
  category: z.enum(STATUS_CATEGORIES),
});
export const renameStatusSchema = z.strictObject({ id, name });
export const reorderStatusesSchema = z.strictObject({ projectId: id, ids: idList });
export const removeStatusSchema = z.strictObject({ id, replacementStatusId: id });

// Tasks
export const createTaskSchema = z.strictObject({
  title,
  projectId: id.optional(),
  parentTaskId: id.optional(),
  statusId: id.optional(),
  description: description.nullable().optional(),
  priority: priority.nullable().optional(),
  startDate: isoDateSchema.nullable().optional(),
  dueDate: isoDateSchema.nullable().optional(),
  tagIds: idList.optional(),
  /** Top-level tasks only (ADR-0020). */
  milestoneId: id.nullable().optional(),
});
export const updateTaskSchema = z.strictObject({
  id,
  title: title.optional(),
  statusId: id.optional(),
  description: description.nullable().optional(),
  priority: priority.nullable().optional(),
  startDate: isoDateSchema.nullable().optional(),
  dueDate: isoDateSchema.nullable().optional(),
  milestoneId: id.nullable().optional(),
});
export const moveTaskSchema = z.strictObject({ id, projectId: id });
/** Places the task before `beforeTaskId` among its siblings, or last when null. */
export const reorderTaskSchema = z.strictObject({ id, beforeTaskId: id.nullable() });
/** A Kanban move: into `statusId`, before `beforeTaskId` (a card in that column) or last. */
export const moveOnBoardSchema = z.strictObject({
  id,
  statusId: id,
  beforeTaskId: id.nullable(),
});

/** Tasks copied together as Markdown, in this order (ADR-0030). */
export const copyTasksSchema = z.strictObject({ ids: z.array(id).min(1).max(LIMITS.listPageSize) });

export const TASK_SORTS = ['priority', 'due', 'created', 'manual', 'updated', 'completed'] as const;
export const DUE_FILTERS = ['overdue', 'today', 'upcoming', 'none'] as const;

export const taskListQuerySchema = z.strictObject({
  projectId: id.optional(),
  /** null = top-level tasks only; an ID = that task's subtasks; omitted = all. */
  parentTaskId: id.nullable().optional(),
  statusIds: idList.optional(),
  statusCategories: z.array(z.enum(STATUS_CATEGORIES)).optional(),
  priorities: z.array(z.union([priority, z.literal('none')])).optional(),
  tagIds: idList.optional(),
  due: z.enum(DUE_FILTERS).optional(),
  dueFrom: isoDateSchema.optional(),
  dueTo: isoDateSchema.optional(),
  text: z.string().max(LIMITS.searchText).optional(),
  /** A milestone's tasks, or null for tasks without a (live) milestone (ADR-0020). */
  milestoneId: id.nullable().optional(),
  includeArchived: z.boolean().optional(),
  sort: z.enum(TASK_SORTS).optional(),
  limit: z.number().int().min(1).max(LIMITS.listPageSize).optional(),
  offset: z.number().int().min(0).optional(),
});

// Templates (ADR-0024). Built-in template IDs are not UUIDs (`builtin:software`).
const templateId = z.string().min(1).max(60);
const templateName = z
  .string()
  .trim()
  .min(1, 'Enter a name for the template.')
  .max(100, 'Template names can be up to 100 characters.');
export const templateIdSchema = z.strictObject({ id: templateId });
export const saveTemplateSchema = z.strictObject({
  projectId: id,
  name: templateName,
  description: z.string().max(1000).nullable().optional(),
  keepDates: z.boolean(),
});
export const renameTemplateSchema = z.strictObject({ id, name: templateName });
/** An exported template file's text; the service parses and checks it. */
export const importTemplateSchema = z.strictObject({ text: z.string().max(4 * 1024 * 1024) });
export const createFromTemplateSchema = z.strictObject({
  templateId,
  name,
  startDate: isoDateSchema.nullable().optional(),
  folderId: id.nullable().optional(),
});

// Custom fields (ADR-0023)
const fieldName = z
  .string()
  .trim()
  .min(1, 'Enter a name for the field.')
  .max(60, 'Field names can be up to 60 characters.');
const optionLabel = z.string().trim().min(1).max(60);
export const createCustomFieldSchema = z.strictObject({
  projectId: id,
  name: fieldName,
  type: z.enum(CUSTOM_FIELD_TYPES),
  options: z.array(optionLabel).max(50).optional(),
});
export const updateCustomFieldSchema = z.strictObject({
  id,
  name: fieldName.optional(),
  options: z
    .array(z.strictObject({ id: id.optional(), label: optionLabel }))
    .max(50)
    .optional(),
});
export const changeCustomFieldTypeSchema = z.strictObject({ id, type: z.enum(CUSTOM_FIELD_TYPES) });
export const reorderCustomFieldsSchema = z.strictObject({ projectId: id, ids: idList });
export const setCustomValueSchema = z.strictObject({
  taskId: id,
  fieldId: id,
  value: z
    .union([z.string().max(1000), z.number().finite(), z.boolean(), z.array(id).max(50)])
    .nullable(),
});

// Activity (ADR-0021)
const activityLimit = z.number().int().min(1).max(500);
export const activityForItemSchema = z.strictObject({
  kind: z.enum(ACTIVITY_KINDS),
  id,
  limit: activityLimit,
});
export const activityForProjectSchema = z.strictObject({ projectId: id, limit: activityLimit });
export const activityRecentSchema = z.strictObject({ limit: activityLimit });

// Milestones (ADR-0020)
export const createMilestoneSchema = z.strictObject({
  projectId: id,
  name,
  description: description.nullable().optional(),
  targetDate: isoDateSchema.nullable().optional(),
});
export const updateMilestoneSchema = z.strictObject({
  id,
  name: name.optional(),
  description: description.nullable().optional(),
  targetDate: isoDateSchema.nullable().optional(),
});
export const milestoneRangeSchema = z
  .strictObject({ from: isoDateSchema, to: isoDateSchema })
  .refine((r) => r.from <= r.to, 'The range must end on or after its start.');

// Notes
/** Newest update first, newest created first, or title A–Z. */
export const NOTE_SORTS = ['updated', 'created', 'title'] as const;
export type NoteSort = (typeof NOTE_SORTS)[number];
const noteBody = z.string().max(LIMITS.description, 'This note is too long.');
export const createNoteSchema = z.strictObject({
  title,
  projectId: id.optional(),
  folderId: id.nullable().optional(),
  body: noteBody.optional(),
  tagIds: idList.optional(),
});
export const setNoteFolderSchema = z.strictObject({ id, folderId: id.nullable() });
/** Notes read from Markdown files in the renderer (ADR-0014); created all or nothing. */
export const importNotesSchema = z.strictObject({
  projectId: id.optional(),
  folderId: id.nullable().optional(),
  notes: z
    .array(z.strictObject({ title, body: noteBody }))
    .min(1)
    .max(LIMITS.importFiles, `Import at most ${LIMITS.importFiles} files at a time.`),
});
export const updateNoteSchema = z.strictObject({
  id,
  title: title.optional(),
  body: noteBody.optional(),
});
export const moveNoteSchema = z.strictObject({ id, projectId: id });
export const setNoteTagsSchema = z.strictObject({ noteId: id, tagIds: idList });
export const noteListQuerySchema = z.strictObject({
  projectId: id.optional(),
  /** A folder's notes, or with null, notes in no folder. */
  folderId: id.nullable().optional(),
  tagIds: idList.optional(),
  text: z.string().max(LIMITS.searchText).optional(),
  /** Notes in archived projects. */
  includeArchived: z.boolean().optional(),
  /** Archived notes (ADR-0015): left out by default, listed alone, or listed with the rest. */
  archived: z.enum(['exclude', 'only', 'include']).optional(),
  sort: z.enum(NOTE_SORTS).optional(),
  limit: z.number().int().min(1).max(LIMITS.listPageSize).optional(),
});

// Dependencies
export const dependencySchema = z.strictObject({ taskId: id, dependsOnTaskId: id });

export const idSchema = z.strictObject({ id });
/** Adds a file to a note (ADR-0017 stage 6); the size limit is checked again by the service. */
export const addAttachmentSchema = z.strictObject({
  noteId: id,
  name: z.string().min(1).max(1000),
  data: z.instanceof(Uint8Array).refine((d) => d.byteLength <= 21 * 1024 * 1024, 'Too large'),
});
export const attachmentIdsSchema = z.strictObject({ ids: z.array(id).max(500) });
/** One item a note can link to (ADR-0017). */
export const linkTargetSchema = z.strictObject({ kind: z.enum(APP_LINK_KINDS), id });
/** Items notes link to, looked up together (ADR-0017). */
export const resolveLinksSchema = z.strictObject({
  targets: z.array(z.strictObject({ kind: z.enum(APP_LINK_KINDS), id })).max(500),
});
/** Turns a plain mention of the target's title in the source note into a link (ADR-0017). */
export const linkMentionSchema = z.strictObject({ sourceId: id, targetId: id });
export const batchSchema = z.strictObject({ batchId: id });
export const searchSchema = z.strictObject({ text: z.string().max(LIMITS.searchText) });
/** The quick switcher (ADR-0018). */
export const switcherSearchSchema = z.strictObject({
  text: z.string().max(LIMITS.searchText),
  includeArchived: z.boolean().optional(),
});
export const switcherRecentSchema = z.strictObject({ includeArchived: z.boolean().optional() });
/** Favourites, icons, and covers belong to a project or a note (ADR-0019). */
const looksTarget = { kind: z.enum(['project', 'note']), id };
/** Milestones can be starred too (ADR-0020), but have no icon or cover. */
export const favouriteTargetSchema = z.strictObject({
  kind: z.enum(['project', 'note', 'milestone']),
  id,
});
export const setFavouriteSchema = favouriteTargetSchema.extend({ starred: z.boolean() });
export const setIconSchema = z.strictObject({
  ...looksTarget,
  value: z.enum(ICON_VALUES).nullable(),
});
export const setCoverSchema = z.strictObject({
  ...looksTarget,
  value: z
    .string()
    .max(100)
    .refine((v) => parseCover(v) !== null, 'Not a cover')
    .nullable(),
});
export const addCoverImageSchema = z.strictObject({
  ...looksTarget,
  name: z.string().min(1).max(1000),
  data: z.instanceof(Uint8Array).refine((d) => d.byteLength <= 21 * 1024 * 1024, 'Too large'),
});
export const setCompletedSchema = z.strictObject({ id, completed: z.boolean() });
export const taskIdSchema = z.strictObject({ taskId: id });
export const projectIdSchema = z.strictObject({ projectId: id });
export const listProjectsSchema = z.strictObject({ includeArchived: z.boolean().optional() });
/** Table layouts (ADR-0022): at most 40 columns, each 60–800 px wide. */
const tableColumns = z
  .array(
    z.strictObject({
      id: z.string().min(1).max(60),
      width: z.number().int().min(60).max(800),
      hidden: z.boolean(),
    }),
  )
  .max(40);
export const taskTablesSchema = z.strictObject({
  project: tableColumns.optional(),
  myTasks: tableColumns.optional(),
});
/** Today's sections as stored; `normaliseSections` repairs order and duplicates on read. */
export const storedSectionsSchema = z
  .array(z.object({ id: z.string().max(40), hidden: z.boolean() }))
  .max(20);
const dashboardSectionsSchema = z
  .array(z.strictObject({ id: z.enum(DASHBOARD_SECTIONS), hidden: z.boolean() }))
  .max(DASHBOARD_SECTIONS.length);
const localTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time such as 09:00.');
export const notificationPrefsSchema = z.strictObject({
  windows: z.boolean(),
  overdueSummary: z.boolean(),
  overdueTime: localTime,
  defaultTime: localTime,
});

export const updateSettingsSchema = z.strictObject({
  theme: z.enum(THEMES).optional(),
  accent: z.enum(ACCENTS).optional(),
  surface: z.enum(SURFACES).optional(),
  noteOutline: z.boolean().optional(),
  activityRetentionDays: z.union(ACTIVITY_RETENTION_DAYS.map((d) => z.literal(d))).optional(),
  taskTables: taskTablesSchema.optional(),
  features: featureSwitchesSchema.strict().optional(),
  dashboardSections: dashboardSectionsSchema.optional(),
  textScale: z.union(TEXT_SCALES.map((n) => z.literal(n))).optional(),
  density: z.enum(DENSITIES).optional(),
  shortcuts: shortcutOverridesSchema.strict().optional(),
  notifications: notificationPrefsSchema.optional(),
});
export const emptySchema = z.strictObject({});

// Recurring tasks (ADR-0028)
// Reminders (L3.5, ADR-0029)
export const reminderRuleSchema = z.strictObject({
  daysBefore: z.number().int().min(0).max(60),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time such as 09:00.'),
});

export const addReminderSchema = reminderRuleSchema.extend({ taskId: id });
export const listNotificationsSchema = z.strictObject({
  unreadOnly: z.boolean().optional(),
  limit: z.number().int().min(1).max(500),
});
export const markReadSchema = z.strictObject({
  ids: z.union([z.literal('all'), z.array(id).max(500)]),
});

export const setRepeatSchema = z.strictObject({
  taskId: id,
  rule: recurrenceRuleSchema.nullable(),
});
export const occurrenceSchema = z.strictObject({ taskId: id });
export const seriesIdSchema = z.strictObject({ seriesId: id });
export const projectedRangeSchema = z
  .strictObject({ from: isoDateSchema, to: isoDateSchema })
  .refine((r) => r.from <= r.to, 'The range must end on or after its start.');
export const previewRepeatSchema = z
  .strictObject({ rule: recurrenceRuleSchema, from: isoDateSchema, to: isoDateSchema })
  .refine((r) => r.from <= r.to, 'The range must end on or after its start.');

export type SwitcherQuery = z.output<typeof switcherSearchSchema>;
export type FavouriteTarget = z.output<typeof favouriteTargetSchema>;
export type CreateMilestoneInput = z.output<typeof createMilestoneSchema>;
export type CreateCustomFieldInput = z.output<typeof createCustomFieldSchema>;
export type UpdateCustomFieldInput = z.output<typeof updateCustomFieldSchema>;
export type SetCustomValueInput = z.output<typeof setCustomValueSchema>;
export type UpdateMilestoneInput = z.output<typeof updateMilestoneSchema>;
export type SetIconInput = z.output<typeof setIconSchema>;
/** A project or note, whose icon and cover can change (ADR-0019). */
export type LooksTarget = Pick<SetIconInput, 'kind' | 'id'>;
export type SetCoverInput = z.output<typeof setCoverSchema>;
export type AddCoverImageInput = z.output<typeof addCoverImageSchema>;
export type CreateFolderInput = z.output<typeof createFolderSchema>;
export type RenameFolderInput = z.output<typeof renameFolderSchema>;
export type CreateTagInput = z.output<typeof createTagSchema>;
export type UpdateTagInput = z.output<typeof updateTagSchema>;
export type CreateProjectInput = z.output<typeof createProjectSchema>;
export type UpdateProjectInput = z.output<typeof updateProjectSchema>;
export type AddStatusInput = z.output<typeof addStatusSchema>;
export type RemoveStatusInput = z.output<typeof removeStatusSchema>;
export type CreateTaskInput = z.output<typeof createTaskSchema>;
export type UpdateTaskInput = z.output<typeof updateTaskSchema>;
export type MoveTaskInput = z.output<typeof moveTaskSchema>;
export type ReorderTaskInput = z.output<typeof reorderTaskSchema>;
export type MoveOnBoardInput = z.output<typeof moveOnBoardSchema>;
export type TaskListQuery = z.output<typeof taskListQuerySchema>;
export type DependencyInput = z.output<typeof dependencySchema>;
export type CreateNoteInput = z.output<typeof createNoteSchema>;
export type UpdateNoteInput = z.output<typeof updateNoteSchema>;
export type MoveNoteInput = z.output<typeof moveNoteSchema>;
export type NoteListQuery = z.output<typeof noteListQuerySchema>;
export type SetNoteFolderInput = z.output<typeof setNoteFolderSchema>;
export type LinkMentionInput = z.output<typeof linkMentionSchema>;
export type ResolveLinksInput = z.output<typeof resolveLinksSchema>;
export type AddAttachmentInput = z.output<typeof addAttachmentSchema>;
export type ImportNotesInput = z.output<typeof importNotesSchema>;
