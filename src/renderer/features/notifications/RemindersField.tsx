import { useId, useState } from 'react';
import { AlarmClock, Plus, X } from 'lucide-react';
import { NOTIFICATION_DEFAULTS, type Reminder, type Task } from '@shared/domain';
import { useInvalidate, useQuery } from '../../app/data';
import { useToast } from '../../app/toasts';

const WHEN: { days: number; label: string }[] = [
  { days: 0, label: 'On the day' },
  { days: 1, label: '1 day before' },
  { days: 2, label: '2 days before' },
  { days: 7, label: '1 week before' },
];

/** "On the day at 08:30", "1 day before at 09:00", "10 days before at 07:00". */
export function describeReminder(r: Pick<Reminder, 'daysBefore' | 'time'>): string {
  const when =
    r.daysBefore === 0
      ? 'On the day'
      : r.daysBefore === 7
        ? '1 week before'
        : `${r.daysBefore} ${r.daysBefore === 1 ? 'day' : 'days'} before`;
  return `${when} at ${r.time}`;
}

const STATE: Partial<Record<NonNullable<Reminder['outcome']>, string>> = {
  shown: 'Sent',
  missed: 'Missed',
};

/** Task details: reminders before the due date (L3.5, ADR-0029). */
export function RemindersField({ task }: { task: Task }) {
  const id = useId();
  const invalidate = useInvalidate();
  const toast = useToast();
  const reminders = useQuery(`reminders:${task.id}:${task.dueDate ?? ''}`, () =>
    window.api.reminders.list({ taskId: task.id }),
  );
  const settings = useQuery('settings', () => window.api.settings.get());
  const defaultTime = (settings.data?.notifications ?? NOTIFICATION_DEFAULTS).defaultTime;
  const [adding, setAdding] = useState<{ days: number; time: string } | null>(null);

  const run = async (promise: Promise<{ ok: boolean; error?: { message: string } }>) => {
    const result = await promise;
    if (!result.ok && result.error) toast({ message: result.error.message, tone: 'error' });
    invalidate();
    return result.ok;
  };

  const add = async () => {
    if (!adding) return;
    const ok = await run(
      window.api.reminders.add({ taskId: task.id, daysBefore: adding.days, time: adding.time }),
    );
    if (ok) setAdding(null);
  };

  const list = reminders.data ?? [];
  return (
    <div className="field" role="group" aria-labelledby={`${id}-label`}>
      <span id={`${id}-label`} className="field__label">
        Reminders
      </span>
      {list.length > 0 && (
        <ul className="mini-list">
          {list.map((r) => {
            const text = describeReminder(r);
            const state = r.outcome ? STATE[r.outcome] : undefined;
            return (
              <li key={r.id}>
                <AlarmClock aria-hidden width={15} height={15} className="muted" />
                <span>{text}</span>
                {state && <span className="label">{state}</span>}
                <button
                  type="button"
                  className="btn btn--quiet btn--icon btn--small"
                  aria-label={`Remove reminder ${text.replace(/^O/, 'o')}`}
                  onClick={() => void run(window.api.reminders.remove({ id: r.id }))}
                >
                  <X aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {task.dueDate === null && <p className="field__hint">Add a due date to set reminders.</p>}
      {task.dueDate !== null && !adding && (
        <div>
          <button
            type="button"
            className="btn btn--small"
            onClick={() => setAdding({ days: 0, time: defaultTime })}
          >
            <Plus aria-hidden /> Add reminder
          </button>
        </div>
      )}
      {task.dueDate !== null && adding && (
        <div className="reminder-add">
          <label className="visually-hidden" htmlFor={`${id}-when`}>
            When
          </label>
          <select
            id={`${id}-when`}
            className="select"
            value={adding.days}
            onChange={(e) => setAdding({ ...adding, days: Number(e.target.value) })}
          >
            {WHEN.map((w) => (
              <option key={w.days} value={w.days}>
                {w.label}
              </option>
            ))}
          </select>
          <label className="visually-hidden" htmlFor={`${id}-time`}>
            Time
          </label>
          <input
            id={`${id}-time`}
            className="input"
            type="time"
            value={adding.time}
            onChange={(e) => setAdding({ ...adding, time: e.target.value })}
          />
          <button
            type="button"
            className="btn btn--primary btn--small"
            disabled={!/^\d{2}:\d{2}$/.test(adding.time)}
            onClick={() => void add()}
          >
            Add
          </button>
          <button
            type="button"
            className="btn btn--quiet btn--small"
            onClick={() => setAdding(null)}
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
