import type { Icon, Note, Rect, Vec } from './types';

/**
 * Geometry of icons and notes, worked out from their data. A label's size
 * depends on its text, so it takes a way to measure text; without one an
 * estimate is used (good enough for pasting and attaching).
 */

/** Width of one line of text in map units, at font size `size`. */
export type MeasureText = (line: string, size: number) => number;

/** A rough width for text when no canvas is at hand. */
export const estimateText: MeasureText = (line, size) => line.length * size * 0.56;

/** Line height of note text, as a multiple of the font size. */
export const NOTE_LINE_HEIGHT = 1.25;
/** Padding inside a sticky note, as a multiple of the font size. */
export const STICKY_PAD = 0.6;

export function iconBounds(icon: Icon): Rect {
  const h = icon.size / 2;
  return { x: icon.x - h, y: icon.y - h, width: icon.size, height: icon.size };
}

/** An item moved with everything it holds: an icon's place in its level goes along. */
export function shiftItem<T extends Icon | Note>(item: T, dx: number, dy: number): T {
  const moved = { ...item, x: item.x + dx, y: item.y + dy };
  const place = (item as Partial<Icon>).inLevel;
  return place ? { ...moved, inLevel: { ...place, x: place.x + dx, y: place.y + dy } } : moved;
}

/** An icon without a place of its own in a level (it left the room that place was in). */
export function withoutPlace<T extends Icon | Note>(item: T): T {
  if (!('inLevel' in item)) return item;
  const { inLevel: _, ...rest } = item as T & { inLevel?: unknown };
  return rest as unknown as T;
}

export function noteLines(note: Note): string[] {
  return note.text.split('\n');
}

/** Text broken into lines no wider than `width`, at spaces. A longer word has a line to itself. */
export function wrapText(text: string, size: number, width: number, measure: MeasureText): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const w of para.split(/(\s+)/)) {
      const next = line + w;
      if (line && measure(next.trimEnd(), size) > width) {
        out.push(line.trimEnd());
        line = w.trimStart();
      } else line = next;
    }
    out.push(line.trimEnd());
  }
  return out;
}

export function noteBounds(note: Note, measure: MeasureText = estimateText): Rect {
  if (note.kind === 'sticky') return { x: note.x, y: note.y, width: note.width, height: note.height };
  const lines = noteLines(note);
  const width = Math.max(note.size, ...lines.map((l) => measure(l, note.size)));
  return { x: note.x, y: note.y, width, height: lines.length * note.size * NOTE_LINE_HEIGHT };
}

/**
 * The point that decides which room an item belongs to: an icon's centre, a
 * sticky note's centre, or where a label's text starts.
 */
export function attachPoint(item: Icon | Note): Vec {
  if (isIcon(item)) return { x: item.x, y: item.y };
  if (item.kind === 'sticky') return { x: item.x + item.width / 2, y: item.y + item.height / 2 };
  return { x: item.x + item.size / 2, y: item.y + item.size / 2 };
}

export function isIcon(item: Icon | Note): item is Icon {
  return !('text' in item);
}
