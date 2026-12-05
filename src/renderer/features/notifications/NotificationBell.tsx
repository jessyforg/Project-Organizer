import { useEffect, useState } from 'react';
import { AlarmClock, Bell, CircleAlert, History } from 'lucide-react';
import type { AppNotification } from '@shared/domain';
import { useInvalidate, useQuery } from '../../app/data';
import { useFeatures } from '../../app/features';
import { useNavigation } from '../../app/navigation';
import { useToast } from '../../app/toasts';
import { Dialog, EmptyState } from '../../components/ui';
import { formatTimestamp, plural } from '../../lib/format';

/** How often the unread count is refreshed, as often as reminders are checked. */
const POLL_MS = 30_000;

const KIND_ICON = { reminder: AlarmClock, overdue: CircleAlert, missed: History } as const;

/** "Just now", "5 min ago", "3 h ago", then the date. */
function ago(iso: string): string {
  const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return formatTimestamp(iso);
}

/** The sidebar's bell and the notification centre (L3.6, ADR-0029). */
export function NotificationBell() {
  const isOn = useFeatures();
  const [open, setOpen] = useState(false);
  const unread = useQuery('notifications-unread', () => window.api.notifications.unreadCount());
  const reload = unread.reload;
  useEffect(() => {
    const timer = setInterval(reload, POLL_MS);
    return () => clearInterval(timer);
  }, [reload]);
  if (!isOn('reminders')) return null;
  const count = unread.data ?? 0;

  return (
    <>
      <button
        type="button"
        className="nav__item"
        aria-label={
          count > 0 ? `Notifications, ${plural(count, 'unread', 'unread')}` : 'Notifications'
        }
        onClick={() => setOpen(true)}
      >
        <Bell aria-hidden />
        <span className="nav__label">Notifications</span>
        {count > 0 && (
          <span className="nav__badge" aria-hidden="true">
            {count}
          </span>
        )}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} label="Notifications">
        {open && <NotificationCentre onClose={() => setOpen(false)} />}
      </Dialog>
    </>
  );
}

function NotificationCentre({ onClose }: { onClose: () => void }) {
  const entries = useQuery('notifications', () => window.api.notifications.list({ limit: 100 }));
  const invalidate = useInvalidate();
  const toast = useToast();
  const { navigate, openTask } = useNavigation();
  const list = entries.data ?? [];

  const run = async (promise: Promise<{ ok: boolean; error?: { message: string } }>) => {
    const result = await promise;
    if (!result.ok && result.error) toast({ message: result.error.message, tone: 'error' });
    invalidate();
  };

  const openEntry = async (entry: AppNotification) => {
    onClose();
    if (entry.taskId) openTask(entry.taskId);
    else navigate({ name: 'tasks' });
    if (entry.readAt === null) await run(window.api.notifications.markRead({ ids: [entry.id] }));
  };

  return (
    <div className="dialog__form">
      <h2>Notifications</h2>
      {entries.data && list.length === 0 && (
        <EmptyState icon={Bell} title="No notifications.">
          Reminders you set on tasks appear here.
        </EmptyState>
      )}
      {list.length > 0 && (
        <ul className="notification-list">
          {list.map((entry) => {
            const Icon = KIND_ICON[entry.kind];
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  className={`notification${entry.readAt === null ? ' notification--unread' : ''}`}
                  onClick={() => void openEntry(entry)}
                >
                  <Icon aria-hidden className="notification__icon" />
                  <span className="notification__text">
                    <span className="notification__title">{entry.title}</span>
                    <span className="notification__body">{entry.body}</span>
                    <span className="notification__meta">
                      {entry.kind === 'missed' && <span className="label">Missed</span>}
                      {entry.priority === 'high' && entry.kind !== 'missed' && (
                        <span className="label">Important</span>
                      )}
                      {ago(entry.createdAt)}
                    </span>
                  </span>
                  {entry.readAt === null && (
                    <span className="notification__dot">
                      <span className="visually-hidden">Unread</span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className="dialog__actions">
        <button
          type="button"
          className="btn btn--quiet"
          onClick={() => {
            onClose();
            navigate({ name: 'settings' });
          }}
        >
          Notification settings…
        </button>
        <button
          type="button"
          className="btn"
          disabled={list.length === 0}
          onClick={() => void run(window.api.notifications.clearRead())}
        >
          Clear read
        </button>
        <button
          type="button"
          className="btn btn--primary"
          disabled={list.length === 0}
          onClick={() => void run(window.api.notifications.markRead({ ids: 'all' }))}
        >
          Mark all as read
        </button>
      </div>
    </div>
  );
}
