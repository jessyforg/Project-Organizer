import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { describe, expect, it } from 'vitest';
import type { FeatureSwitches } from '../../src/shared/features';
import type { ProfileSettings } from '../../src/shared/domain';
import { useInvalidate } from '../../src/renderer/app/data';
import { useFeature, useLeaveSwitchedOffScreens } from '../../src/renderer/app/features';
import { useNavigation, type Route } from '../../src/renderer/app/navigation';
import { FeaturesPanel } from '../../src/renderer/features/settings/FeaturesPanel';
import { installApi, ok, renderWithApp, SETTINGS_DEFAULTS } from './harness';

/** Settings whose feature switches the test can change, then reload. */
function switchable(initial: FeatureSwitches = {}) {
  let features = initial;
  return {
    handler: () => ok<ProfileSettings>({ ...SETTINGS_DEFAULTS, features }),
    set: (next: FeatureSwitches) => {
      features = next;
    },
  };
}

let invalidate: () => void = () => undefined;
let navigate: (route: Route) => void = () => undefined;

function Probe({ start }: { start?: Route }) {
  invalidate = useInvalidate();
  const nav = useNavigation();
  navigate = nav.navigate;
  useLeaveSwitchedOffScreens();
  const notes = useFeature('notes');
  useEffect(() => {
    if (start) nav.navigate(start);
    // Only on mount.
  }, []);
  return (
    <p>
      route:{nav.route.name} notes:{notes ? 'on' : 'off'}
    </p>
  );
}

describe('feature switches', () => {
  it('treats features as on while settings load', () => {
    installApi({ 'settings:get': () => new Promise(() => undefined) });
    renderWithApp(<Probe />);
    expect(screen.getByText(/notes:on/)).toBeInTheDocument();
  });

  it('reads switches from the profile settings', async () => {
    installApi({ 'settings:get': switchable({ notes: false }).handler });
    renderWithApp(<Probe />);
    expect(await screen.findByText(/notes:off/)).toBeInTheDocument();
  });

  it('leaves a screen whose feature is switched off', async () => {
    const settings = switchable();
    installApi({ 'settings:get': settings.handler });
    renderWithApp(<Probe start={{ name: 'notes', noteId: null }} />);
    expect(await screen.findByText(/route:notes notes:on/)).toBeInTheDocument();

    settings.set({ notes: false });
    act(() => invalidate());
    expect(await screen.findByText(/route:dashboard notes:off/)).toBeInTheDocument();

    settings.set({ notes: false, calendar: false });
    act(() => invalidate());
    act(() => navigate({ name: 'calendar' }));
    expect(await screen.findByText(/route:dashboard/)).toBeInTheDocument();
  });

  it.todo('hides the Notes link from the sidebar when Notes is off');
});

describe('FeaturesPanel', () => {
  it('names each switch by its feature and saves a change at once', async () => {
    const backend = installApi();
    renderWithApp(<FeaturesPanel />);
    const milestones = await screen.findByRole('switch', { name: 'Milestones' });
    expect(milestones).toBeChecked();
    for (const label of ['Notes', 'Board view', 'Calendar', 'Activity', 'Custom fields']) {
      expect(screen.getByRole('switch', { name: label })).toBeInTheDocument();
    }
    await userEvent.click(milestones);
    expect(backend.callsTo('settings:update')).toEqual([{ features: { milestones: false } }]);
  });

  it('says how many items a switched-off feature keeps', async () => {
    installApi({
      'settings:get': switchable({ milestones: false }).handler,
      'features:usage': () => ok({ milestones: 3, notes: 1 }),
    });
    renderWithApp(<FeaturesPanel />);
    expect(await screen.findByText('3 milestones kept while off')).toBeInTheDocument();
    expect(screen.queryByText(/1 note kept/)).not.toBeInTheDocument();
  });

  it('groups the switches', async () => {
    installApi();
    renderWithApp(<FeaturesPanel />);
    const planning = await screen.findByRole('group', { name: 'Planning' });
    expect(within(planning).getByRole('switch', { name: 'Calendar' })).toBeInTheDocument();
  });
});
