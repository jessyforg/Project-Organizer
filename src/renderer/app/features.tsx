import { useCallback, useEffect } from 'react';
import { isFeatureOn, type FeatureId } from '@shared/features';
import { useQuery } from './data';
import { useNavigation, type Route } from './navigation';

/**
 * Whether each feature is switched on for the open profile (ADR-0027). While settings load,
 * every feature counts as on, so nothing flickers away.
 */
export function useFeatures(): (id: FeatureId) => boolean {
  const settings = useQuery('settings', () => window.api.settings.get());
  const switches = settings.data?.features;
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
