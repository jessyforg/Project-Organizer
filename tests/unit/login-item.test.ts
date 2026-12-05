import { describe, expect, it } from 'vitest';
import { createLoginItem } from '../../src/main/platform/login-item';

/** Windows' own state: an entry can exist and still be switched off in Task Manager. */
function fakeApp(isPackaged: boolean, state = { entry: false, allowed: true }) {
  return {
    state,
    isPackaged,
    getLoginItemSettings: () => ({
      openAtLogin: state.entry,
      executableWillLaunchAtLogin: state.entry && state.allowed,
    }),
    args: [] as string[],
    setLoginItemSettings({ openAtLogin, args }: { openAtLogin: boolean; args?: string[] }) {
      this.args = args ?? [];
      state.entry = openAtLogin;
      state.allowed = true;
    },
  };
}

describe('opening at startup', () => {
  it('is off until it is switched on, and can be switched off again', () => {
    const item = createLoginItem(fakeApp(true));
    expect(item.get()).toEqual({ available: true, openAtLogin: false });
    expect(item.set(true)).toEqual({ available: true, openAtLogin: true });
    expect(item.set(false)).toEqual({ available: true, openAtLogin: false });
  });

  it('starts Katha hidden in the tray when Windows starts it (§8)', () => {
    const app = fakeApp(true);
    createLoginItem(app).set(true);
    expect(app.args).toEqual(['--hidden']);
  });

  it('shows as off when Task Manager has disabled it', () => {
    const item = createLoginItem(fakeApp(true, { entry: true, allowed: false }));
    expect(item.get().openAtLogin).toBe(false);
  });

  it('never registers a development build, which would start a bare Electron', () => {
    const app = fakeApp(false);
    const item = createLoginItem(app);
    expect(item.get()).toEqual({ available: false, openAtLogin: false });
    expect(() => item.set(true)).toThrow('only in the installed app');
    expect(app.state.entry).toBe(false);
  });
});
