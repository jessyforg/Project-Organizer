import { Menu, nativeImage, Tray, type BrowserWindow } from 'electron';

/** The parts of a window that closing to the tray uses. */
export interface ClosableWindow {
  on(event: 'close', listener: (event: { preventDefault(): void }) => void): unknown;
  on(event: 'session-end', listener: () => void): unknown;
  hide(): void;
}

/**
 * Closing the window hides it, and Katha keeps running in the tray so reminders arrive on time
 * (design §8). It closes for real while quitting, or when a test asks for it. The first time, a
 * notice says where Katha went.
 */
export function keepRunningOnClose(
  window: ClosableWindow,
  deps: {
    isQuitting: () => boolean;
    quitOnClose: boolean;
    noticeShown: () => boolean;
    showNotice: () => void;
  },
): void {
  // Signing out or shutting down must not wait for a window that only hides.
  let sessionEnding = false;
  window.on('session-end', () => {
    sessionEnding = true;
  });
  window.on('close', (event) => {
    if (sessionEnding || deps.isQuitting() || deps.quitOnClose) return;
    event.preventDefault();
    window.hide();
    if (!deps.noticeShown()) deps.showNotice();
  });
}

/** Brings the window back from the tray or the taskbar. */
export function showWindow(window: BrowserWindow): void {
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

/** The tray icon: "Open Katha" and "Quit Katha"; a double-click opens the window. */
export function createTray(iconDataUrl: string, open: () => void, quit: () => void): Tray {
  const icon = nativeImage.createFromDataURL(iconDataUrl).resize({ width: 16, height: 16 });
  const tray = new Tray(icon);
  tray.setToolTip('Katha');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Katha', click: open },
      { type: 'separator' },
      { label: 'Quit Katha', click: quit },
    ]),
  );
  tray.on('double-click', open);
  tray.on('click', open);
  return tray;
}
