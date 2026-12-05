import type { StartupState } from '@shared/types';
import { AppError } from '../errors';

/** The parts of Electron's `app` used here. */
export interface LoginItemApp {
  isPackaged: boolean;
  getLoginItemSettings(): { executableWillLaunchAtLogin: boolean };
  setLoginItemSettings(settings: { openAtLogin: boolean; args?: string[] }): void;
}

/** The argument Windows passes when it starts Katha at sign-in. */
export const STARTED_HIDDEN = '--hidden';

export interface LoginItem {
  get(): StartupState;
  set(openAtLogin: boolean): StartupState;
}

/**
 * Opening Katha when the user signs in to Windows (ADR-0030). Windows holds the setting, so it is
 * read back each time and nothing is stored in a profile.
 */
export function createLoginItem(app: LoginItemApp): LoginItem {
  const get = (): StartupState => ({
    available: app.isPackaged,
    // Unlike `openAtLogin`, this is false when the entry is disabled in Task Manager.
    openAtLogin: app.isPackaged && app.getLoginItemSettings().executableWillLaunchAtLogin,
  });
  return {
    get,
    set(openAtLogin) {
      // A development build would register a bare electron.exe.
      if (!app.isPackaged) {
        throw new AppError(
          'VALIDATION_FAILED',
          'Opening at startup works only in the installed app.',
        );
      }
      // Started by Windows, Katha opens hidden in the tray (design §8).
      app.setLoginItemSettings({ openAtLogin, args: [STARTED_HIDDEN] });
      return get();
    },
  };
}
