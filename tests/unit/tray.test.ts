import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { keepRunningOnClose, type ClosableWindow } from '../../src/main/tray';

/** A window that, like Electron's, closes unless a "close" listener prevents it. */
function fakeWindow() {
  const events = new EventEmitter();
  const window = {
    closed: false,
    hidden: false,
    on: (event: string, listener: (e: { preventDefault(): void }) => void) =>
      events.on(event, listener),
    endSession: () => events.emit('session-end', { preventDefault: () => undefined }),
    hide: () => {
      window.hidden = true;
    },
    close: () => {
      let prevented = false;
      events.emit('close', { preventDefault: () => (prevented = true) });
      if (!prevented) window.closed = true;
    },
  };
  return window;
}

function setup(over: { quitOnClose?: boolean; noticeShown?: boolean } = {}) {
  const window = fakeWindow();
  let quitting = false;
  let noticeShown = over.noticeShown ?? false;
  const notice = vi.fn<() => void>(() => {
    noticeShown = true;
  });
  keepRunningOnClose(window satisfies ClosableWindow, {
    isQuitting: () => quitting,
    quitOnClose: over.quitOnClose ?? false,
    noticeShown: () => noticeShown,
    showNotice: notice,
  });
  return { window, notice, quit: () => (quitting = true) };
}

describe('closing the window keeps Katha in the tray (§8)', () => {
  it('hides instead of closing, and says so the first time only', () => {
    const { window, notice } = setup();
    window.close();
    expect(window).toMatchObject({ hidden: true, closed: false });
    window.close();
    expect(notice).toHaveBeenCalledTimes(1);
  });

  it('closes while quitting', () => {
    const { window, quit, notice } = setup();
    quit();
    window.close();
    expect(window).toMatchObject({ hidden: false, closed: true });
    expect(notice).not.toHaveBeenCalled();
  });

  it('closes when tests ask for it (development builds only)', () => {
    const { window } = setup({ quitOnClose: true });
    window.close();
    expect(window.closed).toBe(true);
  });

  it('closes when Windows signs out or shuts down, instead of holding it up', () => {
    const { window, notice } = setup();
    window.endSession();
    window.close();
    expect(window.closed).toBe(true);
    expect(notice).not.toHaveBeenCalled();
  });

  it('gives no notice when it was already given in an earlier run', () => {
    const { window, notice } = setup({ noticeShown: true });
    window.close();
    expect(notice).not.toHaveBeenCalled();
  });
});
