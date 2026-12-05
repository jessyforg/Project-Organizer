import type { FeatureUsage } from '@shared/features';
import type { ServiceContext } from './context';

/** How many live items each feature keeps, for "kept while off" in Settings (ADR-0027). */
export class FeatureUsageService {
  constructor(private readonly ctx: ServiceContext) {}

  usage(): FeatureUsage {
    const count = (sql: string) => (this.ctx.db.prepare(sql).get() as { n: number }).n;
    return {
      notes: count('SELECT count(*) AS n FROM notes WHERE deleted_at IS NULL'),
      milestones: count('SELECT count(*) AS n FROM milestones WHERE deleted_at IS NULL'),
      customFields: count('SELECT count(*) AS n FROM custom_fields WHERE deleted_at IS NULL'),
      // The table holds only saved templates; built-in ones live in code.
      templates: count('SELECT count(*) AS n FROM templates'),
      looks: count('SELECT count(*) AS n FROM favourites'),
      activity: count('SELECT count(*) AS n FROM activity_events'),
      reminders: count('SELECT count(*) AS n FROM reminders WHERE fired_at IS NULL'),
      recurrence: count(
        'SELECT count(*) AS n FROM task_series WHERE deleted_at IS NULL AND stopped_at IS NULL',
      ),
    };
  }
}
