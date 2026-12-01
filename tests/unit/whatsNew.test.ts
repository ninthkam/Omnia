import { describe, expect, it } from 'vitest';
import { DEFAULT_KEYMAP } from '../../src/input/keymap';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { SHORTCUT_GROUPS, TOUR } from '../../src/tutorial/tour';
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

  it('every picture named by What\'s new and the tour is in public/', () => {
    const slides = [...WHATS_NEW.flatMap((e) => e.slides), ...TOUR.flatMap((c) => c.slides)];
    for (const s of slides) if (s.image) expect(existsSync(join(__dirname, '..', '..', 'public', s.image)), s.image).toBe(true);
  });
});

describe('Tour of Omnia', () => {
  const actions = new Set(DEFAULT_KEYMAP.map((b) => b.action as string));

  it('names only keymap actions, has unique chapters, starts with the logo and ends with the shortcuts', () => {
    for (const c of TOUR) {
      expect(c.slides.length, c.id).toBeGreaterThan(0);
      for (const slide of c.slides) for (const line of slide.body) for (const t of tokenize(line)) if (t.kind === 'action') expect(actions, `${c.id}: ${t.action}`).toContain(t.action);
    }
    expect(new Set(TOUR.map((c) => c.id)).size).toBe(TOUR.length);
    expect(TOUR[0]!.slides[0]!.logo).toBe(true);
    expect(TOUR.at(-1)!.slides.at(-1)!.shortcuts).toBe(true);
    expect(TOUR.flatMap((c) => c.slides).length).toBeGreaterThanOrEqual(28);
  });

  it('the shortcut table lists every action in the keymap', () => {
    const listed = new Set(SHORTCUT_GROUPS.flatMap((g) => g.rows.flatMap((r) => r.actions ?? [])));
    for (const a of actions) expect(listed, a).toContain(a);
    for (const a of listed) expect(actions).toContain(a);
  });
});
