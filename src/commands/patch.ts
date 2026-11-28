import { deepEqual } from '../model/equal';
import type { Project } from '../model/types';
import type { Command, Lens } from './command';

/**
 * Builds a command that sets some properties of one object in the document.
 * The previous values are read from `doc` now, so the command is plain data
 * and can be applied, reverted and re-applied any number of times.
 *
 * Returns null when the patch would change nothing, so no-op edits never
 * create an undo step.
 */
export function patchCommand<T extends object>(
  label: string,
  lens: Lens<T>,
  doc: Project,
  patch: Partial<T>,
): Command | null {
  const current = lens.get(doc) as Record<string, unknown>;
  const keys = Object.keys(patch);
  const changed = keys.filter((k) => !deepEqual(current[k], (patch as Record<string, unknown>)[k]));
  if (changed.length === 0) return null;

  const after: Record<string, unknown> = {};
  const before: Record<string, unknown> = {};
  const absentBefore: string[] = [];
  for (const k of changed) {
    after[k] = (patch as Record<string, unknown>)[k];
    if (Object.prototype.hasOwnProperty.call(current, k)) before[k] = current[k];
    else absentBefore.push(k);
  }

  return {
    label,
    apply: (d) => lens.set(d, { ...lens.get(d), ...after } as T),
    revert: (d) => {
      const restored: Record<string, unknown> = { ...lens.get(d), ...before };
      for (const k of absentBefore) delete restored[k];
      return lens.set(d, restored as T);
    },
  };
}
