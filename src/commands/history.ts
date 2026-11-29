import type { Project } from '../model/types';
import { compound, type Command } from './command';

/**
 * Undo and redo stacks. History lasts for the whole session (no limit).
 * Holds commands only; the current document lives in the Editor.
 */
export class History {
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];

  /**
   * Applies a command and records it. A new edit clears the redo stack.
   * With `merge`, the command joins the previous undo step instead (used when
   * a held key repeats, so holding an arrow key is still one gesture).
   */
  execute(doc: Project, command: Command, merge = false): Project {
    const next = command.apply(doc);
    if (next !== doc) this.record(command, merge);
    return next;
  }

  /** Records a command that the caller has already applied. */
  record(command: Command, merge = false): void {
    const last = this.undoStack.at(-1);
    if (merge && last && this.redoStack.length === 0) {
      this.undoStack[this.undoStack.length - 1] = compound(last.label, [last, command]);
    } else {
      this.undoStack.push(command);
    }
    this.redoStack = [];
  }

  undo(doc: Project): Project {
    const command = this.undoStack.pop();
    if (!command) return doc;
    this.redoStack.push(command);
    return command.revert(doc);
  }

  redo(doc: Project): Project {
    const command = this.redoStack.pop();
    if (!command) return doc;
    this.undoStack.push(command);
    return command.apply(doc);
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoLabel(): string | null {
    return this.undoStack.at(-1)?.label ?? null;
  }

  get redoLabel(): string | null {
    return this.redoStack.at(-1)?.label ?? null;
  }

  get undoDepth(): number {
    return this.undoStack.length;
  }

  get redoDepth(): number {
    return this.redoStack.length;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
