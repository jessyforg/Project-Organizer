import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { DATE_TOO_EARLY, MAX_DATE, MIN_DATE } from '@shared/domain';
import { addDays } from '../lib/calendar';
import { daysBetween, localToday } from '../lib/format';

/** Ten years; more is almost certainly a slip. */
const MAX_DAYS = 3650;

/**
 * A date that saves itself (ADR-0030). While a year is typed, the browser reports a complete date
 * after every digit (0002, 0020, 0202, 2026), so typing saves only on Enter or on leaving the
 * field. A date picked from the calendar saves at once.
 */
export function DateField({
  label,
  value,
  onSave,
}: {
  label: string;
  value: string | null;
  /** Answers false when the date was not saved; the field then shows the saved one again. */
  onSave: (value: string | null) => Promise<boolean>;
}) {
  const id = useId();
  const saved = value ?? '';
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const typing = useRef(false);
  /** The draft already sent, so leaving the field before the reload does not send it again. */
  const sent = useRef<string | null>(null);

  // Adopt the saved date whenever it changes.
  const [seen, setSeen] = useState(saved);
  if (seen !== saved) {
    setSeen(saved);
    setDraft(null);
    setError(null);
  }

  const save = (next: string) => {
    if (next === saved) {
      setDraft(null);
      setError(null);
      return;
    }
    if (next === sent.current) return;
    if (next !== '' && next < MIN_DATE) {
      setError(DATE_TOO_EARLY);
      return;
    }
    setError(null);
    sent.current = next;
    void onSave(next === '' ? null : next).then((ok) => {
      if (ok) return;
      sent.current = null;
      setDraft(null);
    });
  };

  const finish = (input: HTMLInputElement) => {
    typing.current = false;
    if (input.validity.badInput) setError('Enter the whole date, or clear it.');
    else if (draft !== null) save(draft);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    if (event.key === 'Enter') {
      event.preventDefault();
      input.blur();
      return;
    }
    if (event.key === 'Escape') {
      // With nothing to undo, Escape closes the panel as usual.
      if (draft === null && !input.validity.badInput) return;
      event.stopPropagation();
      input.value = saved;
      setDraft(null);
      setError(null);
      return;
    }
    typing.current = true;
  };

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="input"
        type="date"
        min={MIN_DATE}
        max={MAX_DATE}
        value={draft ?? saved}
        aria-invalid={error !== null}
        aria-describedby={error ? `${id}-error` : undefined}
        onPointerDown={() => {
          typing.current = false;
        }}
        onKeyDown={onKeyDown}
        onChange={(event) => {
          const next = event.target.value;
          sent.current = null;
          setDraft(next);
          setError(null);
          if (!typing.current) save(next);
        }}
        onBlur={(event) => finish(event.currentTarget)}
      />
      {error && (
        <p id={`${id}-error`} className="field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function parseDays(text: string): number | null {
  if (!/^\d{1,4}$/.test(text)) return null;
  const days = Number(text);
  return days <= MAX_DAYS ? days : null;
}

/**
 * Sets a due date by the number of days from today, and shows the days left (ADR-0030). It is
 * another view of the same date, so nothing extra is stored.
 */
export function DueInDays({
  value,
  onChange,
  whileTyping = false,
}: {
  value: string | null;
  /** May answer false when the date was not saved. */
  onChange: (value: string) => void | Promise<boolean>;
  /** For forms with their own save button: the date follows every digit, and Enter submits. */
  whileTyping?: boolean;
}) {
  const id = useId();
  const today = localToday();
  const left = value ? daysBetween(today, value) : -1;
  const shown = left >= 0 ? String(left) : '';
  const [draft, setDraft] = useState<string | null>(null);
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(null);
  }

  const apply = (text: string): boolean => {
    const days = parseDays(text);
    if (days === null || days === left) return false;
    void Promise.resolve(onChange(addDays(today, days))).then((ok) => {
      if (ok === false) setDraft(null);
    });
    return true;
  };

  return (
    <div className="field">
      <label htmlFor={id}>Due in (days)</label>
      <input
        id={id}
        className="input"
        type="number"
        inputMode="numeric"
        min={0}
        max={MAX_DAYS}
        step={1}
        value={draft ?? shown}
        onChange={(event) => {
          setDraft(event.target.value);
          if (whileTyping) apply(event.target.value);
        }}
        onBlur={() => {
          if (draft !== null && (whileTyping || !apply(draft))) setDraft(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !whileTyping) {
            event.preventDefault();
            event.currentTarget.blur();
          }
          if (event.key === 'Escape' && draft !== null && !whileTyping) {
            event.stopPropagation();
            setDraft(null);
          }
        }}
      />
    </div>
  );
}
