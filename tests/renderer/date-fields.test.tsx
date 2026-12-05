import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { QuickAddForm } from '../../src/renderer/app/quick-add';
import { TaskDetails } from '../../src/renderer/features/tasks/TaskDetails';
import { addDays } from '../../src/renderer/lib/calendar';
import { localToday } from '../../src/renderer/lib/format';
import { fail, installApi, makeTask, ok, renderWithApp, STATUSES } from './harness';

async function openTask(overrides: Parameters<typeof makeTask>[0] = {}, refuse = false) {
  let task = makeTask(overrides);
  const backend = installApi({
    'tasks:get': () => ok(task),
    'statuses:list': () => ok(STATUSES),
    'milestones:list': () => ok([]),
    'customFields:list': () => ok([]),
    'links:mentionedIn': () => ok([]),
    'tasks:update': (patch) => {
      if (refuse) return fail('The start date must be on or before the due date.');
      task = { ...task, ...patch };
      return ok({ task, notices: [] });
    },
  });
  renderWithApp(<TaskDetails taskId={task.id} />);
  const due = await screen.findByLabelText<HTMLInputElement>('Due date');
  return { task, backend, due };
}

/** What Chromium sends while the year 2026 is typed: a complete date after every digit. */
function typeYear(input: HTMLElement) {
  for (const value of ['0002-12-07', '0020-12-07', '0202-12-07', '2026-12-07']) {
    fireEvent.keyDown(input, { key: value.slice(3, 4) });
    fireEvent.change(input, { target: { value } });
  }
}

describe('date fields in task details', () => {
  it.each([
    ['Due date', 'dueDate'],
    ['Start date', 'startDate'],
  ])('%s saves once, when typing is finished', async (label, key) => {
    const { task, backend } = await openTask();
    const input = screen.getByLabelText(label);
    typeYear(input);
    expect(backend.callsTo('tasks:update')).toEqual([]);
    fireEvent.blur(input);
    await waitFor(() =>
      expect(backend.callsTo('tasks:update')).toEqual([{ id: task.id, [key]: '2026-12-07' }]),
    );
  });

  it('saves on Enter', async () => {
    const { backend, due } = await openTask();
    due.focus();
    typeYear(due);
    fireEvent.keyDown(due, { key: 'Enter' });
    await waitFor(() => expect(backend.callsTo('tasks:update')).toHaveLength(1));
  });

  it('saves at once when a date is picked from the calendar', async () => {
    const { task, backend, due } = await openTask();
    fireEvent.change(due, { target: { value: '2026-12-09' } });
    await waitFor(() =>
      expect(backend.callsTo('tasks:update')).toEqual([{ id: task.id, dueDate: '2026-12-09' }]),
    );
  });

  it('explains an unfinished year instead of saving it', async () => {
    const { backend, due } = await openTask();
    fireEvent.keyDown(due, { key: '2' });
    fireEvent.change(due, { target: { value: '0202-12-07' } });
    fireEvent.blur(due);
    expect(await screen.findByText('Use a year from 1900 onwards.')).toBeInTheDocument();
    expect(due).toHaveAccessibleDescription('Use a year from 1900 onwards.');
    expect(backend.callsTo('tasks:update')).toEqual([]);
  });

  it('keeps the saved date when only part of a new one was typed', async () => {
    const { backend, due } = await openTask({ dueDate: '2026-12-07' });
    // Chromium reports a half-empty date as an empty value with "bad input".
    fireEvent.keyDown(due, { key: 'Backspace' });
    fireEvent.change(due, { target: { value: '' } });
    Object.defineProperty(due, 'validity', { value: { badInput: true }, configurable: true });
    fireEvent.blur(due);
    expect(await screen.findByText('Enter the whole date, or clear it.')).toBeInTheDocument();
    expect(backend.callsTo('tasks:update')).toEqual([]);
  });

  it('clears the date', async () => {
    const { task, backend, due } = await openTask({ dueDate: '2026-12-07' });
    fireEvent.keyDown(due, { key: 'Delete' });
    fireEvent.change(due, { target: { value: '' } });
    fireEvent.blur(due);
    await waitFor(() =>
      expect(backend.callsTo('tasks:update')).toEqual([{ id: task.id, dueDate: null }]),
    );
  });

  it('Escape puts the saved date back', async () => {
    const { backend, due } = await openTask({ dueDate: '2026-12-07' });
    fireEvent.keyDown(due, { key: '9' });
    fireEvent.change(due, { target: { value: '2026-12-09' } });
    fireEvent.keyDown(due, { key: 'Escape' });
    expect(due).toHaveValue('2026-12-07');
    fireEvent.blur(due);
    expect(backend.callsTo('tasks:update')).toEqual([]);
  });

  it('goes back to the saved date when saving is refused', async () => {
    const { due } = await openTask({ dueDate: '2026-12-07' }, true);
    fireEvent.change(due, { target: { value: '2026-12-01' } });
    await waitFor(() => expect(due).toHaveValue('2026-12-07'));
  });
});

describe('due in a number of days', () => {
  it('shows the days left and sets the due date counted from today', async () => {
    const today = localToday();
    const { task, backend } = await openTask({ dueDate: addDays(today, 3) });
    const days = screen.getByLabelText('Due in (days)');
    expect(days).toHaveValue(3);
    await userEvent.clear(days);
    await userEvent.type(days, '14');
    expect(backend.callsTo('tasks:update')).toEqual([]);
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(backend.callsTo('tasks:update')).toEqual([
        { id: task.id, dueDate: addDays(today, 14) },
      ]),
    );
    await waitFor(() => expect(screen.getByLabelText('Due date')).toHaveValue(addDays(today, 14)));
  });

  it('accepts 0 for today', async () => {
    const { task, backend } = await openTask();
    await userEvent.type(screen.getByLabelText('Due in (days)'), '0{Enter}');
    await waitFor(() =>
      expect(backend.callsTo('tasks:update')).toEqual([{ id: task.id, dueDate: localToday() }]),
    );
  });

  it.each(['-2', '1.5', '99999'])('ignores %s', async (text) => {
    const { backend } = await openTask();
    const days = screen.getByLabelText('Due in (days)');
    await userEvent.type(days, text);
    await userEvent.tab();
    expect(backend.callsTo('tasks:update')).toEqual([]);
    expect(days).toHaveValue(null);
  });

  it('is empty for an overdue task, and leaving it untouched changes nothing', async () => {
    const { backend } = await openTask({ dueDate: addDays(localToday(), -2) });
    const days = screen.getByLabelText('Due in (days)');
    expect(days).toHaveValue(null);
    await userEvent.click(days);
    await userEvent.tab();
    expect(backend.callsTo('tasks:update')).toEqual([]);
  });

  it('fills the due date of a new task', async () => {
    const backend = installApi({ 'tasks:create': () => ok(makeTask()) });
    renderWithApp(<QuickAddForm initialProjectId="" onDone={() => undefined} />);
    await userEvent.type(screen.getByLabelText('Title'), 'Pay rent');
    await userEvent.type(screen.getByLabelText('Due in (days)'), '10');
    const due = addDays(localToday(), 10);
    expect(screen.getByLabelText('Due date')).toHaveValue(due);
    await userEvent.keyboard('{Enter}');
    expect(backend.callsTo('tasks:create')).toEqual([{ title: 'Pay rent', dueDate: due }]);
  });
});
