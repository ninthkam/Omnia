import type { Command } from '../commands/command';
import { History } from '../commands/history';
import { deepFreeze } from '../model/freeze';
import { findSheet } from '../model/project';
import type { Project, Sheet } from '../model/types';

type Listener = () => void;

/**
 * The one place the document changes. Tools and UI call `dispatch` (or the
 * preview methods during a gesture); everything else reads `displayDoc` and
 * subscribes for changes.
 *
 * A preview is a command shown live during a gesture (a drag, a slider
 * movement) but not yet recorded. `commitPreview` records it as one undo step.
 */
export class Editor {
  private committed: Project;
  private history = new History();
  private preview: Command | null = null;
  private previewDoc: Project | null = null;
  private listeners = new Set<Listener>();
  /** Session state, not saved: which sheet is being edited. */
  activeSheetId: string;

  constructor(doc: Project) {
    this.committed = deepFreeze(doc);
    this.activeSheetId = doc.sheets[0]!.id;
  }

  /** The last committed document (what undo and saving work from). */
  get doc(): Project {
    return this.committed;
  }

  /** What should be shown: the committed document plus any live preview. */
  get displayDoc(): Project {
    return this.previewDoc ?? this.committed;
  }

  get activeSheet(): Sheet {
    return findSheet(this.displayDoc, this.activeSheetId);
  }

  get hasPreview(): boolean {
    return this.preview !== null;
  }

  dispatch(command: Command | null): void {
    this.clearPreview();
    if (command) this.committed = deepFreeze(this.history.execute(this.committed, command));
    this.emit();
  }

  /** Shows a command live without recording it. Pass null to clear. */
  setPreview(command: Command | null): void {
    this.preview = command;
    this.previewDoc = command ? deepFreeze(command.apply(this.committed)) : null;
    this.emit();
  }

  /** Records the current preview as one undo step. */
  commitPreview(): void {
    const command = this.preview;
    this.dispatch(command);
  }

  cancelPreview(): void {
    if (!this.preview) return;
    this.clearPreview();
    this.emit();
  }

  undo(): void {
    this.clearPreview();
    this.committed = deepFreeze(this.history.undo(this.committed));
    this.emit();
  }

  redo(): void {
    this.clearPreview();
    this.committed = deepFreeze(this.history.redo(this.committed));
    this.emit();
  }

  get canUndo(): boolean {
    return this.history.canUndo;
  }

  get canRedo(): boolean {
    return this.history.canRedo;
  }

  get undoLabel(): string | null {
    return this.history.undoLabel;
  }

  get redoLabel(): string | null {
    return this.history.redoLabel;
  }

  get undoDepth(): number {
    return this.history.undoDepth;
  }

  /** Replaces the whole document (opening a file). History starts fresh. */
  replaceDocument(doc: Project): void {
    this.clearPreview();
    this.history.clear();
    this.committed = deepFreeze(doc);
    this.activeSheetId = doc.sheets[0]!.id;
    this.emit();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private clearPreview(): void {
    this.preview = null;
    this.previewDoc = null;
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }
}
