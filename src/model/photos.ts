import type { LevelElement, Picture, Project, Rect, Room, TraceElement } from './types';

/** Plain helpers over trace photos: pictures of a sketch in a level, to draw over (no drawing). */

/** The longer side of a photo is made no larger than this, in pixels. */
export const MAX_PHOTO_SIDE = 2000;
export const MIN_OPACITY = 0.05;
export const DEFAULT_OPACITY = 0.5;

const num = (v: unknown) => Number.isFinite(v);

export function isTrace(e: LevelElement): e is TraceElement {
  const t = e as TraceElement;
  return e.type === 'trace' && typeof t.pictureId === 'string' && num(t.x) && num(t.y) && num(t.width) && num(t.height);
}

/** Quarter turns to the right, from 0 to 3. */
export function traceTurns(e: TraceElement): number {
  return num(e.turns) ? ((Math.round(e.turns) % 4) + 4) % 4 : 0;
}

export function traceOpacity(e: TraceElement): number {
  return num(e.opacity) ? Math.max(MIN_OPACITY, Math.min(1, e.opacity)) : DEFAULT_OPACITY;
}

/** A photo turned a quarter to the right about its middle. */
export function turnTrace(e: TraceElement): TraceElement {
  return { ...e, turns: (traceTurns(e) + 1) % 4, x: e.x + (e.width - e.height) / 2, y: e.y + (e.height - e.width) / 2, width: e.height, height: e.width };
}

/** The box for a new photo: as large as fits in `room`, in the middle of it or round `at`. */
export function photoBox(picture: Pick<Picture, 'width' | 'height'>, room: Rect, at?: { x: number; y: number }): Rect {
  const k = Math.min(room.width / picture.width, room.height / picture.height);
  const [width, height] = [picture.width * k, picture.height * k];
  const c = at ?? { x: room.x + room.width / 2, y: room.y + room.height / 2 };
  return { x: c.x - width / 2, y: c.y - height / 2, width, height };
}

/** The pictures these elements show. */
export function picturesOf(pictures: readonly Picture[], elements: readonly LevelElement[]): Picture[] {
  if (pictures.length === 0) return [];
  const used = new Set(elements.filter(isTrace).map((e) => e.pictureId));
  return used.size === 0 ? [] : pictures.filter((p) => used.has(p.id));
}

/**
 * The world as it is saved: without pictures that no level shows. They stay
 * while the world is open, so undo can bring a deleted photo back.
 */
export function withoutUnusedPictures(doc: Project): Project {
  if (doc.pictures.length === 0) return doc;
  const pictures = picturesOf(
    doc.pictures,
    doc.sheets.flatMap((s) => s.rooms.flatMap((r) => r.level?.elements ?? [])),
  );
  return pictures.length === doc.pictures.length ? doc : { ...doc, pictures };
}

/** A room without its trace photos, for presets. */
export function withoutPhotos(room: Room): Room {
  const { level } = room;
  if (!level?.elements.some(isTrace)) return room;
  const elements = level.elements.filter((e) => !isTrace(e));
  return { ...room, level: elements.length ? { ...level, elements } : null };
}
