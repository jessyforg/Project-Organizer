import { useState } from 'react';
import type { StartupState } from '@shared/types';
import { useQuery } from '../../app/data';
import { useToast } from '../../app/toasts';
import { ErrorNotice } from '../../components/ui';

/** Opening Katha at sign-in (ADR-0030). It belongs to Windows, not to a profile. */
export function StartupPanel() {
  const startup = useQuery('startup', () => window.api.app.getStartup());
  const toast = useToast();
  const [changed, setChanged] = useState<StartupState | null>(null);
  const state = changed ?? startup.data;

  const toggle = async (openAtLogin: boolean) => {
    setChanged({ available: true, openAtLogin });
    const result = await window.api.app.setStartup({ openAtLogin });
    // What Windows reports afterwards, which can differ from what was asked.
    setChanged(result.ok ? result.data : null);
    if (!result.ok) toast({ message: result.error.message, tone: 'error' });
  };

  return (
    <section className="panel settings-card" aria-labelledby="startup-heading">
      <div className="settings-card__intro">
        <h2 id="startup-heading">Startup</h2>
        <p>This applies to every profile on this computer.</p>
      </div>
      {startup.error && <ErrorNotice error={startup.error} onRetry={startup.reload} />}
      {state && (
        <div className="feature-row">
          <label className="feature-row__label">
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={state.openAtLogin}
              disabled={!state.available}
              aria-describedby="startup-description"
              onChange={(e) => void toggle(e.target.checked)}
            />
            Open Katha when Windows starts
          </label>
          <p id="startup-description" className="muted small feature-row__description">
            {state.available
              ? 'Katha opens after you sign in to Windows.'
              : 'This works only in the installed app, not in a development build.'}
          </p>
        </div>
      )}
    </section>
  );
}
