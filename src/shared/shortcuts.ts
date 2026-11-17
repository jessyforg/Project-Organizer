import { z } from 'zod';
import type { FeatureId } from './features';

/** App-wide shortcuts a profile can rebind (L6.8, ADR-0027). */
export const SHORTCUT_ACTIONS = [
  { id: 'newTask', defaultKeys: 'Ctrl+N', description: 'New task' },
  { id: 'palette', defaultKeys: 'Ctrl+K', description: 'Command palette' },
  { id: 'switcher', defaultKeys: 'Ctrl+O', description: 'Go to a project, note, or task' },
  { id: 'goToday', defaultKeys: 'Ctrl+1', description: 'Go to Today' },
  { id: 'goTasks', defaultKeys: 'Ctrl+2', description: 'Go to My tasks' },
  { id: 'goProjects', defaultKeys: 'Ctrl+3', description: 'Go to Projects' },
  { id: 'goTrash', defaultKeys: 'Ctrl+4', description: 'Go to Trash' },
  { id: 'settings', defaultKeys: 'Ctrl+,', description: 'Open settings' },
  { id: 'help', defaultKeys: 'Ctrl+/', description: 'Show keyboard shortcuts' },
] as const satisfies readonly {
  id: string;
  defaultKeys: string;
  description: string;
  feature?: FeatureId;
}[];

export type ShortcutAction = (typeof SHORTCUT_ACTIONS)[number]['id'];
export type ShortcutOverrides = { [K in ShortcutAction]?: string | undefined };
export type ShortcutBindings = Record<ShortcutAction, string>;

const ACTION_IDS = SHORTCUT_ACTIONS.map((a) => a.id) as [ShortcutAction, ...ShortcutAction[]];

/** Text such as "Ctrl+Shift+K": modifiers in the order Ctrl, Alt, Shift, then one key. */
const comboSchema = z
  .string()
  .max(40)
  .regex(/^(Ctrl\+)?(Alt\+)?(Shift\+)?[^+\s]+$|^(Ctrl\+)?(Alt\+)?(Shift\+)?\+$/);

/** Unknown actions are dropped. */
export const shortcutOverridesSchema = z.object(
  Object.fromEntries(ACTION_IDS.map((id) => [id, comboSchema.optional()])) as Record<
    ShortcutAction,
    z.ZodOptional<typeof comboSchema>
  >,
);

/** Keys the note editor, or a fixed shortcut, already uses. */
export const RESERVED_SHORTCUTS: readonly { keys: string; reason: string }[] = [
  ...['A', 'B', 'C', 'E', 'I', 'V', 'X', 'Y', 'Z', 'Enter'].map((k) => ({
    keys: `Ctrl+${k}`,
    reason: 'editing',
  })),
  ...['Z', 'S', 'B', '7', '8', '9'].map((k) => ({ keys: `Ctrl+Shift+${k}`, reason: 'editing' })),
  { keys: 'Ctrl+Shift+V', reason: 'editing' },
  { keys: 'Ctrl+S', reason: 'saving the open note' },
  { keys: 'Ctrl+Shift+F', reason: 'focus mode' },
  // Windows moves through and edits text with these, in every field and in the editor.
  ...[
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'Home',
    'End',
    'PageUp',
    'PageDown',
    'Backspace',
    'Delete',
  ].flatMap((k) => [
    { keys: `Ctrl+${k}`, reason: 'moving through and editing text' },
    { keys: `Ctrl+Shift+${k}`, reason: 'moving through and editing text' },
  ]),
  { keys: 'Ctrl+Escape', reason: 'the Windows Start menu' },
];

const MODIFIERS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'OS']);

export function normaliseCombo(e: {
  key: string;
  /** The physical key; digits are named by it, so Ctrl+Shift+7 is not "Ctrl+Shift+&". */
  code?: string;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}): string | null {
  if (e.metaKey || MODIFIERS.has(e.key) || e.key === 'Dead' || e.key === 'Unidentified') {
    return null;
  }
  const digit = /^Digit(\d)$/.exec(e.code ?? '')?.[1];
  const key = digit ?? (e.key.length === 1 ? e.key.toUpperCase() : e.key);
  if (key === ' ') return null;
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', key]
    .filter(Boolean)
    .join('+');
}

export function resolveShortcuts(overrides: ShortcutOverrides): ShortcutBindings {
  return Object.fromEntries(
    SHORTCUT_ACTIONS.map((a) => [a.id, overrides[a.id] ?? a.defaultKeys]),
  ) as ShortcutBindings;
}

export function shortcutDescription(action: ShortcutAction): string {
  return SHORTCUT_ACTIONS.find((a) => a.id === action)?.description ?? action;
}

/** Why `keys` cannot be given to `action`, or null when it can. */
export function shortcutProblem(
  bindings: ShortcutBindings,
  action: ShortcutAction,
  keys: string,
): string | null {
  if (!keys.startsWith('Ctrl+')) return 'Shortcuts need Ctrl.';
  if (keys.startsWith('Ctrl+Alt+')) return 'Ctrl+Alt types characters on some keyboards.';
  const reserved = RESERVED_SHORTCUTS.find((r) => r.keys === keys);
  if (reserved) return `${keys} is used for ${reserved.reason}.`;
  const taken = SHORTCUT_ACTIONS.find((a) => a.id !== action && bindings[a.id] === keys);
  if (taken) return `${keys} is already ${taken.description}.`;
  return null;
}
