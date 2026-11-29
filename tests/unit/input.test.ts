import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYMAP, matchAction, shortcutLabel, type KeyEventLike } from '../../src/input/keymap';
import { classifyWheel, zoomFactor } from '../../src/input/wheel';

const key = (code: string, mods: Partial<KeyEventLike> = {}): KeyEventLike => ({
  code,
  key: code.replace(/^Key|^Digit/, '').toLowerCase(),
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

describe('keymap', () => {
  it('matches the design document shortcuts on Mac', () => {
    expect(matchAction(key('KeyZ', { metaKey: true }), DEFAULT_KEYMAP, true)).toBe('edit.undo');
    expect(matchAction(key('KeyZ', { metaKey: true, shiftKey: true }), DEFAULT_KEYMAP, true)).toBe('edit.redo');
    expect(matchAction(key('KeyY', { metaKey: true }), DEFAULT_KEYMAP, true)).toBe('edit.redo');
    expect(matchAction(key('KeyG'), DEFAULT_KEYMAP, true)).toBe('grid.toggleVisible');
    expect(matchAction(key('KeyG', { shiftKey: true }), DEFAULT_KEYMAP, true)).toBe('grid.toggleSnap');
    expect(matchAction(key('KeyV'), DEFAULT_KEYMAP, true)).toBe('tool.select');
    expect(matchAction({ ...key('Escape'), key: 'Escape' }, DEFAULT_KEYMAP, true)).toBe('cancel');
  });

  it('Shift+1 is matched by physical key, not by the "!" character', () => {
    expect(matchAction({ ...key('Digit1', { shiftKey: true }), key: '!' }, DEFAULT_KEYMAP, true)).toBe('view.fit');
  });

  it('Mod is Ctrl elsewhere, and the wrong modifier does not match', () => {
    expect(matchAction(key('KeyZ', { ctrlKey: true }), DEFAULT_KEYMAP, false)).toBe('edit.undo');
    expect(matchAction(key('KeyZ', { ctrlKey: true }), DEFAULT_KEYMAP, true)).toBeNull();
    expect(matchAction(key('KeyV', { metaKey: true }), DEFAULT_KEYMAP, true)).toBeNull();
    expect(matchAction(key('KeyG', { metaKey: true }), DEFAULT_KEYMAP, true)).toBe('edit.group');
    expect(matchAction(key('KeyE', { metaKey: true }), DEFAULT_KEYMAP, true)).toBe('edit.merge');
  });

  it('formats labels per platform', () => {
    expect(shortcutLabel(DEFAULT_KEYMAP, 'edit.redo', true)).toBe('⌘⇧Z');
    expect(shortcutLabel(DEFAULT_KEYMAP, 'edit.redo', false)).toBe('Ctrl+Shift+Z');
  });
});

describe('wheel input', () => {
  const base = { deltaX: 0, deltaY: 10, deltaMode: 0, ctrlKey: false, metaKey: false };

  it('pinch (ctrlKey) always zooms, whatever the setting', () => {
    for (const mode of ['auto', 'pan', 'zoom'] as const) {
      expect(classifyWheel({ ...base, ctrlKey: true }, mode, true)).toBe('zoom');
    }
  });

  it('Cmd+scroll zooms on Mac', () => {
    expect(classifyWheel({ ...base, metaKey: true }, 'auto', true)).toBe('zoom');
  });

  it('auto: trackpad scroll pans, mouse wheel zooms', () => {
    expect(classifyWheel({ ...base, deltaY: 4.5, wheelDeltaY: -13.5 }, 'auto', true)).toBe('pan');
    expect(classifyWheel({ ...base, deltaX: 3, deltaY: 1 }, 'auto', true)).toBe('pan');
    expect(classifyWheel({ ...base, deltaY: 100, wheelDeltaY: -120 }, 'auto', true)).toBe('zoom');
    expect(classifyWheel({ ...base, deltaMode: 1, deltaY: 3 }, 'auto', true)).toBe('zoom');
  });

  it('a forced setting wins over detection', () => {
    expect(classifyWheel({ ...base, deltaY: 100, wheelDeltaY: -120 }, 'pan', true)).toBe('pan');
    expect(classifyWheel({ ...base, deltaY: 4.5, wheelDeltaY: -13.5 }, 'zoom', true)).toBe('zoom');
  });

  it('zoom factor: scroll up zooms in, and is bounded', () => {
    expect(zoomFactor(-10, true)).toBeGreaterThan(1);
    expect(zoomFactor(10, true)).toBeLessThan(1);
    expect(zoomFactor(-1e6, false)).toBeCloseTo(Math.exp(0.4));
  });
});
