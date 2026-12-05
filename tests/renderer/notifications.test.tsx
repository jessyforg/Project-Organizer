import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { AppNotification } from '../../src/shared/domain';
import { useNavigation } from '../../src/renderer/app/navigation';
import { NotificationBell } from '../../src/renderer/features/notifications/NotificationBell';
import { installApi, ok, renderWithApp, SETTINGS_DEFAULTS } from './harness';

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
