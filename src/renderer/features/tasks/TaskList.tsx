import { useState } from 'react';
import { RepeatBadge } from '../recurrence/RepeatField';
import { ChevronDown, ChevronRight, Link2, ListTree, Tag as TagIcon } from 'lucide-react';
import type { Project, StatusCategory, Tag, Task, WorkflowStatus } from '@shared/domain';
import { useNavigation } from '../../app/navigation';
import { PriorityLabel, Swatch } from '../../components/ui';
import { CATEGORY_LABEL, describeDue } from '../../lib/format';
import { CompleteCheckbox } from './CompleteCheckbox';

export type Grouping =
  { kind: 'category' } | { kind: 'statuses'; statuses: WorkflowStatus[] } | { kind: 'none' };

interface Group {
  key: string;
  label: string;
  closed: boolean;
  tasks: Task[];
}

const CATEGORY_ORDER: StatusCategory[] = ['in_progress', 'todo', 'done', 'cancelled'];

function groupTasks(tasks: Task[], grouping: Grouping): Group[] {
  if (grouping.kind === 'none') return [{ key: 'all', label: '', closed: false, tasks }];
  if (grouping.kind === 'category') {
    return CATEGORY_ORDER.map((category) => ({
      key: category,
      label: CATEGORY_LABEL[category],
      closed: category === 'done' || category === 'cancelled',
      tasks: tasks.filter((t) => t.statusCategory === category),
    })).filter((g) => g.tasks.length > 0);
  }
  return grouping.statuses
    .map((status) => ({
      key: status.id,
      label: status.name,
      closed: status.category === 'done' || status.category === 'cancelled',
      tasks: tasks.filter((t) => t.statusId === status.id),
    }))
    .filter((g) => g.tasks.length > 0);
}

/** Select mode: rows are chosen instead of opened and completed (ADR-0030). */
export interface TaskSelection {
  chosen: ReadonlySet<string>;
  toggle: (id: string) => void;
}

interface Props {
  selection?: TaskSelection | undefined;
  tasks: Task[];
  grouping: Grouping;
  today: string;
  /** Show undated tasks under a separate heading (used when sorting by due date). */
  separateUndated?: boolean;
  projects?: Map<string, Project>;
  tags?: Map<string, Tag>;
  label: string;
}

export function TaskList({
  tasks,
  grouping,
  today,
  separateUndated,
  projects,
  tags,
  label,
  selection,
}: Props) {
  const groups = groupTasks(tasks, grouping);
  return (
    <div className="section" aria-label={label}>
      {groups.map((group) => (
        <TaskGroup
          // Select mode starts with closed groups open, so "Select all" chooses nothing unseen.
          key={`${group.key}:${selection ? 'select' : 'open'}`}
          group={group}
          selection={selection}
          today={today}
          separateUndated={separateUndated ?? false}
          projects={projects}
          tags={tags}
        />
      ))}
    </div>
  );
}

function TaskGroup({
  group,
  selection,
  today,
  separateUndated,
  projects,
  tags,
}: {
  group: Group;
  selection: TaskSelection | undefined;
  today: string;
  separateUndated: boolean;
  projects: Map<string, Project> | undefined;
  tags: Map<string, Tag> | undefined;
}) {
  const [expanded, setExpanded] = useState(!group.closed || selection !== undefined);
  const firstUndated = separateUndated ? group.tasks.findIndex((t) => t.dueDate === null) : -1;
  const listId = `group-${group.key}`;
  return (
    <div className="task-group">
      {group.label && (
        <button
          type="button"
          className="task-group__header"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((e) => !e)}
        >
          {expanded ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
          {group.label} <span className="muted">{group.tasks.length}</span>
        </button>
      )}
      {expanded && (
        <ul className="task-list" id={listId} aria-label={group.label || undefined}>
          {group.tasks.map((task, index) => (
            <TaskRowWithDivider
              key={task.id}
              task={task}
              today={today}
              showDivider={index === firstUndated && index > 0}
              project={projects?.get(task.projectId)}
              tags={tags}
              selection={selection}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function TaskRowWithDivider({
  showDivider,
  ...props
}: Parameters<typeof TaskRow>[0] & { showDivider: boolean }) {
  return (
    <>
      {showDivider && (
        <li className="undated-divider" aria-hidden="true">
          No due date
        </li>
      )}
      <TaskRow {...props} />
    </>
  );
}

export function TaskRow({
  task,
  today,
  project,
  tags,
  selection,
}: {
  selection?: TaskSelection | undefined;
  task: Task;
  today: string;
  project?: Project | undefined;
  tags?: Map<string, Tag> | undefined;
}) {
  const { openTaskId, openTask } = useNavigation();
  const done = task.statusCategory === 'done';
  const due = task.dueDate ? describeDue(task.dueDate, today, task.statusCategory) : null;
  const tagNames = task.tagIds
    .map((id) => tags?.get(id)?.name)
    .filter((name): name is string => Boolean(name))
    .sort((a, b) => a.localeCompare(b));

  const main = (
    <>
      <span className="task-row__title">{task.title}</span>
      <span className="task-row__meta">
        <RepeatBadge task={task} />
        {project && (
          <span>
            <Swatch color={project.color} />
            {project.name}
          </span>
        )}
        {task.subtaskCount > 0 && (
          <span>
            <ListTree aria-hidden />
            {task.completedSubtaskCount}/{task.subtaskCount} subtasks
          </span>
        )}
        {task.prerequisiteIds.length > 0 && (
          <span>
            <Link2 aria-hidden />
            Waiting on {task.prerequisiteIds.length}
          </span>
        )}
        {tagNames.length > 0 && (
          <span>
            <TagIcon aria-hidden />
            {tagNames.join(', ')}
          </span>
        )}
      </span>
    </>
  );

  const selectId = `select-${task.id}`;
  return (
    <li
      className={`task-row${done ? ' task-row--done' : ''}`}
      aria-current={!selection && openTaskId === task.id ? 'true' : undefined}
    >
      {/* The title's button or label covers the whole row (tasks.css), below the checkbox. */}
      {selection ? (
        <>
          <input
            id={selectId}
            type="checkbox"
            className="task-row__check"
            checked={selection.chosen.has(task.id)}
            aria-label={`Select: ${task.title}`}
            onChange={() => selection.toggle(task.id)}
          />
          <label htmlFor={selectId} className="task-row__main">
            {main}
          </label>
        </>
      ) : (
        <>
          <CompleteCheckbox task={task} />
          <button type="button" className="task-row__main" onClick={() => openTask(task.id)}>
            {main}
          </button>
        </>
      )}
      <span className="task-row__side">
        <PriorityLabel priority={task.priority} />
        {due && <span className={`due due--${due.state}`}>{due.label}</span>}
      </span>
    </li>
  );
}
