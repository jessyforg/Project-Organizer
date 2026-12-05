import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { BackupPanel } from '../../src/renderer/features/backup/BackupPanel';
import { RestoreDialog } from '../../src/renderer/features/backup/RestoreFlow';
import { fail, installApi, ok, renderWithApp } from './harness';

async function openExport() {
  const backend = installApi({
    'backup:export': () => ok({ saved: true, fileName: 'Katha Work.pfbackup' }),
  });
  renderWithApp(<BackupPanel onProfilesChanged={() => Promise.resolve()} />);
  await userEvent.click(screen.getByRole('button', { name: 'Create backup…' }));
  return backend;
}

const save = () => userEvent.click(screen.getByRole('button', { name: 'Choose where to save…' }));

describe('an optional backup password', () => {
  it('asks before saving an unencrypted backup, then sends no password', async () => {
    const backend = await openExport();
    await save();
    expect(backend.callsTo('backup:export')).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Save without a password' }));
    expect(backend.callsTo('backup:export')).toEqual([{ password: null }]);
  });

  it('goes back to the form when that is declined', async () => {
    const backend = await openExport();
    await save();
    await userEvent.click(screen.getAllByRole('button', { name: 'Cancel' }).at(-1)!);
    expect(backend.callsTo('backup:export')).toEqual([]);
    expect(screen.getByLabelText('Backup password (optional)')).toBeInTheDocument();
  });

  it('never treats a half-entered password as none', async () => {
    const backend = await openExport();
    await userEvent.type(screen.getByLabelText('Repeat the password'), 'a long passphrase');
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent('The two passwords do not match.');
    await userEvent.type(screen.getByLabelText('Backup password (optional)'), 'short');
    await save();
    expect(screen.getByRole('alert')).toHaveTextContent('Use at least 10 characters');
    expect(backend.callsTo('backup:export')).toEqual([]);
  });

  it('encrypts with the password when one is given', async () => {
    const backend = await openExport();
    await userEvent.type(screen.getByLabelText('Backup password (optional)'), 'a long passphrase');
    await userEvent.type(screen.getByLabelText('Repeat the password'), 'a long passphrase');
    await save();
    expect(backend.callsTo('backup:export')).toEqual([{ password: 'a long passphrase' }]);
  });
});

describe('restoring', () => {
  const restore = (encrypted: boolean) => {
    const backend = installApi({ 'backup:inspect': () => fail('stop here') });
    renderWithApp(
      <RestoreDialog
        file={{ token: 't', fileName: 'work.pfbackup', encrypted }}
        canReplace
        onClose={() => undefined}
        onRestored={() => undefined}
      />,
    );
    return backend;
  };

  it('does not ask for a password when the backup has none', async () => {
    const backend = restore(false);
    expect(screen.queryByLabelText('Backup password')).not.toBeInTheDocument();
    expect(screen.getByText('This backup has no password.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Check backup' }));
    expect(backend.callsTo('backup:inspect')).toEqual([{ token: 't', password: null }]);
  });

  it('needs the password of an encrypted backup', async () => {
    const backend = restore(true);
    await userEvent.click(screen.getByRole('button', { name: 'Check backup' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the backup password.');
    expect(backend.callsTo('backup:inspect')).toEqual([]);
  });
});
