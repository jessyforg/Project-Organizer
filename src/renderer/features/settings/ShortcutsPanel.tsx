import { useEffect, useState } from 'react';
import {
  normaliseCombo,
  SHORTCUT_ACTIONS,
  resolveShortcuts,
  shortcutProblem,
  type ShortcutAction,
  type ShortcutOverrides,
} from '@shared/shortcuts';
import { useInvalidate, useQuery } from '../../app/data';
import { useFeatures } from '../../app/features';
import { FIXED_SHORTCUTS, setRecordingShortcut } from '../../app/shortcuts';
import { useToast } from '../../app/toasts';

/** "Ctrl+Shift+K" as keys, with a hidden "+" so screen readers read it as typed. */
export function Keys({ keys }: { keys: string }) {
  const parts = keys === 'Ctrl++' ? ['Ctrl', '+'] : keys.split('+');
  return (
    <>
      {parts.map((k, i) => (
        <span key={`${k}-${i}`}>
          {i > 0 && <span className="visually-hidden">+</span>}
          <kbd>{k}</kbd>
        </span>
      ))}
    </>
  );
}

/** Rebind the app's shortcuts (L6.8). Keys the editor and menus use stay fixed. */
export function ShortcutsPanel() {
  const settings = useQuery('settings', () => window.api.settings.get());
  const invalidate = useInvalidate();
  const toast = useToast();
  const [recording, setRecording] = useState<ShortcutAction | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const isOn = useFeatures();
  // A change shows at once and applies until newer settings arrive, so a second change made
  // before the reload builds on the first.
  const [chosen, setChosen] = useState<{ base: unknown; value: ShortcutOverrides } | null>(null);
  const pending = chosen && chosen.base === settings.data ? chosen.value : null;
  const overrides: ShortcutOverrides = pending ?? settings.data?.shortcuts ?? {};
  const bindings = resolveShortcuts(overrides);

  const save = async (next: ShortcutOverrides) => {
    setChosen({ base: settings.data, value: next });
    const result = await window.api.settings.update({ shortcuts: next });
    if (!result.ok) {
      toast({ message: result.error.message, tone: 'error' });
      setChosen(null);
    }
    invalidate();
  };
  /** Stores only bindings that differ from their defaults. */
  const bind = (action: ShortcutAction, keys: string | null) => {
    const next: ShortcutOverrides = { ...overrides };
    const fallback = SHORTCUT_ACTIONS.find((a) => a.id === action)!.defaultKeys;
    if (keys === null || keys === fallback) delete next[action];
    else next[action] = keys;
    void save(next);
  };

  useEffect(() => {
    if (!recording) return;
    setRecordingShortcut(true);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape' && !event.ctrlKey && !event.altKey && !event.shiftKey) {
        setRecording(null);
        setProblem(null);
        return;
      }
      const keys = normaliseCombo(event);
      if (!keys) return;
      const reason = shortcutProblem(bindings, recording, keys);
      if (reason) {
        setProblem(reason);
        return;
      }
      setRecording(null);
      setProblem(null);
      // Its own keys again: nothing changes.
      if (keys !== bindings[recording]) bind(recording, keys);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      setRecordingShortcut(false);
    };
  });

  const recordingName = recording && SHORTCUT_ACTIONS.find((a) => a.id === recording)!.description;

  return (
    <section className="panel settings-card" aria-labelledby="shortcuts-heading">
      <div className="settings-card__intro">
        <h2 id="shortcuts-heading">Keyboard shortcuts</h2>
        <p>
          Press <Keys keys={bindings.help} /> anywhere to see this list. Shortcuts need Ctrl; keys
          the note editor uses cannot be taken.
        </p>
      </div>
      <p className={recordingName ? 'muted small' : 'visually-hidden'} aria-live="polite">
        {recordingName ? `Press the new shortcut for ${recordingName}, or Esc to cancel.` : ''}
      </p>
      <table className="shortcut-table shortcut-table--editable">
        <tbody>
          {SHORTCUT_ACTIONS.map((action) => {
            const isRecording = recording === action.id;
            const changed = overrides[action.id] !== undefined;
            return (
              <tr key={action.id}>
                <td>{action.description}</td>
                <td>
                  {isRecording ? (
                    <span className="shortcut-table__recording" aria-hidden="true">
                      Waiting for keys…
                    </span>
                  ) : (
                    <Keys keys={bindings[action.id]} />
                  )}
                  {isRecording && problem && (
                    <span className="field__error" role="alert">
                      {problem}
                    </span>
                  )}
                </td>
                <td className="shortcut-table__actions">
                  <button
                    type="button"
                    className="btn btn--small"
                    aria-label={`Change shortcut for ${action.description}`}
                    aria-pressed={isRecording}
                    onClick={() => {
                      setProblem(null);
                      setRecording(isRecording ? null : action.id);
                    }}
                  >
                    Change
                  </button>
                  {changed && (
                    <button
                      type="button"
                      className="btn btn--small btn--quiet"
                      aria-label={`Reset shortcut for ${action.description}`}
                      onClick={() => bind(action.id, null)}
                    >
                      Reset
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
          {FIXED_SHORTCUTS.filter((s) => !s.feature || isOn(s.feature)).map((s) => (
            <tr key={s.keys}>
              <td>{s.description}</td>
              <td>
                <Keys keys={s.keys} />
              </td>
              <td className="muted small">Fixed</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div>
        <button
          type="button"
          className="btn"
          aria-label="Reset all shortcuts"
          disabled={Object.keys(overrides).length === 0}
          onClick={() => void save({})}
        >
          Reset all
        </button>
      </div>
    </section>
  );
}
