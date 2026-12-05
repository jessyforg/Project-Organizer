import type { Notice } from './services/notifications';

/** How often due reminders are checked. */
export const CHECK_INTERVAL_MS = 30_000;

export interface SchedulerDeps {
  /** Fires what is due in the open profile; null when no profile is open. */
  check: () => { show: Notice[]; missedSummary: number } | null;
  /** Settings → Notifications → "Show Windows notifications". */
  windowsOn: () => boolean;
  /** Shows a Windows notification; calls `onShown` from its own "show" event. */
  notify: (notice: Notice, onShown: () => void) => void;
  markShown: (id: string) => void;
  onError?: (error: unknown) => void;
}

/**
 * Checks for due reminders every 30 seconds and when the computer wakes (ADR-0029). Missed ones
 * are never a burst: they are summed up in one notification.
 */
export class ReminderScheduler {
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly deps: SchedulerDeps) {}

  start(): void {
    this.runOnce();
    this.timer ??= setInterval(() => this.runOnce(), CHECK_INTERVAL_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  runOnce(): void {
    try {
      const result = this.deps.check();
      if (!result || !this.deps.windowsOn()) return;
      for (const notice of result.show) {
        this.deps.notify(notice, () => this.deps.markShown(notice.id));
      }
      if (result.missedSummary > 0) {
        const n = result.missedSummary;
        this.deps.notify(
          {
            id: '',
            taskId: null,
            title: n === 1 ? '1 reminder was missed' : `${n} reminders were missed`,
            body: 'They are listed in Katha’s notifications.',
          },
          () => undefined,
        );
      }
    } catch (error) {
      this.deps.onError?.(error);
    }
  }
}
