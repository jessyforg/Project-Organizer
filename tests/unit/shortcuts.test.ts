import { describe, expect, it } from 'vitest';
import { normaliseCombo, resolveShortcuts, shortcutProblem } from '../../src/shared/shortcuts';

const press = (key: string, mods: { ctrl?: boolean; shift?: boolean; alt?: boolean } = {}) => ({
  key,
  ctrlKey: mods.ctrl ?? false,
  shiftKey: mods.shift ?? false,
  altKey: mods.alt ?? false,
  metaKey: false,
});

describe('normaliseCombo', () => {
  it('writes modifiers in a fixed order and upper-cases letters', () => {
    expect(normaliseCombo(press('k', { ctrl: true, shift: true }))).toBe('Ctrl+Shift+K');
    expect(normaliseCombo(press(',', { ctrl: true }))).toBe('Ctrl+,');
  });

  it('ignores a lone modifier and the Windows key', () => {
    expect(normaliseCombo(press('Control', { ctrl: true }))).toBeNull();
    expect(normaliseCombo({ ...press('k', { ctrl: true }), metaKey: true })).toBeNull();
  });
});

describe('resolveShortcuts', () => {
  it('applies overrides over the defaults', () => {
    const bindings = resolveShortcuts({ palette: 'Ctrl+P' });
    expect(bindings.palette).toBe('Ctrl+P');
    expect(bindings.newTask).toBe('Ctrl+N');
  });
});

describe('shortcutProblem', () => {
  const bindings = resolveShortcuts({});

  it('needs Ctrl', () => {
    expect(shortcutProblem(bindings, 'palette', 'Shift+K')).toBe('Shortcuts need Ctrl.');
  });

  it('refuses keys the editor uses', () => {
    expect(shortcutProblem(bindings, 'palette', 'Ctrl+B')).toBe('Ctrl+B is used for editing.');
  });

  it('refuses Ctrl+Alt, which types characters on some keyboards', () => {
    expect(shortcutProblem(bindings, 'palette', 'Ctrl+Alt+P')).toBe(
      'Ctrl+Alt types characters on some keyboards.',
    );
  });

  it('refuses keys another action uses', () => {
    expect(shortcutProblem(bindings, 'newTask', 'Ctrl+K')).toBe(
      'Ctrl+K is already Command palette.',
    );
  });

  it('allows an action its own keys and free keys', () => {
    expect(shortcutProblem(bindings, 'palette', 'Ctrl+K')).toBeNull();
    expect(shortcutProblem(bindings, 'palette', 'Ctrl+P')).toBeNull();
  });
});

describe('real key presses (review fixes)', () => {
  const bindings = resolveShortcuts({});
  const real = (key: string, code: string, mods: { shift?: boolean } = {}) =>
    normaliseCombo({
      key,
      code,
      ctrlKey: true,
      shiftKey: mods.shift ?? false,
      altKey: false,
      metaKey: false,
    })!;

  it('names digits by their key, not the shifted symbol', () => {
    expect(real('&', 'Digit7', { shift: true })).toBe('Ctrl+Shift+7');
    expect(shortcutProblem(bindings, 'palette', real('&', 'Digit7', { shift: true }))).toBe(
      'Ctrl+Shift+7 is used for editing.',
    );
  });

  it('refuses the keys that move through and edit text', () => {
    for (const key of ['ArrowLeft', 'Home', 'Backspace', 'Delete', 'PageDown']) {
      expect(shortcutProblem(bindings, 'palette', real(key, key))).toBe(
        `Ctrl+${key} is used for moving through and editing text.`,
      );
    }
    expect(shortcutProblem(bindings, 'palette', real('ArrowUp', 'ArrowUp', { shift: true }))).toBe(
      'Ctrl+Shift+ArrowUp is used for moving through and editing text.',
    );
    expect(shortcutProblem(bindings, 'palette', real('V', 'KeyV', { shift: true }))).toBe(
      'Ctrl+Shift+V is used for editing.',
    );
  });
});
