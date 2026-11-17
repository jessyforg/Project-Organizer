import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Task } from '../../src/shared/domain';
import { ProjectDialog } from '../../src/renderer/features/projects/ProjectDialog';
import { TaskDetails } from '../../src/renderer/features/tasks/TaskDetails';
import { TaskRow } from '../../src/renderer/features/tasks/TaskList';
import {
  installApi,
  makeProject,
  makeTask,
  ok,
  renderWithApp,
  SETTINGS_DEFAULTS,
  STATUSES,
} from './harness';

describe('progress rules in the project dialog (L6.11)', () => {
  it('saves how cancelled tasks and skipped occurrences count', async () => {
    const project = makeProject();
    const backend = installApi({ 'projects:update': () => ok(project) });
    renderWithApp(<ProjectDialog open project={project} onClose={() => undefined} />);
    await userEvent.selectOptions(await screen.findByLabelText('Cancelled tasks'), 'done');
    await userEvent.selectOptions(screen.getByLabelText('Skipped occurrences'), 'done');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(backend.callsTo('projects:update')[0]).toMatchObject({
        progressCancelled: 'done',
        progressSkipped: 'done',
      }),
    );
  });

  it('hides the skipped rule while Recurring tasks is off', async () => {
    installApi({
      'settings:get': () => ok({ ...SETTINGS_DEFAULTS, features: { recurrence: false } }),
    });
    renderWithApp(<ProjectDialog open project={makeProject()} onClose={() => undefined} />);
    expect(await screen.findByLabelText('Cancelled tasks')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText('Skipped occurrences')).toBeNull());
  });
});

const SERIES_RULE = {
  frequency: 'weekly' as const,
  interval: 1,
  weekdays: [1],
  mode: 'schedule' as const,
  start: '2026-11-16',
  end: null,
};

function detailsApi(task: Task, features: Record<string, boolean> = {}) {
  return installApi({
    'settings:get': () => ok({ ...SETTINGS_DEFAULTS, features }),
    'tasks:get': () => ok(task),
    'statuses:list': () => ok(STATUSES),
    'projects:list': () => ok([makeProject()]),
    'recurrence:preview': () =>
      ok(['2026-11-16', '2026-11-19', '2026-11-30', '2026-12-03', '2026-12-14']),
    'recurrence:set': () => ok({ ...task, seriesId: 's1', occurrenceDate: '2026-11-16' }),
    'recurrence:get': () =>
      ok({ id: 's1', rule: SERIES_RULE, title: task.title, stoppedAt: null, nextDate: null }),
    'recurrence:skip': () => ok(task),
  });
}

describe('the Repeat editor (L3.1)', () => {
  it('makes a task repeat every 2 weeks on Monday and Thursday', async () => {
    const task = makeTask({ id: 't1', title: 'Team sync', dueDate: '2026-11-16' });
    const backend = detailsApi(task);
    renderWithApp(<TaskDetails taskId="t1" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Repeat: Does not repeat' }));
    const dialog = screen.getByRole('dialog', { name: 'Repeat' });
    await userEvent.selectOptions(within(dialog).getByLabelText('Frequency'), 'weekly');
    const every = within(dialog).getByLabelText('Every');
    await userEvent.clear(every);
    await userEvent.type(every, '2');
    expect(within(dialog).getByRole('button', { name: 'Monday' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Thursday' }));
    expect(await within(dialog).findAllByRole('listitem')).toHaveLength(5);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(backend.callsTo('recurrence:set')).toEqual([
        {
          taskId: 't1',
          rule: {
            frequency: 'weekly',
            interval: 2,
            weekdays: [1, 4],
            mode: 'schedule',
            start: '2026-11-16',
            end: null,
          },
        },
      ]),
    );
  });

  it('shows the rule of an occurrence and skips it', async () => {
    const task = makeTask({ id: 't1', seriesId: 's1', occurrenceDate: '2026-11-16' });
    const backend = detailsApi(task);
    renderWithApp(<TaskDetails taskId="t1" />);
    expect(
      await screen.findByRole('button', { name: 'Repeat: Every week on Mon' }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Skip this occurrence' }));
    await waitFor(() => expect(backend.callsTo('recurrence:skip')).toEqual([{ taskId: 't1' }]));
  });

  it('is not offered on subtasks or while Recurring tasks is off', async () => {
    detailsApi(makeTask({ id: 't1', parentTaskId: 'p0' }));
    const { unmount } = renderWithApp(<TaskDetails taskId="t1" />);
    expect(await screen.findByLabelText('Priority')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Repeat:/ })).toBeNull();
    unmount();
    detailsApi(makeTask({ id: 't1', seriesId: 's1' }), { recurrence: false });
    renderWithApp(<TaskDetails taskId="t1" />);
    expect(await screen.findByLabelText('Priority')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Repeat:/ })).toBeNull());
    expect(screen.queryByRole('button', { name: 'Skip this occurrence' })).toBeNull();
  });
});

describe('repeat badges', () => {
  it('marks occurrences and skipped ones in task rows', async () => {
    installApi();
    renderWithApp(
      <ul>
        <TaskRow task={makeTask({ title: 'Water plants', seriesId: 's1' })} today="2026-11-16" />
        <TaskRow
          task={makeTask({
            title: 'Old sync',
            seriesId: 's1',
            skippedAt: '2026-11-10T09:00:00.000Z',
            statusCategory: 'cancelled',
          })}
          today="2026-11-16"
        />
      </ul>,
    );
    expect((await screen.findAllByRole('img', { name: 'Repeats' })).length).toBe(2);
    expect(screen.getByText('Skipped')).toBeInTheDocument();
  });
});
