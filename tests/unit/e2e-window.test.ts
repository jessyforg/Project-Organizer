import { describe, expect, it } from 'vitest';
import { watchBounds, windowMode } from '../../src/main/e2e-window';

describe('windowMode', () => {
  it.each([
    [{}, 'normal'],
    [{ E2E: '0' }, 'normal'],
    [{ E2E: '1' }, 'hidden'],
    [{ E2E: '1', E2E_SHOW: '0' }, 'hidden'],
    [{ E2E: '1', E2E_SHOW: '1' }, 'watch'],
    // E2E_SHOW only changes a test run; alone it does nothing.
    [{ E2E_SHOW: '1' }, 'normal'],
  ])('%o is %s', (env, mode) => {
    expect(windowMode(env, false)).toBe(mode);
  });

  it('is always normal in the installed app', () => {
    expect(windowMode({ E2E: '1' }, true)).toBe('normal');
    expect(windowMode({ E2E: '1', E2E_SHOW: '1' }, true)).toBe('normal');
  });
});

describe('watchBounds', () => {
  const main = { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
  const second = { id: 2, workArea: { x: -2560, y: 100, width: 2560, height: 1400 } };
  const size = { width: 1280, height: 800 };

  it('centres the window on the second monitor, whichever is listed first', () => {
    const expected = { x: -1920, y: 400, width: 1280, height: 800 };
    expect(watchBounds([main, second], main, size)).toEqual(expected);
    expect(watchBounds([second, main], main, size)).toEqual(expected);
  });

  it('uses the main monitor when it is the only one', () => {
    expect(watchBounds([main], main, size)).toEqual({ x: 320, y: 120, width: 1280, height: 800 });
  });

  it('fits a monitor smaller than the window', () => {
    const small = { id: 3, workArea: { x: 1920, y: 0, width: 1024, height: 728 } };
    expect(watchBounds([main, small], main, size)).toEqual({
      x: 1920,
      y: 0,
      width: 1024,
      height: 728,
    });
  });
});
