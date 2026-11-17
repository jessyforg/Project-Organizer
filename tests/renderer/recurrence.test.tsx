import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ProjectDialog } from '../../src/renderer/features/projects/ProjectDialog';
import { installApi, makeProject, ok, renderWithApp, SETTINGS_DEFAULTS } from './harness';

describe('progress rules in the project dialog (L6.11)', () => {
  it('saves how cancelled tasks and skipped occurrences count', async () => {
    const project = makeProject();
    const backend = installApi({ 'projects:update': () => ok(project) });
    renderWithApp(<ProjectDialog open project={project} onClose={() => undefined} />);
    await userEvent.selectOptions(await screen.findByLabelText('Cancelled tasks'), 'done');
    await userEvent.selectOptions(screen.getByLabelText('Skipped occurrences'), 'done');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(backend.callsTo('projects:update')[0]).toMatchObject({
        progressCancelled: 'done',
        progressSkipped: 'done',
      }),
    );
  });

  it('hides the skipped rule while Recurring tasks is off', async () => {
    installApi({
      'settings:get': () => ok({ ...SETTINGS_DEFAULTS, features: { recurrence: false } }),
    });
    renderWithApp(<ProjectDialog open project={makeProject()} onClose={() => undefined} />);
    expect(await screen.findByLabelText('Cancelled tasks')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByLabelText('Skipped occurrences')).toBeNull());
  });
});
