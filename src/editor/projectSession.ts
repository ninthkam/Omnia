import { patchCommand } from '../commands/patch';
import { createProject } from '../model/project';
import type { Project } from '../model/types';
import type { Autosaver } from '../storage/autosave';
import { fileNameFor, openFile, PROJECT_FILE, saveFile, type FileHandle } from '../storage/files';
import { parseProject, serializeProject } from '../storage/serialize';
import type { Editor } from './editor';

/**
 * The project's link to a file on disk: which file it came from, and
 * whether it has changes not yet saved there. New, Open and Recover never
 * ask first: they take a recovery snapshot of the current project, then
 * replace it.
 */
export class ProjectSession {
  private handle: FileHandle | null;
  private _fileName: string | null;
  /** The document as it is in the file (null: changed since, or never saved). */
  private savedDoc: Project | null;
  private listeners = new Set<() => void>();
  autosaver: Autosaver | null = null;

  constructor(
    private editor: Editor,
    start: { fileName: string | null; handle: FileHandle | null; dirty: boolean } = { fileName: null, handle: null, dirty: false },
  ) {
    this.handle = start.handle;
    this._fileName = start.fileName;
    this.savedDoc = start.dirty ? null : editor.doc;
    editor.subscribe(() => this.updateTitle());
    this.updateTitle();
  }

  get fileName(): string | null {
    return this._fileName;
  }

  /** Changes not yet saved to the file (or, for a project never saved, any content at all). */
  get dirty(): boolean {
    return this.editor.doc !== this.savedDoc;
  }

  get hasFile(): boolean {
    return this.handle !== null;
  }

  meta() {
    return { dirty: this.dirty, fileName: this._fileName, handle: this.handle };
  }

  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  /** A new, empty project. */
  async newProject(): Promise<void> {
    await this.replace(createProject(), null, null, 'Before starting a new world');
    this.editor.say('New world (the previous one is in Recover)');
    this.editor.dispatch(null);
  }

  /** Opens a world that is not from a file (the sample world), after a recovery snapshot of the current one. */
  async openWorld(doc: Project, reason: string, message: string): Promise<void> {
    await this.replace(doc, null, null, reason);
    this.editor.say(message);
    this.editor.dispatch(null);
  }

  /** Mod+O: opens a project file. */
  async open(): Promise<boolean> {
    let file;
    try {
      file = await openFile(PROJECT_FILE);
    } catch (e) {
      return this.fail('Could not open the file', e);
    }
    if (!file) return false;
    let doc: Project;
    try {
      doc = parseProject(file.text);
    } catch (e) {
      // The current map is left as it was.
      return this.fail(`Could not open ${file.name}`, e);
    }
    await this.replace(doc, file.handle, file.name, `Before opening ${file.name}`);
    this.editor.say(`Opened ${file.name}`);
    this.editor.dispatch(null);
    return true;
  }

  /** Mod+S: saves to the project's file, asking where the first time. */
  save(): Promise<boolean> {
    return this.write(false);
  }

  /** Mod+Shift+S: saves to a new file. */
  saveAs(): Promise<boolean> {
    return this.write(true);
  }

  /** Restores a recovery snapshot, after taking a snapshot of the current project. */
  async recover(id: number): Promise<boolean> {
    const json = await this.autosaver?.snapshotJson(id);
    if (!json) return this.fail('That snapshot is no longer there', null);
    let doc: Project;
    try {
      doc = parseProject(json);
    } catch (e) {
      return this.fail('Could not read that snapshot', e);
    }
    // A snapshot is not the file on disk, so it counts as unsaved changes to the same file.
    await this.replace(doc, this.handle, this._fileName, 'Before recovering a snapshot', true);
    this.editor.say('Recovered the snapshot (the map before it is in Recover too)');
    this.editor.dispatch(null);
    return true;
  }

  /** Renames the project (one undo step). */
  rename(name: string): void {
    this.editor.dispatch(patchCommand('Rename world', { get: (d) => d, set: (_d, v) => v }, this.editor.doc, { name }));
  }

  private async write(saveAs: boolean): Promise<boolean> {
    const doc = this.editor.doc;
    const suggested = this._fileName ?? fileNameFor(doc.name, PROJECT_FILE);
    let written;
    try {
      written = await saveFile(serializeProject(doc), PROJECT_FILE, suggested, saveAs ? null : this.handle);
    } catch (e) {
      return this.fail('Could not save', e);
    }
    if (written === undefined) return false; // cancelled
    this.handle = written;
    this._fileName = written?.name ?? suggested;
    this.savedDoc = doc;
    this.editor.say(written ? `Saved to ${this._fileName}` : `Downloaded ${this._fileName}`);
    this.editor.dispatch(null);
    this.changed();
    return true;
  }

  private async replace(doc: Project, handle: FileHandle | null, fileName: string | null, reason: string, dirty = false): Promise<void> {
    // Keep the project being replaced, so it can be got back from Recover.
    await this.autosaver?.snapshot(reason);
    this.editor.replaceDocument(doc);
    this.handle = handle;
    this._fileName = fileName;
    this.savedDoc = dirty ? null : this.editor.doc;
    this.changed();
    await this.autosaver?.flush();
  }

  private fail(text: string, e: unknown): false {
    const detail = e instanceof Error ? `: ${e.message}` : '';
    this.editor.say(`${text}${detail}`);
    this.editor.dispatch(null);
    return false;
  }

  private changed(): void {
    this.updateTitle();
    this.autosaver?.changed();
    for (const l of this.listeners) l();
  }

  private lastTitle = '';
  private updateTitle(): void {
    if (typeof document === 'undefined') return;
    const title = `${this.dirty ? '● ' : ''}${this.editor.doc.name} – Omnia`;
    if (title !== this.lastTitle) document.title = this.lastTitle = title;
  }
}
