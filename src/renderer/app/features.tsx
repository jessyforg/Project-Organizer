import { createContext, useCallback, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { isFeatureOn, type FeatureId, type FeatureSwitches } from '@shared/features';
import { resolveShortcuts, type ShortcutBindings, type ShortcutOverrides } from '@shared/shortcuts';
import { useQuery } from './data';
import { useNavigation, type Route } from './navigation';

/** The open profile's switches; undefined while settings load. */
const FeaturesContext = createContext<FeatureSwitches | undefined>(undefined);
/** The open profile's shortcut bindings (L6.8); the defaults while settings load. */
const ShortcutsContext = createContext<ShortcutBindings>(resolveShortcuts({}));

/**
 * Loads the feature switches once for the whole app (ADR-0027), so a screen that opens later
 * already knows them and never shows a switched-off feature for a moment.
 */
export function FeaturesProvider({ children }: { children: ReactNode }) {
  const settings = useQuery('settings', () => window.api.settings.get());
  const overrides: ShortcutOverrides | undefined = settings.data?.shortcuts;
  const bindings = useMemo(() => resolveShortcuts(overrides ?? {}), [overrides]);
  return (
    <FeaturesContext.Provider value={settings.data?.features}>
      <ShortcutsContext.Provider value={bindings}>{children}</ShortcutsContext.Provider>
    </FeaturesContext.Provider>
  );
}

export function useShortcutBindings(): ShortcutBindings {
  return useContext(ShortcutsContext);
}

/**
 * Whether each feature is switched on for the open profile. While settings load, every
 * feature counts as on.
 */
export function useFeatures(): (id: FeatureId) => boolean {
  const switches = useContext(FeaturesContext);
  return useCallback((id: FeatureId) => (switches ? isFeatureOn(switches, id) : true), [switches]);
}

export function useFeature(id: FeatureId): boolean {
  return useFeatures()(id);
}

/** The feature a whole screen belongs to, if any. */
export function routeFeature(route: Route): FeatureId | null {
  if (route.name === 'notes') return 'notes';
  if (route.name === 'calendar') return 'calendar';
  return null;
}

/**
 * Goes to Today when the open screen's feature is switched off. It navigates normally, so
 * the note editor's leave guard saves pending edits first.
 */
export function useLeaveSwitchedOffScreens(): void {
  const isOn = useFeatures();
  const { route, navigate } = useNavigation();
  const feature = routeFeature(route);
  const off = feature !== null && !isOn(feature);
  useEffect(() => {
    if (off) navigate({ name: 'dashboard' });
  }, [off, navigate]);
}
