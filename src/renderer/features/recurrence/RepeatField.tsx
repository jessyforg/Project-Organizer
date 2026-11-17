import { useId, useState, type FormEvent } from 'react';
import { Repeat } from 'lucide-react';
import type { Task } from '@shared/domain';
import {
  describeRule,
  formatRuleDate,
  FREQUENCIES,
  plusDays,
  weekday,
  type Frequency,
  type RecurrenceRule,
  type RepeatMode,
  type SeriesInfo,
} from '@shared/recurrence';
import type { Result } from '@shared/result';
import { useInvalidate, useQuery } from '../../app/data';
import { useFeature } from '../../app/features';
import { useToast } from '../../app/toasts';
import { Dialog } from '../../components/ui';
import { localToday } from '../../lib/format';

const FREQUENCY_LABEL: Record<Frequency, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
};
const UNIT: Record<Frequency, string> = {
  daily: 'days',
  weekly: 'weeks',
  monthly: 'months',
  yearly: 'years',
};
/** Monday first; values are 0 = Sunday … 6 = Saturday. */
const WEEKDAYS = [
  [1, 'Mon', 'Monday'],
  [2, 'Tue', 'Tuesday'],
  [3, 'Wed', 'Wednesday'],
  [4, 'Thu', 'Thursday'],
  [5, 'Fri', 'Friday'],
  [6, 'Sat', 'Saturday'],
  [0, 'Sun', 'Sunday'],
] as const;
const mondayFirst = (a: number, b: number) => ((a + 6) % 7) - ((b + 6) % 7);

const noSeries = (): Promise<Result<SeriesInfo | null>> =>
  Promise.resolve({ ok: true, data: null });

/**
 * The Repeat field in task details (L3.1–L3.2, ADR-0028): what the task repeats on, a dialog to
 * change it, and "Skip this occurrence" for an open occurrence. Top-level tasks only.
 */
export function RepeatField({ task }: { task: Task }) {
  const on = useFeature('recurrence');
  const invalidate = useInvalidate();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const series = useQuery(`series:${task.seriesId ?? 'none'}`, () =>
    task.seriesId ? window.api.recurrence.get({ seriesId: task.seriesId }) : noSeries(),
  );
  if (!on || task.parentTaskId !== null) return null;
  const info = series.data ?? null;
  const text = info
    ? info.stoppedAt
      ? 'Stopped repeating'
      : describeRule(info.rule)
    : 'Does not repeat';
  const open = task.statusCategory === 'todo' || task.statusCategory === 'in_progress';

  const skip = async () => {
    const result = await window.api.recurrence.skip({ taskId: task.id });
    if (!result.ok) toast({ message: result.error.message, tone: 'error' });
    else toast({ message: 'Occurrence skipped.' });
    invalidate();
  };

  return (
    <div className="field repeat-field">
      <span className="field__label">Repeat</span>
      <div className="repeat-field__row">
        <button
          type="button"
          className="btn repeat-field__button"
          aria-label={`Repeat: ${text}`}
          onClick={() => setEditing(true)}
        >
          <Repeat aria-hidden /> {text}
        </button>
        {task.seriesId && open && (
          <button type="button" className="btn btn--quiet" onClick={() => void skip()}>
            Skip this occurrence
          </button>
        )}
      </div>
      <Dialog open={editing} onClose={() => setEditing(false)} label="Repeat">
        {editing && (
          <RepeatForm
            task={task}
            rule={info && !info.stoppedAt ? info.rule : null}
            onDone={() => setEditing(false)}
          />
        )}
      </Dialog>
    </div>
  );
}

function RepeatForm({
  task,
  rule,
  onDone,
}: {
  task: Task;
  rule: RecurrenceRule | null;
  onDone: () => void;
}) {
  const id = useId();
  const invalidate = useInvalidate();
  const start = rule?.start ?? task.dueDate ?? localToday();
  const [frequency, setFrequency] = useState<Frequency>(rule?.frequency ?? 'daily');
  const [interval, setInterval] = useState(String(rule?.interval ?? 1));
  const [weekdays, setWeekdays] = useState<number[]>(
    rule?.weekdays && rule.weekdays.length > 0 ? rule.weekdays : [weekday(start)],
  );
  const [mode, setMode] = useState<RepeatMode>(rule?.mode ?? 'schedule');
  const [ends, setEnds] = useState<'never' | 'on'>(rule?.end ? 'on' : 'never');
  const [endDate, setEndDate] = useState(rule?.end ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const count = Math.min(99, Math.max(1, Number.parseInt(interval, 10) || 1));
  const next: RecurrenceRule = {
    frequency,
    interval: count,
    ...(frequency === 'weekly' && mode === 'schedule'
      ? { weekdays: [...weekdays].sort(mondayFirst) }
      : {}),
    mode,
    start,
    end: ends === 'on' && endDate ? endDate : null,
  };
  const previewKey = JSON.stringify(next);
  const preview = useQuery(`repeat-preview:${previewKey}`, () =>
    mode === 'schedule' && (!next.end || next.end >= start)
      ? window.api.recurrence.preview({ rule: next, from: start, to: plusDays(start, 3 * 366) })
      : Promise.resolve({ ok: true as const, data: [] as string[] }),
  );

  const save = async (rule: RecurrenceRule | null) => {
    setBusy(true);
    const result = await window.api.recurrence.set({ taskId: task.id, rule });
    setBusy(false);
    if (!result.ok) return setError(result.error.message);
    invalidate();
    onDone();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ends === 'on' && (!endDate || endDate < start)) {
      return setError(`Choose an end date on or after ${formatRuleDate(start)}.`);
    }
    void save(next);
  };
  const toggleDay = (day: number) =>
    setWeekdays((days) =>
      days.includes(day)
        ? days.length > 1
          ? days.filter((d) => d !== day)
          : days
        : [...days, day],
    );

  return (
    <form className="dialog__form repeat-form" onSubmit={submit} noValidate>
      <h2>Repeat</h2>
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
      {!task.dueDate && (
        <p className="muted small">
          This task has no due date, so it will be due on {formatRuleDate(start)}.
        </p>
      )}
      <div className="task-details__grid">
        <div className="field">
          <label htmlFor={`${id}-frequency`}>Frequency</label>
          <select
            id={`${id}-frequency`}
            className="select"
            value={frequency}
            onChange={(e) => setFrequency(e.target.value as Frequency)}
          >
            {FREQUENCIES.map((f) => (
              <option key={f} value={f}>
                {FREQUENCY_LABEL[f]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-every`}>Every</label>
          <span className="repeat-form__every">
            <input
              id={`${id}-every`}
              className="input"
              type="number"
              min={1}
              max={99}
              value={interval}
              aria-describedby={`${id}-unit`}
              onChange={(e) => setInterval(e.target.value)}
            />
            <span id={`${id}-unit`}>{UNIT[frequency]}</span>
          </span>
        </div>
      </div>
      <fieldset className="field repeat-form__group">
        <legend className="field__label">Repeat</legend>
        <label>
          <input
            type="radio"
            name={`${id}-mode`}
            checked={mode === 'schedule'}
            onChange={() => setMode('schedule')}
          />
          On a schedule
        </label>
        <label>
          <input
            type="radio"
            name={`${id}-mode`}
            checked={mode === 'completion'}
            onChange={() => setMode('completion')}
          />
          After I complete it
        </label>
      </fieldset>
      {frequency === 'weekly' && mode === 'schedule' && (
        <div className="field">
          <span className="field__label" id={`${id}-days`}>
            On
          </span>
          <div className="repeat-form__days" role="group" aria-labelledby={`${id}-days`}>
            {WEEKDAYS.map(([day, short, long]) => (
              <button
                key={day}
                type="button"
                className="chip"
                aria-label={long}
                aria-pressed={weekdays.includes(day)}
                onClick={() => toggleDay(day)}
              >
                {short}
              </button>
            ))}
          </div>
        </div>
      )}
      <fieldset className="field repeat-form__group">
        <legend className="field__label">Ends</legend>
        <label>
          <input
            type="radio"
            name={`${id}-ends`}
            checked={ends === 'never'}
            onChange={() => setEnds('never')}
          />
          Never
        </label>
        <label>
          <input
            type="radio"
            name={`${id}-ends`}
            checked={ends === 'on'}
            onChange={() => setEnds('on')}
          />
          On
        </label>
        {ends === 'on' && (
          <input
            className="input"
            type="date"
            aria-label="End date"
            min={start}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        )}
      </fieldset>
      <section aria-labelledby={`${id}-preview`} className="repeat-form__preview">
        <h3 id={`${id}-preview`} className="field__label">
          {mode === 'schedule' ? 'Next dates' : 'Next date'}
        </h3>
        {mode === 'schedule' ? (
          <ul>
            {(preview.data ?? []).slice(0, 5).map((date) => (
              <li key={date}>{formatRuleDate(date)}</li>
            ))}
          </ul>
        ) : (
          <p className="muted small">The next one is made when you complete this one.</p>
        )}
        <p className="muted small">{describeRule(next)}</p>
      </section>
      <div className="dialog__actions">
        {rule && (
          <button
            type="button"
            className="btn dialog__actions-start"
            disabled={busy}
            onClick={() => void save(null)}
          >
            Stop repeating
          </button>
        )}
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy}>
          Save
        </button>
      </div>
    </form>
  );
}

/** A small repeat mark for rows and cards, and "Skipped" for a skipped occurrence. */
export function RepeatBadge({ task }: { task: Task }) {
  const on = useFeature('recurrence');
  if (!on || task.seriesId === null) return null;
  return (
    <>
      <span className="repeat-badge" role="img" aria-label="Repeats" title="Repeats">
        <Repeat aria-hidden />
      </span>
      {task.skippedAt && <span className="label">Skipped</span>}
    </>
  );
}
