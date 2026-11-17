import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMemo } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ProfileSettings } from '../../src/shared/domain';
import { useShortcutBindings } from '../../src/renderer/app/features';
import { useShortcuts } from '../../src/renderer/app/shortcuts';
import { ShortcutsPanel } from '../../src/renderer/features/settings/ShortcutsPanel';
import { installApi, ok, renderWithApp, SETTINGS_DEFAULTS } from './harness';

/** A settings backend that keeps what is saved, as the real one does. */
function savedSettings(initial: Partial<ProfileSettings> = {}) {
  let settings: ProfileSettings = { ...SETTINGS_DEFAULTS, ...initial };
  return installApi({
    'settings:get': () => ok(settings),
    'settings:update': (patch) => {
      settings = { ...settings, ...(patch as Partial<ProfileSettings>) };
      return ok(settings);
    },
  });
}

const palette = vi.fn();
const newTask = vi.fn();

function Keys() {
  const bindings = useShortcutBindings();
  const handlers = useMemo(
    () => ({
      newTask,
      palette,
      switcher: () => undefined,
      goToday: () => undefined,
      goTasks: () => undefined,
      goProjects: () => undefined,
      goTrash: () => undefined,
      settings: () => undefined,
      help: () => undefined,
      closeDetails: () => undefined,
    }),
    [],
  );
  useShortcuts(handlers, bindings);
  return null;
}

const press = (key: string, init: KeyboardEventInit = {}) =>
  act(() => {
    fireEvent.keyDown(window, { key, ctrlKey: true, ...init });
  });

function row(name: string) {
  return screen.getByRole('row', { name: new RegExp(`^${name}`) });
}

describe('customisable shortcuts (L6.8)', () => {
  it('rebinds an action and the new keys work', async () => {
    palette.mockClear();
    const backend = savedSettings();
    renderWithApp(
      <>
        <Keys />
        <ShortcutsPanel />
      </>,
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Change shortcut for Command palette' }),
    );
    expect(
      screen.getByText('Press the new shortcut for Command palette, or Esc to cancel.'),
    ).toBeInTheDocument();
    // While recording, the app's shortcuts wait: Ctrl+N is refused, not run.
    newTask.mockClear();
    press('n');
    expect(newTask).not.toHaveBeenCalled();
    expect(await screen.findByText('Ctrl+N is already New task.')).toBeInTheDocument();
    const loads = backend.callsTo('settings:get').length;
    press('p');
    await waitFor(() =>
      expect(backend.callsTo('settings:update')).toEqual([{ shortcuts: { palette: 'Ctrl+P' } }]),
    );
    await waitFor(() => expect(within(row('Command palette')).getByText('P')).toBeInTheDocument());
    // The app's bindings take the new keys once the settings have reloaded.
    await waitFor(() => expect(backend.callsTo('settings:get').length).toBeGreaterThan(loads));
    await act(() => Promise.resolve());
    press('p');
    expect(palette).toHaveBeenCalledTimes(1);
    press('k');
    expect(palette).toHaveBeenCalledTimes(1);
  });

  it('refuses reserved and taken keys', async () => {
    const backend = savedSettings();
    renderWithApp(<ShortcutsPanel />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Change shortcut for Command palette' }),
    );
    press('b');
    expect(await screen.findByText('Ctrl+B is used for editing.')).toBeInTheDocument();
    press('o');
    expect(
      await screen.findByText('Ctrl+O is already Go to a project, note, or task.'),
    ).toBeInTheDocument();
    expect(backend.callsTo('settings:update')).toEqual([]);
  });

  it('Esc cancels recording', async () => {
    const backend = savedSettings();
    renderWithApp(<ShortcutsPanel />);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Change shortcut for New task' }),
    );
    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(screen.queryByText('Press the new shortcut for New task, or Esc to cancel.')).toBeNull();
    expect(backend.callsTo('settings:update')).toEqual([]);
  });

  it('Reset all restores the defaults', async () => {
    newTask.mockClear();
    const backend = savedSettings({ shortcuts: { newTask: 'Ctrl+J' } });
    renderWithApp(
      <>
        <Keys />
        <ShortcutsPanel />
      </>,
    );
    expect(
      await screen.findByRole('button', { name: 'Reset shortcut for New task' }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reset all shortcuts' }));
    await waitFor(() => expect(backend.callsTo('settings:update')).toEqual([{ shortcuts: {} }]));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Reset shortcut for New task' })).toBeNull(),
    );
    press('n');
    expect(newTask).toHaveBeenCalledTimes(1);
  });
});

describe('shortcut review fixes', () => {
  it('lists no note-only shortcuts while Notes is off', async () => {
    savedSettings({ features: { notes: false } });
    renderWithApp(<ShortcutsPanel />);
    await screen.findByRole('button', { name: 'Change shortcut for New task' });
    await waitFor(() => expect(screen.queryByText(/Save the open note/)).toBeNull());
    expect(screen.queryByText(/Focus mode for the open note/)).toBeNull();
  });

  it('leaves keys another part of the app has handled', async () => {
    newTask.mockClear();
    savedSettings();
    renderWithApp(
      <>
        <Keys />
        <div data-testid="field" onKeyDown={(e) => e.preventDefault()} tabIndex={0} />
      </>,
    );
    await act(() => Promise.resolve());
    fireEvent.keyDown(screen.getByTestId('field'), { key: 'n', ctrlKey: true });
    expect(newTask).not.toHaveBeenCalled();
    press('n');
    expect(newTask).toHaveBeenCalledTimes(1);
  });
});
