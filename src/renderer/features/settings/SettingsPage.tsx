import { useState } from 'react';
import {
  ACCENTS,
  ACTIVITY_RETENTION_DAYS,
  DENSITIES,
  normaliseSections,
  NOTIFICATION_DEFAULTS,
  TEXT_SCALES,
  SURFACES,
  THEMES,
  type Accent,
  type ActivityRetention,
  type ProfileSettings as Appearance,
  type Surface,
  type TextScale,
  type Theme,
} from '@shared/domain';
import type { ProfileSummary } from '@shared/types';
import { useInvalidate, useQuery } from '../../app/data';
import { PageHeader } from '../../components/ui';
import { applyAppearance } from '../../app/Shell';
import { useFeatures, useShortcutBindings } from '../../app/features';
import { FIXED_SHORTCUTS } from '../../app/shortcuts';
import { SHORTCUT_ACTIONS } from '@shared/shortcuts';
import { Keys, ShortcutsPanel } from './ShortcutsPanel';
import { useToast } from '../../app/toasts';
import { BackupPanel } from '../backup/BackupPanel';
import { FeaturesPanel } from './FeaturesPanel';
import { TodayPanel } from './TodayPanel';
import { ProfileSettings } from '../profiles/ProfileSettings';
import { ACCENT_PALETTES } from '@shared/palettes';
import { AboutPanel } from './AboutPanel';
import { NotificationsPanel } from './NotificationsPanel';
import { StartupPanel } from './StartupPanel';
import { TagsPanel } from './TagsPanel';

const RETENTION_LABEL: Record<ActivityRetention, string> = {
  90: '3 months',
  180: '6 months',
  365: '1 year',
  730: '2 years',
  1825: '5 years',
};

const THEME_LABEL: Record<Theme, string> = {
  system: 'Match Windows',
  light: 'Light',
  dark: 'Dark',
};

const ACCENT_LABEL: Record<Accent, string> = {
  blue: 'Blue',
  teal: 'Teal',
  green: 'Green',
  violet: 'Violet',
  rose: 'Rose',
  amber: 'Amber',
};

const SURFACE_LABEL: Record<Surface, string> = {
  cool: 'Cool grey',
  neutral: 'Neutral grey',
  warm: 'Warm',
};

const DEFAULTS: Appearance = {
  theme: 'system',
  accent: 'blue',
  surface: 'cool',
  noteOutline: false,
  activityRetentionDays: 365,
  taskTables: {},
  features: {},
  dashboardSections: normaliseSections([]),
  textScale: 100,
  density: 'standard',
  shortcuts: {},
  notifications: NOTIFICATION_DEFAULTS,
};

export function SettingsPage({
  active,
  profiles,
  onProfilesChanged,
}: {
  active: ProfileSummary;
  profiles: ProfileSummary[];
  onProfilesChanged: () => Promise<void>;
}) {
  const settings = useQuery('settings', () => window.api.settings.get());
  const invalidate = useInvalidate();
  const toast = useToast();

  // Show a choice immediately and keep it; it is undone only if saving fails.
  const [chosen, setChosen] = useState<Partial<Appearance>>({});
  const current: Appearance = { ...DEFAULTS, ...settings.data, ...chosen };

  const choose = async (patch: Partial<Appearance>) => {
    setChosen((c) => ({ ...c, ...patch }));
    applyAppearance({ ...current, ...patch });
    const result = await window.api.settings.update(patch);
    if (!result.ok) {
      toast({ message: result.error.message, tone: 'error' });
      setChosen({});
      applyAppearance({ ...DEFAULTS, ...settings.data });
    }
    invalidate();
  };

  return (
    <div className="page page--narrow">
      <PageHeader
        title="Settings"
        description="Preferences for this profile, your profiles, and backups."
      />
      <FeaturesPanel />
      <TodayPanel />
      <NotificationsPanel />
      <section className="panel settings-card" aria-labelledby="appearance-heading">
        <div className="settings-card__intro">
          <h2 id="appearance-heading">Appearance</h2>
          <p>
            Choose light or dark, or follow Windows, the colours, text size, and spacing of this
            profile. Every combination keeps text easy to read.
          </p>
        </div>
        <fieldset className="settings-choice">
          <legend>Theme</legend>
          <div className="segmented" role="radiogroup" aria-label="Theme">
            {THEMES.map((theme) => (
              <label key={theme}>
                <input
                  type="radio"
                  name="theme"
                  value={theme}
                  checked={current.theme === theme}
                  onChange={() => void choose({ theme })}
                />
                {THEME_LABEL[theme]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="settings-choice">
          <legend>Primary colour</legend>
          <div className="accent-choices" role="radiogroup" aria-label="Primary colour">
            {ACCENTS.map((accent) => (
              <label key={accent} className="accent-choice">
                <input
                  type="radio"
                  name="accent"
                  value={accent}
                  checked={current.accent === accent}
                  onChange={() => void choose({ accent })}
                />
                <span
                  className="accent-choice__dot"
                  aria-hidden="true"
                  style={{ background: ACCENT_PALETTES[accent].light.accent }}
                />
                {ACCENT_LABEL[accent]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="settings-choice">
          <legend>Secondary colour (background tone)</legend>
          <div className="segmented" role="radiogroup" aria-label="Secondary colour">
            {SURFACES.map((surface) => (
              <label key={surface}>
                <input
                  type="radio"
                  name="surface"
                  value={surface}
                  checked={current.surface === surface}
                  onChange={() => void choose({ surface })}
                />
                {SURFACE_LABEL[surface]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <label htmlFor="text-size">Text size</label>
          <select
            id="text-size"
            className="select"
            value={current.textScale}
            onChange={(e) => void choose({ textScale: Number(e.target.value) as TextScale })}
          >
            {TEXT_SCALES.map((scale) => (
              <option key={scale} value={scale}>
                {scale}%{scale === 100 ? ' (default)' : ''}
              </option>
            ))}
          </select>
        </div>
        <fieldset className="settings-choice">
          <legend>Density</legend>
          <div className="segmented" role="radiogroup" aria-label="Density">
            {DENSITIES.map((density) => (
              <label key={density}>
                <input
                  type="radio"
                  name="density"
                  value={density}
                  checked={current.density === density}
                  onChange={() => void choose({ density })}
                />
                {density === 'standard' ? 'Standard' : 'Compact'}
              </label>
            ))}
          </div>
        </fieldset>
      </section>
      <StartupPanel />
      <TagsPanel />
      <section className="panel settings-card" aria-labelledby="activity-heading">
        <div className="settings-card__intro">
          <h2 id="activity-heading">Activity history</h2>
          <p>
            Changes to tasks, projects, notes, and milestones are listed in their Activity tabs and
            on Today. Older entries are removed automatically.
          </p>
        </div>
        <div className="field">
          <label htmlFor="activity-retention">Keep activity for</label>
          <select
            id="activity-retention"
            className="select"
            value={current.activityRetentionDays}
            onChange={(e) =>
              void choose({ activityRetentionDays: Number(e.target.value) as ActivityRetention })
            }
          >
            {ACTIVITY_RETENTION_DAYS.map((days) => (
              <option key={days} value={days}>
                {RETENTION_LABEL[days]}
              </option>
            ))}
          </select>
        </div>
      </section>
      <ProfileSettings active={active} profiles={profiles} onChanged={onProfilesChanged} />
      <BackupPanel onProfilesChanged={onProfilesChanged} />
      <ShortcutsPanel />
      <AboutPanel />
    </div>
  );
}

/** Every shortcut with its current keys, for the help dialog (Ctrl+/). */
export function ShortcutTable() {
  const bindings = useShortcutBindings();
  const isOn = useFeatures();
  return (
    <table className="shortcut-table">
      <tbody>
        {SHORTCUT_ACTIONS.map((a) => (
          <tr key={a.id}>
            <td>
              <Keys keys={bindings[a.id]} />
            </td>
            <td>{a.description}</td>
          </tr>
        ))}
        {FIXED_SHORTCUTS.filter((s) => !s.feature || isOn(s.feature)).map((s) => (
          <tr key={s.keys}>
            <td>
              <Keys keys={s.keys} />
            </td>
            <td>{s.description}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
