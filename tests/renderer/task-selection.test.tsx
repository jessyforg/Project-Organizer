import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { SelectableTaskList } from '../../src/renderer/features/tasks/SelectableTaskList';
import { AppProviders, fail, installApi, makeTask, ok, renderWithApp, STATUSES } from './harness';

const tasks = [
  makeTask({ title: 'Plan it' }),
  makeTask({ title: 'Build it', statusId: 's-doing', statusCategory: 'in_progress' }),
  makeTask({ title: 'Shipped', statusId: 's-done', statusCategory: 'done' }),
];

const list = (shown = tasks) => (
  <SelectableTaskList
    label="Tasks"
    today="2026-03-10"
    grouping={{ kind: 'statuses', statuses: STATUSES }}
    tasks={shown}
  />
);

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('choosing tasks to copy', () => {
  it('copies the chosen tasks in list order, then leaves select mode', async () => {
    const backend = installApi({ 'tasks:copyMarkdown': () => ok(null) });
    renderWithApp(list());
    await click('Select tasks');
    expect(screen.getByRole('button', { name: 'Copy as Markdown' })).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select: Build it' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select: Plan it' }));
    expect(screen.getByText('2 tasks selected')).toBeInTheDocument();
    await click('Copy as Markdown');
    expect(backend.callsTo('tasks:copyMarkdown')).toEqual([{ ids: [tasks[0]!.id, tasks[1]!.id] }]);
    expect(await screen.findByText('2 tasks copied as Markdown.')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /^Select:/ })).not.toBeInTheDocument();
  });

  it('does not complete or open tasks while selecting', async () => {
    const backend = installApi();
    renderWithApp(list());
    await click('Select tasks');
    expect(screen.queryByRole('checkbox', { name: /^Done:/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByText('Plan it'));
    expect(screen.getByRole('checkbox', { name: 'Select: Plan it' })).toBeChecked();
    expect(backend.callsTo('tasks:setCompleted')).toEqual([]);
  });

  it('selects all, with done tasks in view, and clears again', async () => {
    installApi();
    renderWithApp(list());
    await click('Select tasks');
    expect(within(screen.getByRole('list', { name: 'Done' })).getByText('Shipped')).toBeVisible();
    await click('Select all');
    expect(screen.getByText('3 tasks selected')).toBeInTheDocument();
    await click('Clear');
    expect(screen.getByText('0 tasks selected')).toBeInTheDocument();
  });

  it('never copies a chosen task that has left the list', async () => {
    const backend = installApi({ 'tasks:copyMarkdown': () => ok(null) });
    const { rerender } = renderWithApp(list());
    await click('Select tasks');
    await click('Select all');
    rerender(<AppProviders>{list(tasks.slice(0, 1))}</AppProviders>);
    expect(screen.getByText('1 task selected')).toBeInTheDocument();
    await click('Copy as Markdown');
    expect(backend.callsTo('tasks:copyMarkdown')).toEqual([{ ids: [tasks[0]!.id] }]);
  });

  it('keeps the selection and says why when copying fails', async () => {
    installApi({ 'tasks:copyMarkdown': () => fail('This task no longer exists.') });
    renderWithApp(list());
    await click('Select tasks');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select: Plan it' }));
    await click('Copy as Markdown');
    expect(await screen.findByText('This task no longer exists.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select: Plan it' })).toBeChecked();
  });
});
