import type { Task } from '@shared/domain';
import { LIMITS } from '@shared/schemas';
import type { ProfileServices } from './index';

type Reads = Pick<ProfileServices, 'projects' | 'statuses' | 'tags' | 'tasks'>;

const PRIORITY = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' } as const;

/**
 * Tasks as Markdown text for pasting elsewhere, such as into an AI prompt (ADR-0030): grouped by
 * project in the order given, each with its details and subtasks. A subtask whose parent is also
 * chosen appears only under the parent.
 */
export function tasksToMarkdown(s: Reads, ids: string[]): string {
  const chosen = new Set(ids);
  const tasks = [...chosen]
    .map((id) => s.tasks.get(id))
    .filter((task) => task.parentTaskId === null || !chosen.has(task.parentTaskId));
  const tagNames = new Map(s.tags.list().map((tag) => [tag.id, tag.name]));

  const byProject = new Map<string, Task[]>();
  for (const task of tasks) {
    byProject.set(task.projectId, [...(byProject.get(task.projectId) ?? []), task]);
  }

  const blocks: string[] = [];
  for (const [projectId, projectTasks] of byProject) {
    const statusNames = new Map(
      s.statuses.listForProject(projectId).map((status) => [status.id, status.name]),
    );
    blocks.push(`## ${s.projects.get(projectId).name}`);
    for (const task of projectTasks) {
      const tags = task.tagIds.flatMap((id) => tagNames.get(id) ?? []);
      const facts = [
        task.parentTaskId && `Part of: ${s.tasks.get(task.parentTaskId).title}`,
        `Status: ${statusNames.get(task.statusId) ?? ''}`,
        task.priority && `Priority: ${PRIORITY[task.priority]}`,
        task.startDate && `Start: ${task.startDate}`,
        task.dueDate && `Due: ${task.dueDate}`,
        tags.length > 0 && `Tags: ${tags.join(', ')}`,
      ].filter(Boolean);
      blocks.push(`### ${task.title}`, facts.map((fact) => `- ${fact}`).join('\n'));
      if (task.description?.trim()) blocks.push(task.description.trim());
      const subtasks = s.tasks.list({
        parentTaskId: task.id,
        includeArchived: true,
        sort: 'manual',
        limit: LIMITS.listPageSize,
      });
      if (subtasks.length > 0) blocks.push('Subtasks:', subtasks.map(subtaskLines).join('\n'));
    }
  }
  return `${blocks.join('\n\n')}\n`;
}

function subtaskLines(task: Task): string {
  const mark = task.statusCategory === 'done' ? 'x' : ' ';
  const notes = [
    task.statusCategory === 'cancelled' && 'cancelled',
    task.dueDate && `due ${task.dueDate}`,
  ].filter(Boolean);
  const line = `- [${mark}] ${task.title}${notes.length > 0 ? ` (${notes.join(', ')})` : ''}`;
  const description = task.description?.trim();
  // Indented, so it stays part of the list item.
  return description ? `${line}\n${description.replace(/^(?=.)/gm, '  ')}` : line;
}
