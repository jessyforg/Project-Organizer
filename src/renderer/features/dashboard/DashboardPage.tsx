import { Fragment, type ReactNode } from 'react';
import { CalendarCheck, Flag, FolderKanban, Plus } from 'lucide-react';
import { normaliseSections, type DashboardSectionId, type Task } from '@shared/domain';
import type { FeatureId } from '@shared/features';
import { useQuery } from '../../app/data';
import { useFeatures } from '../../app/features';
import { useNavigation } from '../../app/navigation';
import { useQuickAdd } from '../../app/quick-add';
import {
  EmptyState,
  ErrorNotice,
  Loading,
  PageHeader,
  ProgressMeter,
  Swatch,
} from '../../components/ui';
import { formatDate, formatLongDate, plural } from '../../lib/format';
import { isOverdue } from '../milestones/ProjectMilestones';
import { ActivityList } from '../activity/ActivityList';
import { TaskRow } from '../tasks/TaskList';
import { useLookups } from '../tasks/useLookups';

/** A section whose feature is switched off is not shown (ADR-0027). */
export function sectionShown(id: DashboardSectionId, isOn: (id: FeatureId) => boolean): boolean {
  if (id === 'activity') return isOn('activity');
  if (id === 'milestones') return isOn('milestones');
  return true;
}

/** "Today": what needs attention now, then what is coming, then project progress (R16). */
export function DashboardPage() {
  const dashboard = useQuery('dashboard', () => window.api.dashboard.get());
  const lookups = useLookups();
  const quickAdd = useQuickAdd();
  const { navigate } = useNavigation();
  const isOn = useFeatures();
  const settings = useQuery('settings', () => window.api.settings.get());

  if (dashboard.error) {
    return (
      <div className="page">
        <ErrorNotice error={dashboard.error} onRetry={dashboard.reload} />
      </div>
    );
  }
  const d = dashboard.data;
  if (!d) {
    return (
      <div className="page">
        <Loading />
      </div>
    );
  }

  const nothingScheduled = d.overdue.length + d.dueToday.length + d.upcoming.length === 0;

  const list = (title: string, tasks: Task[], options: { empty?: string; alert?: boolean } = {}) =>
    tasks.length === 0 && !options.empty ? null : (
      <section
        className={`dash-section${options.alert ? ' dash-section--alert' : ''}`}
        aria-label={title}
      >
        <div className="dash-section__header">
          <h2>{title}</h2>
          {tasks.length > 0 && <span className="count">{tasks.length}</span>}
        </div>
        {tasks.length === 0 ? (
          <p className="muted small" style={{ padding: '0 var(--space-1)' }}>
            {options.empty}
          </p>
        ) : (
          <ul className="task-list">
            {tasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                today={d.today}
                project={lookups.projects.get(task.projectId)}
                tags={lookups.tags}
              />
            ))}
          </ul>
        )}
      </section>
    );

  const render: Record<DashboardSectionId, () => ReactNode> = {
    schedule: () => (
      <div className="section" style={{ gap: 'var(--space-5)' }}>
        {list('Overdue', d.overdue, { alert: true })}
        {list('Due today', d.dueToday, {
          ...(nothingScheduled ? {} : { empty: 'Nothing else is due today.' }),
        })}
        {list('Next 7 days', d.upcoming)}
        {nothingScheduled && (
          <div className="panel">
            <EmptyState
              icon={CalendarCheck}
              title="Nothing is due in the next week."
              action={
                <button type="button" className="btn" onClick={() => navigate({ name: 'tasks' })}>
                  See all tasks
                </button>
              }
            >
              Add due dates to tasks to see them here.
            </EmptyState>
          </div>
        )}
      </div>
    ),
    // The profile-wide activity feed (ADR-0021).
    activity: () => (
      <section className="dash-section" aria-label="Recent activity">
        <div className="dash-section__header">
          <h2>Recent activity</h2>
        </div>
        <div className="panel activity-panel">
          <ActivityList
            queryKey="recent"
            load={(limit) => window.api.activity.recent({ limit })}
            label="Recent activity"
            showItem
            pageSize={10}
            more={false}
          />
        </div>
      </section>
    ),
    milestones: () =>
      d.milestones.length === 0 ? null : (
        // Overdue milestones first, then those due in the next 7 days (ADR-0020).
        <section className="dash-section" aria-label="Milestones">
          <div className="dash-section__header">
            <h2>Milestones</h2>
            <span className="count">{d.milestones.length}</span>
          </div>
          <div className="panel">
            <ul className="project-progress">
              {d.milestones.map((m) => {
                const overdue = isOverdue(m, d.today);
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      className="link"
                      title={`${m.name} in ${m.projectName}`}
                      onClick={() =>
                        navigate({ name: 'project', id: m.projectId, milestoneId: m.id })
                      }
                    >
                      <Flag aria-hidden />
                      <span>{m.name}</span>
                      <span className="muted"> · {m.projectName}</span>
                    </button>
                    <span className={overdue ? 'due due--overdue' : 'due'}>
                      {overdue ? 'Overdue, ' : ''}
                      {formatDate(m.targetDate!, d.today)}
                    </span>
                    <ProgressMeter progress={m.progress} label={`${m.name} progress`} />
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      ),
    projects: () => (
      <section className="dash-section" aria-label="Active projects">
        <div className="dash-section__header">
          <h2>Active projects</h2>
          {d.activeProjects.length > 0 && <span className="count">{d.activeProjects.length}</span>}
        </div>
        <div className="panel">
          {d.activeProjects.length === 0 ? (
            <EmptyState
              compact
              icon={FolderKanban}
              title="No active projects."
              action={
                <button
                  type="button"
                  className="btn"
                  onClick={() => navigate({ name: 'projects' })}
                >
                  Go to projects
                </button>
              }
            />
          ) : (
            <ul className="project-progress">
              {d.activeProjects.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="link"
                    title={p.name}
                    onClick={() => navigate({ name: 'project', id: p.id })}
                  >
                    <Swatch color={p.color} />
                    <span>{p.name}</span>
                  </button>
                  <ProgressMeter progress={p.progress} label={`${p.name} progress`} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    ),
    completed: () => list('Recently completed', d.recentlyCompleted),
  };
  const sections = (settings.data?.dashboardSections ?? normaliseSections([]))
    .filter((entry) => !entry.hidden && sectionShown(entry.id, isOn))
    .map((entry) => entry.id);

  return (
    <div className="page">
      <PageHeader
        title="Today"
        description={`${formatLongDate(d.today)} · ${plural(d.openTaskCount, 'open task')} · ${d.completedThisWeek} completed in the last 7 days`}
        actions={
          <button type="button" className="btn btn--primary" onClick={() => quickAdd()}>
            <Plus aria-hidden /> New task
          </button>
        }
      />

      {/* Sections in the order chosen in Settings (L1.4); those of switched-off features are skipped. */}
      <div className="dash-grid">
        {sections.map((section) => (
          <Fragment key={section}>{render[section]()}</Fragment>
        ))}
      </div>
    </div>
  );
}
