import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import {
  NOTIFICATION_DEFAULTS,
  type AppNotification,
  type Reminder,
} from '../../src/shared/domain';
import { useNavigation } from '../../src/renderer/app/navigation';
import { NotificationBell } from '../../src/renderer/features/notifications/NotificationBell';
import { NotificationsPanel } from '../../src/renderer/features/settings/NotificationsPanel';
import { TaskDetails } from '../../src/renderer/features/tasks/TaskDetails';
import { installApi, makeTask, ok, renderWithApp, SETTINGS_DEFAULTS, STATUSES } from './harness';

const entry = (over: Partial<AppNotification>): AppNotification => ({
  id: crypto.randomUUID(),
  kind: 'reminder',
  priority: 'normal',
  taskId: 't1',
  title: 'Pay rent',
  body: 'Due today in Home',
  createdAt: new Date().toISOString(),
  shownAt: null,
  readAt: null,
  ...over,
});

/** Shows which task the navigation has open. */
function OpenTask() {
  const { openTaskId } = useNavigation();
  return <output aria-label="Open task">{openTaskId ?? 'none'}</output>;
}

function show(entries: AppNotification[], settings = SETTINGS_DEFAULTS) {
  const backend = installApi({
    'settings:get': () => ok(settings),
    'notifications:unreadCount': () => ok(entries.filter((e) => e.readAt === null).length),
    'notifications:list': () => ok(entries),
  });
  renderWithApp(
    <>
      <NotificationBell />
      <OpenTask />
    </>,
  );
  return backend;
}

describe('the bell and the notification centre (L3.6)', () => {
  it('names the unread count, and opens the centre in its order', async () => {
    show([
      entry({ title: 'Send invoice', kind: 'missed', priority: 'high' }),
      entry({ title: 'Pay rent' }),
      entry({ title: 'Water plants', readAt: new Date().toISOString() }),
    ]);
    const bell = await screen.findByRole('button', { name: 'Notifications, 2 unread' });
    await userEvent.click(bell);
    const centre = screen.getByRole('dialog', { name: 'Notifications' });
    const rows = within(centre).getAllByRole('listitem');
    expect(rows.map((r) => within(r).getByRole('button').textContent)).toEqual([
      expect.stringContaining('Send invoice'),
      expect.stringContaining('Pay rent'),
      expect.stringContaining('Water plants'),
    ]);
    expect(within(rows[0]!).getByText('Missed')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('Unread')).toBeInTheDocument();
    expect(within(rows[2]!).queryByText('Unread')).not.toBeInTheDocument();
  });

  it('opens an entry’s task and marks it read', async () => {
    const first = entry({ taskId: 'task-7' });
    const backend = show([first]);
    await userEvent.click(await screen.findByRole('button', { name: /^Notifications/ }));
    await userEvent.click(screen.getByRole('button', { name: /Pay rent/ }));
    expect(backend.callsTo('notifications:markRead')).toEqual([{ ids: [first.id] }]);
    expect(screen.getByLabelText('Open task')).toHaveTextContent('task-7');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('marks all as read, and clears read entries', async () => {
    const backend = show([entry({})]);
    await userEvent.click(await screen.findByRole('button', { name: /^Notifications/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Mark all as read' }));
    expect(backend.callsTo('notifications:markRead')).toEqual([{ ids: 'all' }]);
    await userEvent.click(screen.getByRole('button', { name: 'Clear read' }));
    expect(backend.callsTo('notifications:clearRead')).toHaveLength(1);
  });

  it('says when there is nothing', async () => {
    show([]);
    await userEvent.click(await screen.findByRole('button', { name: 'Notifications' }));
    expect(screen.getByText('No notifications.')).toBeInTheDocument();
  });

  it('is hidden while Reminders is switched off', async () => {
    const backend = show([entry({})], { ...SETTINGS_DEFAULTS, features: { reminders: false } });
    await waitFor(() => expect(backend.callsTo('settings:get').length).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: /^Notifications/ })).not.toBeInTheDocument();
  });
});

describe('reminders in task details (L3.5)', () => {
  const reminder: Reminder = {
    id: 'r1',
    daysBefore: 1,
    time: '09:00',
    fireAt: '2026-03-11T09:00:00.000Z',
    firedAt: null,
    outcome: null,
  };

  async function openTask(dueDate: string | null, reminders = [reminder]) {
    const task = makeTask({ dueDate });
    const backend = installApi({
      'tasks:get': () => ok(task),
      'statuses:list': () => ok(STATUSES),
      'milestones:list': () => ok([]),
      'customFields:list': () => ok([]),
      'links:mentionedIn': () => ok([]),
      'reminders:list': () => ok(reminders),
      'reminders:add': () => ok(reminders),
      'reminders:remove': () => ok([]),
    });
    renderWithApp(<TaskDetails taskId={task.id} />);
    const field = await screen.findByRole('group', { name: 'Reminders' });
    return { task, backend, field };
  }

  it('lists reminders and adds one', async () => {
    const { task, backend, field } = await openTask('2026-03-12');
    expect(await within(field).findByText('1 day before at 09:00')).toBeInTheDocument();
    await userEvent.click(within(field).getByRole('button', { name: 'Add reminder' }));
    await userEvent.selectOptions(within(field).getByLabelText('When'), '1 day before');
    const time = within(field).getByLabelText('Time');
    await userEvent.clear(time);
    await userEvent.type(time, '08:30');
    await userEvent.click(within(field).getByRole('button', { name: 'Add' }));
    expect(backend.callsTo('reminders:add')).toEqual([
      { taskId: task.id, daysBefore: 1, time: '08:30' },
    ]);
  });

  it('removes a reminder', async () => {
    const { backend, field } = await openTask('2026-03-12');
    await userEvent.click(
      await within(field).findByRole('button', { name: 'Remove reminder 1 day before at 09:00' }),
    );
    expect(backend.callsTo('reminders:remove')).toEqual([{ id: 'r1' }]);
  });

  it('asks for a due date first', async () => {
    const { field } = await openTask(null, []);
    expect(within(field).getByText('Add a due date to set reminders.')).toBeInTheDocument();
    expect(within(field).queryByRole('button', { name: 'Add reminder' })).not.toBeInTheDocument();
  });

  it('says whether a past reminder was sent or missed', async () => {
    const { field } = await openTask('2026-03-12', [
      { ...reminder, firedAt: 'x', outcome: 'shown' },
      { ...reminder, id: 'r2', daysBefore: 0, firedAt: 'x', outcome: 'missed' },
    ]);
    expect(await within(field).findByText('Sent')).toBeInTheDocument();
    expect(within(field).getByText('Missed')).toBeInTheDocument();
  });
});

describe('Settings → Notifications (L3.6)', () => {
  it('saves the overdue summary switch with the other preferences', async () => {
    const backend = installApi({
      'settings:update': (patch) => ok({ ...SETTINGS_DEFAULTS, ...patch }),
    });
    renderWithApp(<NotificationsPanel />);
    await userEvent.click(
      await screen.findByRole('switch', { name: 'Daily summary of overdue tasks' }),
    );
    expect(backend.callsTo('settings:update')).toEqual([
      { notifications: { ...NOTIFICATION_DEFAULTS, overdueSummary: true } },
    ]);
  });

  it('is hidden while Reminders is switched off', async () => {
    installApi({
      'settings:get': () => ok({ ...SETTINGS_DEFAULTS, features: { reminders: false } }),
    });
    renderWithApp(<NotificationsPanel />);
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Notifications' })).not.toBeInTheDocument(),
    );
  });
});
