import { useState } from 'react';
import { NOTIFICATION_DEFAULTS, type NotificationPrefs } from '@shared/domain';
import { useInvalidate, useQuery } from '../../app/data';
import { useFeatures } from '../../app/features';
import { useToast } from '../../app/toasts';

/** Settings → Notifications (L3.6, ADR-0029). Hidden while Reminders is switched off. */
export function NotificationsPanel() {
  const isOn = useFeatures();
  const settings = useQuery('settings', () => window.api.settings.get());
  const invalidate = useInvalidate();
  const toast = useToast();
  // A change shows at once and holds until newer settings arrive.
  const [chosen, setChosen] = useState<{ base: unknown; value: NotificationPrefs } | null>(null);
  const prefs =
    (chosen && chosen.base === settings.data ? chosen.value : null) ??
    settings.data?.notifications ??
    NOTIFICATION_DEFAULTS;
  if (!isOn('reminders')) return null;

  const save = async (patch: Partial<NotificationPrefs>) => {
    const next = { ...prefs, ...patch };
    setChosen({ base: settings.data, value: next });
    const result = await window.api.settings.update({ notifications: next });
    if (!result.ok) {
      toast({ message: result.error.message, tone: 'error' });
      setChosen(null);
    }
    invalidate();
  };
  const time = (key: 'overdueTime' | 'defaultTime', value: string) => {
    if (/^\d{2}:\d{2}$/.test(value)) void save({ [key]: value });
  };

  return (
    <section className="panel settings-card" aria-labelledby="notifications-heading">
      <div className="settings-card__intro">
        <h2 id="notifications-heading">Notifications</h2>
        <p>
          Reminders arrive in Katha’s notifications and, if you like, as Windows notifications.
          Closing the window keeps Katha running in the tray, so they arrive on time; quit from the
          tray menu.
        </p>
      </div>
      <ul className="feature-list">
        <li className="feature-row">
          <label className="feature-row__label">
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={prefs.windows}
              onChange={(e) => void save({ windows: e.target.checked })}
            />
            Show Windows notifications
          </label>
        </li>
        <li className="feature-row">
          <label className="feature-row__label">
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={prefs.overdueSummary}
              onChange={(e) => void save({ overdueSummary: e.target.checked })}
            />
            Daily summary of overdue tasks
          </label>
        </li>
      </ul>
      <div className="settings-times">
        {prefs.overdueSummary && (
          <div className="field">
            <label htmlFor="overdue-time">Summary time</label>
            <input
              id="overdue-time"
              className="input"
              type="time"
              value={prefs.overdueTime}
              onChange={(e) => time('overdueTime', e.target.value)}
            />
          </div>
        )}
        <div className="field">
          <label htmlFor="default-reminder-time">Default reminder time</label>
          <input
            id="default-reminder-time"
            className="input"
            type="time"
            value={prefs.defaultTime}
            onChange={(e) => time('defaultTime', e.target.value)}
          />
        </div>
      </div>
    </section>
  );
}
