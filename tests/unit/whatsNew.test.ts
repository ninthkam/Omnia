import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYMAP } from '../../src/input/keymap';
import { tokenize, WHATS_NEW } from '../../src/tutorial/whatsNew';

describe("What's new", () => {
  it('splits text into plain text, keymap actions and keys', () => {
    expect(tokenize('Press {edit.merge} or hold [Shift].')).toEqual([
      { kind: 'text', text: 'Press ' },
      { kind: 'action', action: 'edit.merge' },
      { kind: 'text', text: ' or hold ' },
      { kind: 'key', text: 'Shift' },
      { kind: 'text', text: '.' },
    ]);
  });

  it('only names actions that are in the keymap, and entry ids are unique', () => {
    const actions = new Set(DEFAULT_KEYMAP.map((b) => b.action as string));
    for (const entry of WHATS_NEW) {
      for (const slide of entry.slides) {
        for (const line of slide.body) {
          for (const t of tokenize(line)) if (t.kind === 'action') expect(actions, `${entry.id}: ${t.action}`).toContain(t.action);
        }
      }
    }
    expect(new Set(WHATS_NEW.map((e) => e.id)).size).toBe(WHATS_NEW.length);
  });
});
