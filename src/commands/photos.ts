import { isTrace, turnTrace } from '../model/photos';
import type { Picture, Project, TraceElement } from '../model/types';
import { compound, type Command } from './command';
import { editSome } from './levels';
import { patchCommand } from './patch';

const projectLens = { get: (d: Project) => d, set: (_d: Project, v: Project) => v };

/** Adds the pictures the world does not have yet, as one undo step with whatever `make` does next. */
export function withPictures(doc: Project, pictures: readonly Picture[], label: string, make: (doc: Project) => Command | null): Command | null {
  const known = new Set(doc.pictures.map((p) => p.id));
  const added = pictures.filter((p) => !known.has(p.id));
  const first = added.length ? patchCommand<Project>(label, projectLens, doc, { pictures: [...doc.pictures, ...added] }) : null;
  if (!first) return make(doc);
  const then = make(first.apply(doc));
  return then && compound(label, [first, then]);
}

export function updateTrace(doc: Project, sheetId: string, roomId: string, id: string, patch: Partial<Pick<TraceElement, 'opacity' | 'front'>>, label: string): Command | null {
  const same = (e: TraceElement) => (patch.opacity ?? e.opacity) === e.opacity && (patch.front ?? e.front) === e.front;
  return editSome(doc, sheetId, roomId, label, (e) => (e.id === id && isTrace(e) && !same(e) ? { ...e, ...patch } : e));
}

export function turnPhoto(doc: Project, sheetId: string, roomId: string, id: string): Command | null {
  return editSome(doc, sheetId, roomId, 'Turn photo', (e) => (e.id === id && isTrace(e) ? turnTrace(e) : e));
}
