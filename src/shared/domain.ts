import type { AppLinkKind } from './app-links';
import type { FeatureSwitches } from './features';
import type { ShortcutOverrides } from './shortcuts';

export const STATUS_CATEGORIES = ['todo', 'in_progress', 'done', 'cancelled'] as const;
export type StatusCategory = (typeof STATUS_CATEGORIES)[number];

/** Ordered from most to least urgent. Tasks may also have no priority (null). */
export const PRIORITIES = ['urgent', 'high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PROJECT_KINDS = ['general', 'software'] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];

export const PROJECT_STATES = ['active', 'completed'] as const;
export type ProjectState = (typeof PROJECT_STATES)[number];

/** Colour token names; the renderer maps them to theme colours. */
export const COLOR_TOKENS = [
  'slate',
  'red',
  'orange',
  'amber',
  'green',
  'teal',
  'blue',
  'indigo',
  'violet',
  'pink',
] as const;
export type ColorToken = (typeof COLOR_TOKENS)[number];

/** Days after which trashed items are permanently deleted. */
export const TRASH_RETENTION_DAYS = 30;
/** "Upcoming" means due after today and within this many days. */
export const UPCOMING_DAYS = 7;

export interface Folder {
  id: string;
  name: string;
  sortKey: number;
  createdAt: string;
  updatedAt: string;
}

/** A folder on the Notes screen (ADR-0014), separate from project folders. */
export interface NoteFolder {
  id: string;
  name: string;
  /** Notes in the folder that are not in the trash. */
  noteCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface Tag {
  id: string;
  name: string;
  color: ColorToken | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowStatus {
  id: string;
  projectId: string;
  name: string;
  category: StatusCategory;
  sortKey: number;
  isDefault: boolean;
}

export interface Project {
  id: string;
  folderId: string | null;
  name: string;
  description: string | null;
  kind: ProjectKind;
  status: ProjectState;
  isInbox: boolean;
  color: ColorToken | null;
  startDate: string | null;
  targetDate: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  tagIds: string[];
  /** A built-in icon (`src/shared/icons.ts`), or null (ADR-0019). */
  icon: string | null;
  /** A cover preset or image (`src/shared/covers.ts`), or null. */
  cover: string | null;
  /** Starred; shown in the sidebar's Favourites. */
  favourite: boolean;
  /** How cancelled tasks count in progress (L6.11): left out, or as done. */
  progressCancelled: ProgressRule;
  /** How skipped occurrences of recurring tasks count in progress (L6.11). */
  progressSkipped: ProgressRule;
}

/** The dates a date field accepts. An earlier year means it is still being typed (ADR-0030). */
export const MIN_DATE = '1900-01-01';
export const MAX_DATE = '9999-12-31';
export const DATE_TOO_EARLY = 'Use a year from 1900 onwards.';

export const PROGRESS_RULES = ['exclude', 'done'] as const;
export type ProgressRule = (typeof PROGRESS_RULES)[number];

/** A reminder before a task's due date (L3.5): some days before, at a local time. */
export interface ReminderRule {
  daysBefore: number;
  time: string;
}

export interface Reminder extends ReminderRule {
  id: string;
  /** When it fires; null while the task has no due date or is closed. */
  fireAt: string | null;
  firedAt: string | null;
  outcome: 'shown' | 'missed' | 'suppressed' | null;
}

/** An entry in the notification centre (L3.6). */
export interface AppNotification {
  id: string;
  kind: 'reminder' | 'overdue' | 'missed';
  priority: 'normal' | 'high';
  taskId: string | null;
  title: string;
  body: string;
  createdAt: string;
  /** Set only when Windows confirmed it showed the notification. */
  shownAt: string | null;
  readAt: string | null;
}

/** Notification preferences (L3.6); times are local, as HH:MM. */
export interface NotificationPrefs {
  windows: boolean;
  overdueSummary: boolean;
  overdueTime: string;
  defaultTime: string;
}

export const NOTIFICATION_DEFAULTS: NotificationPrefs = {
  windows: true,
  overdueSummary: false,
  overdueTime: '09:00',
  defaultTime: '09:00',
};

export interface Task {
  id: string;
  projectId: string;
  parentTaskId: string | null;
  statusId: string;
  statusCategory: StatusCategory;
  title: string;
  description: string | null;
  priority: Priority | null;
  startDate: string | null;
  dueDate: string | null;
  sortKey: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  tagIds: string[];
  prerequisiteIds: string[];
  subtaskCount: number;
  completedSubtaskCount: number;
  /** The task's milestone (ADR-0020); null when it has none or its milestone is in the trash. */
  milestoneId: string | null;
  /** Values of the project's live custom fields, by field ID (ADR-0023). */
  customValues: Record<string, CustomValue>;
  /** The recurring series this task is an occurrence of (ADR-0028); null otherwise. */
  seriesId: string | null;
  /** The schedule date this occurrence stands for; its due date can be moved away from it. */
  occurrenceDate: string | null;
  /** When this occurrence was skipped; it then has a cancelled status. */
  skippedAt: string | null;
}

export const CUSTOM_FIELD_TYPES = [
  'text',
  'number',
  'date',
  'checkbox',
  'select',
  'multi_select',
] as const;
export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

/** Text, a number, a YYYY-MM-DD date, true (a ticked checkbox), an option ID, or option IDs. */
export type CustomValue = string | number | boolean | string[];

export interface CustomFieldOption {
  id: string;
  label: string;
}

/** A task field a project defines (ADR-0023). */
export interface CustomField {
  id: string;
  projectId: string;
  name: string;
  type: CustomFieldType;
  options: CustomFieldOption[];
  sortKey: number;
  /** How many tasks have a value. */
  valueCount: number;
}

/** A checkpoint in a project (ADR-0020). Tasks belong to at most one milestone. */
export interface Milestone {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  targetDate: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** R13 rules over the milestone's top-level tasks and their subtasks. */
  progress: Progress;
  favourite: boolean;
}

/** A milestone with its project, for the calendar and the dashboard. */
export interface MilestoneEntry extends Milestone {
  projectName: string;
  projectColor: ColorToken | null;
}

/** Calculated progress. `ratio` is null when nothing is countable (shown as "—"). */
export interface Progress {
  done: number;
  total: number;
  ratio: number | null;
}

/** Non-blocking warnings and suggestions returned by task updates. */
export type TaskNotice =
  | { type: 'unfinished_prerequisites'; taskIds: string[] }
  | { type: 'parent_may_be_complete'; taskId: string }
  | { type: 'project_may_be_complete'; projectId: string }
  | { type: 'completed_project_has_open_tasks'; projectId: string };

export interface TaskUpdateResult {
  task: Task;
  notices: TaskNotice[];
}

export interface TaskReference {
  id: string;
  title: string;
  statusCategory: StatusCategory;
  trashed: boolean;
}

export interface TaskTrashPreview {
  subtaskCount: number;
  /** Live tasks outside the deletion that depend on the task or its subtasks. */
  dependents: TaskReference[];
}

export interface TrashEntry {
  batchId: string;
  kind: 'project' | 'task' | 'note' | 'milestone' | 'custom_field';
  title: string;
  /** For task, note, milestone, and field entries: the project the item belongs to. */
  projectName: string | null;
  itemCount: number;
  deletedAt: string;
  purgeAfter: string;
}

export interface RestoreResult {
  restoredProjects: number;
  restoredTasks: number;
  restoredNotes: number;
  restoredMilestones: number;
  restoredFields: number;
  /** Dependencies of restored tasks whose prerequisite is still in the trash. */
  unresolvedDependencies: { taskId: string; prerequisiteId: string }[];
}

/** A note without its body, for lists. `excerpt` is the start of the body as plain text. */
export interface NoteSummary {
  id: string;
  projectId: string;
  /** The note's folder (ADR-0014); null when it is in no folder. */
  folderId: string | null;
  /** When the note was archived (ADR-0015); null for live notes. */
  archivedAt: string | null;
  title: string;
  excerpt: string;
  tagIds: string[];
  createdAt: string;
  updatedAt: string;
  /** A built-in icon (`src/shared/icons.ts`), or null (ADR-0019). */
  icon: string | null;
  /** A cover preset or image (`src/shared/covers.ts`), or null. */
  cover: string | null;
  /** Starred; shown in the sidebar's Favourites. */
  favourite: boolean;
}

/** A Markdown note (R26). The body is stored as typed and never rendered as HTML. */
export interface Note {
  id: string;
  projectId: string;
  folderId: string | null;
  archivedAt: string | null;
  title: string;
  body: string;
  tagIds: string[];
  createdAt: string;
  updatedAt: string;
  /** A built-in icon (`src/shared/icons.ts`), or null (ADR-0019). */
  icon: string | null;
  /** A cover preset or image (`src/shared/covers.ts`), or null. */
  cover: string | null;
  /** Starred; shown in the sidebar's Favourites. */
  favourite: boolean;
}

/** A starred project or note, in the sidebar's order (ADR-0019). */
export interface FavouriteItem {
  /** The favourite's own ID, used to reorder. */
  id: string;
  kind: 'project' | 'note' | 'milestone';
  itemId: string;
  /** A milestone's project, which opens filtered to it (ADR-0020); null otherwise. */
  projectId: string | null;
  title: string;
  icon: string | null;
  /** A project's colour, shown when it has no icon. */
  color: ColorToken | null;
  /** The item, or a note's project, is archived. */
  archived: boolean;
}

export interface SearchResults {
  projects: Project[];
  tasks: Task[];
  notes: NoteSummary[];
}

/** One result of the quick switcher (ADR-0018). */
export interface SwitcherItem {
  kind: AppLinkKind;
  id: string;
  title: string;
  /** The project a task or note belongs to; null for a project. */
  projectName: string | null;
  /** A note's folder, or a project's folder; null for tasks and items outside folders. */
  folderName: string | null;
  /** The item, or its project, is archived. */
  archived: boolean;
  /** A task that is done. */
  completed: boolean;
  /** A project's or note's icon (ADR-0019); null for tasks. */
  icon: string | null;
}

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** Primary colour palettes (ADR-0015); each is checked for contrast in light and dark. */
export const ACCENTS = ['blue', 'teal', 'green', 'violet', 'rose', 'amber'] as const;
export type Accent = (typeof ACCENTS)[number];

/** Secondary colour: the tone of backgrounds and surfaces (ADR-0015). */
export const SURFACES = ['cool', 'neutral', 'warm'] as const;
export type Surface = (typeof SURFACES)[number];

/** How many live items use a tag. */
export interface TagUsage {
  tasks: number;
  projects: number;
  notes: number;
}

export interface ProfileSettings {
  theme: Theme;
  accent: Accent;
  surface: Surface;
  /** Whether notes show their outline panel (ADR-0017). */
  noteOutline: boolean;
  /** How long activity is kept (ADR-0021). */
  activityRetentionDays: ActivityRetention;
  /** Column layouts of the task tables (ADR-0022). */
  taskTables: TaskTableLayouts;
  /** Features switched off or on; a missing ID means on (ADR-0027). */
  features: FeatureSwitches;
  /** Today's sections, in order (L1.4). */
  dashboardSections: DashboardSection[];
  /** Text size in percent (L6.13). */
  textScale: TextScale;
  density: Density;
  /** Rebound shortcuts; a missing action uses its default (L6.8). */
  shortcuts: ShortcutOverrides;
  notifications: NotificationPrefs;
}

export const DASHBOARD_SECTIONS = [
  'schedule',
  'activity',
  'milestones',
  'projects',
  'completed',
] as const;
export type DashboardSectionId = (typeof DASHBOARD_SECTIONS)[number];
export interface DashboardSection {
  id: DashboardSectionId;
  hidden: boolean;
}

export const TEXT_SCALES = [90, 100, 110, 120, 130] as const;
export type TextScale = (typeof TEXT_SCALES)[number];
export const DENSITIES = ['standard', 'compact'] as const;
export type Density = (typeof DENSITIES)[number];

/** Keeps the first entry of each known section and adds missing ones, shown, in default order. */
export function normaliseSections(
  list: readonly { id: string; hidden: boolean }[],
): DashboardSection[] {
  const seen = new Set<string>();
  const out: DashboardSection[] = [];
  for (const entry of list) {
    if (!(DASHBOARD_SECTIONS as readonly string[]).includes(entry.id) || seen.has(entry.id)) {
      continue;
    }
    seen.add(entry.id);
    out.push({ id: entry.id as DashboardSectionId, hidden: entry.hidden });
  }
  for (const id of DASHBOARD_SECTIONS) if (!seen.has(id)) out.push({ id, hidden: false });
  return out;
}

/** One table column: built-in IDs, and later custom fields (ADR-0022). */
export interface TaskTableColumn {
  id: string;
  width: number;
  hidden: boolean;
}

export interface TaskTableLayouts {
  /** Shared by every project's table. */
  project?: TaskTableColumn[] | undefined;
  myTasks?: TaskTableColumn[] | undefined;
}

export const ACTIVITY_RETENTION_DAYS = [90, 180, 365, 730, 1825] as const;
export type ActivityRetention = (typeof ACTIVITY_RETENTION_DAYS)[number];

export const ACTIVITY_KINDS = ['task', 'project', 'note', 'milestone'] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export type ActivityAction =
  | 'created'
  | 'renamed'
  | 'changed'
  | 'moved'
  | 'edited'
  | 'completed'
  | 'reopened'
  | 'archived'
  | 'unarchived'
  | 'trashed'
  | 'restored'
  | 'attachment_added'
  | 'attachment_removed'
  /** Recurring tasks (ADR-0028). */
  | 'repeat_set'
  | 'repeat_stopped'
  | 'skipped';

/** What `changed` events change (ADR-0021). */
export type ActivityField =
  | 'status'
  | 'priority'
  | 'due_date'
  | 'milestone'
  | 'folder'
  | 'target_date'
  /** A custom field's value, with the field's name (ADR-0023). */
  | `custom:${string}`;

/** One recorded change (ADR-0021). Values are stored as people saw them. */
export interface ActivityEvent {
  id: number;
  at: string;
  itemKind: ActivityKind;
  itemId: string;
  projectId: string | null;
  /** The item's title when the change happened. */
  title: string;
  action: ActivityAction;
  field: ActivityField | null;
  oldValue: string | null;
  newValue: string | null;
  /** The item still exists outside the trash, so it can be opened. */
  live: boolean;
}

export type AttachmentKind = 'image' | 'file';

/** An image or other file in a note (ADR-0017 stage 6). */
export interface AttachmentInfo {
  id: string;
  /** The file name, without folders. */
  name: string;
  /** Images are shown; other files are saved or opened. Decided from the file's contents. */
  kind: AttachmentKind;
  mime: string;
  size: number;
  /** Removed (no note referred to it for 30 days) or never existed. */
  missing: boolean;
  /** Runs code when opened (by its extension): it can be saved, but not opened from the app. */
  executable?: boolean;
}

/** The current state of an item a note links to (ADR-0017). */
export interface AppLinkInfo {
  kind: AppLinkKind;
  id: string;
  /** Today's title or name; empty when missing. */
  label: string;
  /** Deleted or in the trash: the link is broken until it is restored. */
  missing: boolean;
  archived: boolean;
  /** The project a note or task belongs to. */
  projectId: string | null;
  /** Tasks only. */
  status?: { name: string; category: StatusCategory };
  dueDate?: string | null;
}

/** A note that links to, or mentions, another note (ADR-0017). */
export interface Backlink {
  noteId: string;
  title: string;
  /** Plain text around the link or mention. */
  snippet: string;
  archived: boolean;
  updatedAt: string;
}

export interface NoteBacklinks {
  /** Notes with a link to this note. */
  linked: Backlink[];
  /** Notes that mention its title in plain text, without a link. */
  unlinked: Backlink[];
}

export interface ProjectListItem extends Project {
  progress: Progress;
}

export interface ProjectDetails {
  project: Project;
  progress: Progress;
  statuses: WorkflowStatus[];
  suggestCompletion: boolean;
}

export interface TaskRelations {
  prerequisites: TaskReference[];
  dependents: TaskReference[];
}

export interface Dashboard {
  today: string;
  overdue: Task[];
  dueToday: Task[];
  upcoming: Task[];
  recentlyCompleted: Task[];
  activeProjects: ProjectListItem[];
  /** Open milestones: overdue first, then due within the upcoming days (ADR-0020). */
  milestones: MilestoneEntry[];
  openTaskCount: number;
  completedThisWeek: number;
}
