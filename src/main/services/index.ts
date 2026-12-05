import { pruneSnapshots, takeDailySnapshot } from '../backup/snapshots';
import type { Logger } from '../platform/logger';
import type { ServiceContext } from './context';
import { ActivityService } from './activity';
import { CustomFieldService } from './custom-fields';
import { DashboardService } from './dashboard';
import { DependencyService } from './dependencies';
import { FavouriteService } from './favourites';
import { FolderService } from './folders';
import { AttachmentService } from './attachments';
import { LinkService } from './links';
import { LooksService } from './looks';
import { MilestoneService } from './milestones';
import { NoteFolderService } from './note-folders';
import { NoteService } from './notes';
import { ensureInbox, ProjectService } from './projects';
import { SearchService } from './search';
import { FeatureUsageService } from './features';
import { RecurrenceService } from './recurrence';
import { ReminderService } from './reminders';
import { NotificationService } from './notifications';
import { SettingsService } from './settings';
import { StatusService } from './statuses';
import { SwitcherService } from './switcher';
import { TagService } from './tags';
import { TaskService } from './tasks';
import { TemplateService } from './templates';
import { TrashService } from './trash';

export type { ServiceContext } from './context';

export interface ProfileServices {
  activity: ActivityService;
  customFields: CustomFieldService;
  templates: TemplateService;
  folders: FolderService;
  tags: TagService;
  projects: ProjectService;
  statuses: StatusService;
  tasks: TaskService;
  notes: NoteService;
  noteFolders: NoteFolderService;
  links: LinkService;
  attachments: AttachmentService;
  favourites: FavouriteService;
  looks: LooksService;
  milestones: MilestoneService;
  dependencies: DependencyService;
  trash: TrashService;
  search: SearchService;
  switcher: SwitcherService;
  settings: SettingsService;
  recurrence: RecurrenceService;
  reminders: ReminderService;
  notifications: NotificationService;
  features: FeatureUsageService;
  dashboard: DashboardService;
}

export function createProfileServices(ctx: ServiceContext): ProfileServices {
  return {
    activity: new ActivityService(ctx),
    customFields: new CustomFieldService(ctx),
    templates: new TemplateService(ctx),
    folders: new FolderService(ctx),
    tags: new TagService(ctx),
    projects: new ProjectService(ctx),
    statuses: new StatusService(ctx),
    tasks: new TaskService(ctx),
    notes: new NoteService(ctx),
    noteFolders: new NoteFolderService(ctx),
    links: new LinkService(ctx),
    attachments: new AttachmentService(ctx),
    favourites: new FavouriteService(ctx),
    looks: new LooksService(ctx),
    milestones: new MilestoneService(ctx),
    dependencies: new DependencyService(ctx),
    trash: new TrashService(ctx),
    search: new SearchService(ctx),
    switcher: new SwitcherService(ctx),
    settings: new SettingsService(ctx),
    recurrence: new RecurrenceService(ctx),
    reminders: new ReminderService(ctx),
    notifications: new NotificationService(ctx),
    features: new FeatureUsageService(ctx),
    dashboard: new DashboardService(ctx),
  };
}

/**
 * Runs when a profile opens and once a day while it stays open:
 * makes sure the Inbox exists and purges trash older than 30 days.
 */
export function runProfileMaintenance(
  ctx: ServiceContext,
  logger: Logger,
  options: { snapshotDir?: string } = {},
): void {
  ensureInbox(ctx);
  const indexed = new NoteService(ctx).rebuildLinkIndexIfNeeded();
  if (indexed > 0) logger.info('note_links.rebuilt', { notes: indexed });
  const purged = new TrashService(ctx).purgeExpired();
  const days = new SettingsService(ctx).get().activityRetentionDays;
  const expired = new ActivityService(ctx).purgeOlderThan(days);
  if (expired > 0) logger.info('activity.purged', { events: expired });
  const occurrences = new RecurrenceService(ctx).generate();
  if (occurrences > 0) logger.info('recurrence.generated', { tasks: occurrences });
  const removedFiles = new AttachmentService(ctx).cleanUp();
  if (removedFiles > 0) logger.info('attachments.removed_unused', { files: removedFiles });
  if (purged > 0) logger.info('trash.purged', { batches: purged });
  if (options.snapshotDir) {
    // A failed snapshot must not stop the profile from opening; it is logged and retried later.
    try {
      if (takeDailySnapshot(ctx.db, options.snapshotDir, ctx.clock())) {
        logger.info('snapshot.daily_created');
      }
      pruneSnapshots(options.snapshotDir);
    } catch (error) {
      logger.error('snapshot.daily_failed', error);
    }
  }
}
