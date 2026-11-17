import { useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import {
  DASHBOARD_SECTIONS,
  normaliseSections,
  type DashboardSection,
  type DashboardSectionId,
} from '@shared/domain';
import { featureLabel, type FeatureId } from '@shared/features';
import { useInvalidate, useQuery } from '../../app/data';
import { useFeatures } from '../../app/features';
import { useToast } from '../../app/toasts';

const LABEL: Record<DashboardSectionId, string> = {
  schedule: 'Schedule',
  activity: 'Recent activity',
  milestones: 'Milestones',
  projects: 'Active projects',
  completed: 'Recently completed',
};

/** The feature a section belongs to; such sections hide while it is off (ADR-0027). */
const FEATURE: Partial<Record<DashboardSectionId, FeatureId>> = {
  activity: 'activity',
  milestones: 'milestones',
};

const DEFAULT_ORDER: DashboardSection[] = DASHBOARD_SECTIONS.map((id) => ({ id, hidden: false }));

/** Show, hide, and reorder Today's sections (L1.4). Every change saves at once. */
export function TodayPanel() {
  const settings = useQuery('settings', () => window.api.settings.get());
  const isOn = useFeatures();
  const invalidate = useInvalidate();
  const toast = useToast();
  // A change shows at once and applies until newer settings arrive, so a second change made
  // before the reload builds on the first.
  const [chosen, setChosen] = useState<{ base: unknown; value: DashboardSection[] } | null>(null);
  const pending = chosen && chosen.base === settings.data ? chosen.value : null;
  const sections = pending ?? normaliseSections(settings.data?.dashboardSections ?? []);

  const save = async (next: DashboardSection[]) => {
    setChosen({ base: settings.data, value: next });
    const result = await window.api.settings.update({ dashboardSections: next });
    if (!result.ok) {
      toast({ message: result.error.message, tone: 'error' });
      setChosen(null);
    }
    invalidate();
  };
  const move = (index: number, step: -1 | 1) => {
    const next = [...sections];
    [next[index], next[index + step]] = [next[index + step]!, next[index]!];
    void save(next);
  };

  return (
    <section className="panel settings-card" aria-labelledby="today-heading">
      <div className="settings-card__intro">
        <h2 id="today-heading">Today screen</h2>
        <p>Choose which sections Today shows, and in what order.</p>
      </div>
      <ul className="columns-list" aria-label="Today sections">
        {sections.map((section, index) => {
          const name = LABEL[section.id];
          const feature = FEATURE[section.id];
          const featureOff = feature !== undefined && !isOn(feature);
          return (
            <li key={section.id} className="columns-list__item">
              <label>
                <input
                  type="checkbox"
                  aria-label={`Show ${name}`}
                  checked={!section.hidden && !featureOff}
                  disabled={featureOff}
                  onChange={(e) =>
                    void save(
                      sections.map((s) =>
                        s.id === section.id ? { ...s, hidden: !e.target.checked } : s,
                      ),
                    )
                  }
                />
                {name}
                {featureOff && feature && (
                  <span className="muted small"> Hidden while {featureLabel(feature)} is off</span>
                )}
              </label>
              <span className="columns-list__moves">
                <button
                  type="button"
                  className="btn btn--quiet btn--icon btn--small"
                  aria-label={`Move ${name} up`}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn btn--quiet btn--icon btn--small"
                  aria-label={`Move ${name} down`}
                  disabled={index === sections.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown aria-hidden />
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <div>
        <button
          type="button"
          className="btn"
          aria-label="Reset Today"
          onClick={() => void save(DEFAULT_ORDER)}
        >
          Reset
        </button>
      </div>
    </section>
  );
}
