import type { Display, Rectangle } from 'electron';

/**
 * How the main window appears (ADR-0030):
 * - normal: as users see it;
 * - hidden: end-to-end tests (E2E=1), so no window pops up while they run;
 * - watch: end-to-end tests someone wants to see (E2E=1 and E2E_SHOW=1), on the second monitor.
 */
export type WindowMode = 'normal' | 'hidden' | 'watch';

export function windowMode(
  env: Record<string, string | undefined>,
  isPackaged: boolean,
): WindowMode {
  // The installed app ignores the test variables.
  if (isPackaged || env['E2E'] !== '1') return 'normal';
  return env['E2E_SHOW'] === '1' ? 'watch' : 'hidden';
}

type Monitor = Pick<Display, 'id' | 'workArea'>;

/** Centres a window on the first monitor that is not the main one, or on the main one if alone. */
export function watchBounds(
  displays: Monitor[],
  primary: Monitor,
  size: { width: number; height: number },
): Rectangle {
  const { workArea } = displays.find((display) => display.id !== primary.id) ?? primary;
  const width = Math.min(size.width, workArea.width);
  const height = Math.min(size.height, workArea.height);
  return {
    x: workArea.x + Math.round((workArea.width - width) / 2),
    y: workArea.y + Math.round((workArea.height - height) / 2),
    width,
    height,
  };
}
