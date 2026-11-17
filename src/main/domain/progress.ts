import type { Progress, ProgressRule, StatusCategory } from '@shared/domain';

export interface ProgressTask {
  id: string;
  parentTaskId: string | null;
  category: StatusCategory;
  /** A skipped occurrence of a recurring task (ADR-0028); its status is cancelled. */
  skipped?: boolean;
}

/** How a project counts cancelled tasks and skipped occurrences (L6.11). */
export interface ProgressRules {
  cancelled: ProgressRule;
  skipped: ProgressRule;
}

export const DEFAULT_PROGRESS_RULES: ProgressRules = { cancelled: 'exclude', skipped: 'exclude' };

/**
 * Leaf-counting progress (docs/DATA_MODEL.md §5).
 * - A task with live subtasks is not counted; its subtasks are.
 * - Cancelled leaves are excluded from both numerator and denominator, unless the project counts
 *   them as done; skipped occurrences follow their own rule (L6.11).
 * - With nothing countable, the ratio is null rather than 0% or 100%.
 * Callers pass live (non-trashed) tasks only.
 */
export function computeProgress(
  tasks: readonly ProgressTask[],
  rules: ProgressRules = DEFAULT_PROGRESS_RULES,
): Progress {
  const parents = new Set<string>();
  for (const task of tasks) if (task.parentTaskId !== null) parents.add(task.parentTaskId);

  let done = 0;
  let total = 0;
  for (const task of tasks) {
    if (parents.has(task.id)) continue;
    if (task.category === 'cancelled') {
      if ((task.skipped ? rules.skipped : rules.cancelled) === 'exclude') continue;
      total++;
      done++;
      continue;
    }
    total++;
    if (task.category === 'done') done++;
  }
  return { done, total, ratio: total === 0 ? null : done / total };
}
