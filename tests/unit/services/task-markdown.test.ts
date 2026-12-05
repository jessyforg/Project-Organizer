import { describe, expect, it, vi } from 'vitest';
import { createChannelImpls, type ChannelDeps } from '../../../src/main/ipc/channels';
import { tasksToMarkdown } from '../../../src/main/services/task-markdown';
import { expectAppError, setupProfile } from './setup';

describe('tasksToMarkdown', () => {
  it('groups by project and writes each task with its details and subtasks', async () => {
    const p = await setupProfile();
    const site = p.projects.create({ name: 'Website' });
    const home = p.projects.create({ name: 'Home' });
    const tag = p.tags.create({ name: 'Design' });
    const header = p.tasks.create({
      title: 'Fix the header',
      projectId: site.id,
      priority: 'high',
      startDate: '2026-03-11',
      dueDate: '2026-03-12',
      description: 'It overlaps the menu.\n\nOnly on small screens.',
      tagIds: [tag.id],
    });
    const first = p.tasks.create({ title: 'Reproduce it', parentTaskId: header.id });
    p.tasks.create({
      title: 'Write a test',
      parentTaskId: header.id,
      dueDate: '2026-03-12',
      description: 'At 320 px\nand 768 px',
    });
    p.tasks.setCompleted(first.id, true);
    const rent = p.tasks.create({ title: 'Pay rent', projectId: home.id });
    const footer = p.tasks.create({ title: 'Fix the footer', projectId: site.id });

    // The other Website task joins its project, although it was chosen last.
    expect(tasksToMarkdown(p, [header.id, rent.id, footer.id])).toBe(
      `## Website

### Fix the header

- Status: To do
- Priority: High
- Start: 2026-03-11
- Due: 2026-03-12
- Tags: Design

It overlaps the menu.

Only on small screens.

Subtasks:

- [x] Reproduce it
- [ ] Write a test (due 2026-03-12)
  At 320 px
  and 768 px

### Fix the footer

- Status: To do

## Home

### Pay rent

- Status: To do
`,
    );
  });

  it('writes a subtask once when its parent is chosen too, and names the parent otherwise', async () => {
    const p = await setupProfile();
    const project = p.projects.create({ name: 'Website' });
    const parent = p.tasks.create({ title: 'Launch', projectId: project.id });
    const child = p.tasks.create({ title: 'Buy domain', parentTaskId: parent.id });

    const both = tasksToMarkdown(p, [child.id, parent.id]);
    expect(both.match(/Buy domain/g)).toHaveLength(1);
    expect(both).toContain('- [ ] Buy domain');

    expect(tasksToMarkdown(p, [child.id])).toContain('### Buy domain\n\n- Part of: Launch\n');
  });

  it('refuses a task that no longer exists', async () => {
    const p = await setupProfile();
    await expectAppError(() => tasksToMarkdown(p, [crypto.randomUUID()]), 'NOT_FOUND');
  });
});

describe('tasks:copyMarkdown', () => {
  it('puts the text on the clipboard', async () => {
    const p = await setupProfile();
    const task = p.tasks.create({ title: 'Pay rent' });
    const writeText = vi.fn<(text: string) => void>();
    const channels = createChannelImpls({
      services: () => p,
      clipboard: { writeText },
    } as unknown as ChannelDeps);
    expect(await channels['tasks:copyMarkdown']({ ids: [task.id] })).toBeNull();
    expect(writeText).toHaveBeenCalledWith(tasksToMarkdown(p, [task.id]));
  });
});
