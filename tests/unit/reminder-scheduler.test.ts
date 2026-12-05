import { describe, expect, it, vi } from 'vitest';
import { ReminderScheduler, type SchedulerDeps } from '../../src/main/reminder-scheduler';

function setup(over: Partial<SchedulerDeps> = {}) {
  const shown: string[] = [];
  const deps: SchedulerDeps = {
    check: () => ({
      show: [{ id: 'n1', taskId: 't1', title: 'Pay rent', body: 'Due today in Home' }],
      missedSummary: 0,
    }),
    windowsOn: () => true,
    notify: (notice, onShown) => {
      shown.push(`${notice.title}: ${notice.body}`);
      onShown();
    },
    markShown: vi.fn<(id: string) => void>(),
    ...over,
  };
  return { scheduler: new ReminderScheduler(deps), shown, deps };
}

describe('ReminderScheduler', () => {
  it('shows each notice and records it as shown only when Windows says so', () => {
    const { scheduler, shown, deps } = setup();
    scheduler.runOnce();
    expect(shown).toEqual(['Pay rent: Due today in Home']);
    expect(deps.markShown).toHaveBeenCalledWith('n1');
  });

  it('records nothing as shown when Windows never shows it', () => {
    const { scheduler, deps } = setup({ notify: () => undefined });
    scheduler.runOnce();
    expect(deps.markShown).not.toHaveBeenCalled();
  });

  it('shows nothing in Windows when its notifications are switched off', () => {
    const { scheduler, shown } = setup({ windowsOn: () => false });
    scheduler.runOnce();
    expect(shown).toEqual([]);
  });

  it('sums up missed reminders in one notice', () => {
    const { scheduler, shown } = setup({ check: () => ({ show: [], missedSummary: 3 }) });
    scheduler.runOnce();
    expect(shown).toEqual(['3 reminders were missed: They are listed in Katha’s notifications.']);
  });

  it('does nothing without an open profile, and keeps running after an error', () => {
    const { scheduler, shown } = setup({ check: () => null });
    scheduler.runOnce();
    expect(shown).toEqual([]);
    const failing = setup({
      check: () => {
        throw new Error('database is locked');
      },
    });
    expect(() => failing.scheduler.runOnce()).not.toThrow();
  });
});
