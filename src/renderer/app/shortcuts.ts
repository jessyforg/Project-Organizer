import { useEffect } from 'react';
import {
  normaliseCombo,
  SHORTCUT_ACTIONS,
  type ShortcutAction,
  type ShortcutBindings,
} from '@shared/shortcuts';
import type { FeatureId } from '@shared/features';

/** Shortcuts that cannot be changed: they belong to the note editor and to menus (R23). */
export const FIXED_SHORTCUTS: readonly {
  keys: string;
  description: string;
  feature?: FeatureId;
}[] = [
  {
    keys: 'Ctrl+S',
    description: 'Save the open note now (notes also save automatically)',
    feature: 'notes',
  },
  {
    keys: 'Ctrl+Shift+F',
    description: 'Focus mode for the open note (Esc leaves it)',
    feature: 'notes',
  },
  { keys: 'Shift+F10', description: 'Open the menu for the selected item' },
  { keys: 'Esc', description: 'Close task details' },
];

export type ShortcutHandlers = Record<ShortcutAction, () => void> & { closeDetails: () => void };

/** While a new shortcut is being recorded in Settings, the app's own shortcuts wait. */
let recording = false;
export function setRecordingShortcut(on: boolean): void {
  recording = on;
}

/**
 * Runs the app's shortcuts with the profile's bindings (L6.8). Actions of switched-off
 * features are inactive.
 */
export function useShortcuts(
  handlers: ShortcutHandlers,
  bindings: ShortcutBindings,
  isOn: (id: FeatureId) => boolean = () => true,
): void {
  useEffect(() => {
    const byKeys = new Map<string, ShortcutAction>();
    for (const action of SHORTCUT_ACTIONS as readonly {
      id: ShortcutAction;
      feature?: FeatureId;
    }[]) {
      if (action.feature && !isOn(action.feature)) continue;
      byKeys.set(bindings[action.id], action.id);
    }
    const onKeyDown = (event: KeyboardEvent) => {
      // Keys a field, the editor, or a table has already handled are theirs.
      if (recording || event.defaultPrevented) return;
      // Let open dialogs handle their own keys (Escape closes them natively).
      if (document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape' && !event.ctrlKey && !event.altKey) {
        handlers.closeDetails();
        return;
      }
      if (!event.ctrlKey || event.metaKey) return;
      const combo = normaliseCombo(event);
      const action = combo ? byKeys.get(combo) : undefined;
      if (!action) return;
      event.preventDefault();
      handlers[action]();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlers, bindings, isOn]);
}
