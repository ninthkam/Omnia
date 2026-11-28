import type { Project } from '../model/types';

/**
 * An undoable edit. `apply` and `revert` are pure: each takes a document and
 * returns the next one without changing its input. One user gesture (a whole
 * drag, a whole paste) is one command.
 */
export interface Command {
  readonly label: string;
  apply(doc: Project): Project;
  revert(doc: Project): Project;
}

/** Reads and writes one object inside the document, immutably. */
export interface Lens<T extends object> {
  get(doc: Project): T;
  set(doc: Project, value: T): Project;
}

/** Several commands applied as one undo step. */
export function compound(label: string, commands: Command[]): Command {
  return {
    label,
    apply: (doc) => commands.reduce((d, c) => c.apply(d), doc),
    revert: (doc) => commands.reduceRight((d, c) => c.revert(d), doc),
  };
}
