import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Sidebar } from '../../src/renderer/app/Sidebar';
import { StartupPanel } from '../../src/renderer/features/settings/StartupPanel';
import { fail, installApi, makeProject, ok, renderWithApp } from './harness';

const progress = { done: 0, total: 0, ratio: null };

describe('Open at startup', () => {
  const startup = () => screen.findByRole('switch', { name: 'Open Katha when Windows starts' });

  it('shows the current choice and saves a change', async () => {
    let openAtLogin = false;
    const backend = installApi({
      'app:getStartup': () => ok({ available: true, openAtLogin }),
      'app:setStartup': (input) => {
        openAtLogin = input['openAtLogin'] as boolean;
        return ok({ available: true, openAtLogin });
      },
    });
    renderWithApp(<StartupPanel />);
    expect(await startup()).not.toBeChecked();
    await userEvent.click(await startup());
    expect(backend.callsTo('app:setStartup')).toEqual([{ openAtLogin: true }]);
    await waitFor(async () => expect(await startup()).toBeChecked());
  });

  it('stays as it was when saving fails', async () => {
    installApi({
      'app:getStartup': () => ok({ available: true, openAtLogin: false }),
      'app:setStartup': () => fail('Windows refused the change.'),
    });
    renderWithApp(<StartupPanel />);
    await userEvent.click(await startup());
    expect(await screen.findByText('Windows refused the change.')).toBeInTheDocument();
    expect(await startup()).not.toBeChecked();
  });

  it('is disabled, with the reason, in development builds', async () => {
    installApi({ 'app:getStartup': () => ok({ available: false, openAtLogin: false }) });
    renderWithApp(<StartupPanel />);
    expect(await startup()).toBeDisabled();
    expect(await startup()).toHaveAccessibleDescription(/only in the installed app/);
  });
});

describe('the Inbox in the sidebar', () => {
  it('is with the main links, not in the projects list', async () => {
    installApi({
      'projects:list': () =>
        ok([
          { ...makeProject({ id: 'inbox', name: 'Inbox', isInbox: true }), progress },
          { ...makeProject(), progress },
        ]),
    });
    renderWithApp(
      <Sidebar profile={{ id: 'a', displayName: 'Work', createdAt: 'x', lastOpenedAt: null }} />,
    );
    const projects = screen.getByLabelText('Projects list');
    await within(projects).findByRole('button', { name: 'Website' });
    expect(within(projects).queryByRole('button', { name: 'Inbox' })).not.toBeInTheDocument();
    const inbox = screen.getByRole('button', { name: 'Inbox' });
    expect(inbox.parentElement).toContainElement(screen.getByRole('button', { name: 'Today' }));
    await userEvent.click(inbox);
    expect(inbox).toHaveAttribute('aria-current', 'page');
  });
});
