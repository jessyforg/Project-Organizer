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
