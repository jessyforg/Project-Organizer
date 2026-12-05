import { useState } from 'react';
import {
  FEATURE_GROUPS,
  FEATURES,
  isFeatureOn,
  type FeatureId,
  type FeatureSwitches,
} from '@shared/features';
import { useInvalidate, useQuery } from '../../app/data';
import { useToast } from '../../app/toasts';
import { plural } from '../../lib/format';

/** What each feature's count is made of, for "3 milestones kept while off". */
const ITEM: Partial<Record<FeatureId, string>> = {
  notes: 'note',
  milestones: 'milestone',
  customFields: 'field',
  templates: 'template',
  looks: 'favourite',
  activity: 'event',
  recurrence: 'repeating task',
  reminders: 'reminder',
};

/** Switch features off and on for this profile (ADR-0027). Off hides; nothing is deleted. */
export function FeaturesPanel() {
  const settings = useQuery('settings', () => window.api.settings.get());
  const usage = useQuery('features-usage', () => window.api.features.usage());
  const invalidate = useInvalidate();
  const toast = useToast();
  // A change shows at once and applies until newer settings arrive, so a second change made
  // before the reload builds on the first.
  const [chosen, setChosen] = useState<{ base: unknown; value: FeatureSwitches } | null>(null);
  const pending = chosen && chosen.base === settings.data ? chosen.value : null;
  const switches = pending ?? settings.data?.features ?? {};

  const toggle = async (id: FeatureId) => {
    const next: FeatureSwitches = { ...switches, [id]: !isFeatureOn(switches, id) };
    // Store only what is off: a missing ID means on.
    const stored = Object.fromEntries(
      Object.entries(next).filter(([, on]) => on === false),
    ) as FeatureSwitches;
    setChosen({ base: settings.data, value: stored });
    const result = await window.api.settings.update({ features: stored });
    if (!result.ok) {
      toast({ message: result.error.message, tone: 'error' });
      setChosen(null);
    }
    invalidate();
  };

  return (
    <section className="panel settings-card" aria-labelledby="features-heading">
      <div className="settings-card__intro">
        <h2 id="features-heading" tabIndex={-1}>
          Features
        </h2>
        <p>Choose what Katha shows. Turning a feature off hides it; nothing is deleted.</p>
      </div>
      {FEATURE_GROUPS.map((group) => {
        const features = FEATURES.filter((f) => f.group === group);
        if (features.length === 0) return null;
        return (
          <fieldset key={group} className="settings-choice feature-group">
            <legend>{group}</legend>
            <ul className="feature-list">
              {features.map((feature) => {
                const on = isFeatureOn(switches, feature.id);
                const count = usage.data?.[feature.id] ?? 0;
                const item = ITEM[feature.id];
                const descriptionId = `feature-${feature.id}-description`;
                return (
                  <li key={feature.id} className="feature-row">
                    <label className="feature-row__label">
                      <input
                        type="checkbox"
                        role="switch"
                        className="switch"
                        checked={on}
                        aria-describedby={descriptionId}
                        onChange={() => void toggle(feature.id)}
                      />
                      {feature.label}
                    </label>
                    <p id={descriptionId} className="muted small feature-row__description">
                      {feature.description}
                      {!on && item && count > 0 && (
                        <span className="feature-row__kept">
                          {plural(count, item)} kept while off
                        </span>
                      )}
                    </p>
                  </li>
                );
              })}
            </ul>
          </fieldset>
        );
      })}
    </section>
  );
}
