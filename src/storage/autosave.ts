import type { Editor } from '../editor/editor';
import { withoutUnusedPictures } from '../model/photos';
import type { Project } from '../model/types';
import type { FileHandle } from './files';
import type { ProjectStore, SnapshotInfo } from './store';

export interface AutosaveOptions {
  /** Wait this long after the last change (ms). */
  delay?: number;
  /** Take a recovery snapshot at most this often while editing (ms). */
  snapshotEvery?: number;
  /** How many snapshots to keep. */
  keep?: number;
  now?: () => number;
}

export type AutosaveState = 'saved' | 'pending' | 'error';

/** File details kept with the autosave (from the project session). */
export interface FileMeta {
  dirty: boolean;
  fileName: string | null;
  handle: FileHandle | null;
}

/**
 * Saves the project to browser storage about a second after each change,
 * while the app is idle and never during a drag. Every five minutes of
 * editing it also takes a recovery snapshot, keeping the last 20.
 */
export class Autosaver {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private saved: Project;
  private savedMeta = '';
  private lastSnapshotAt: number;
  private writing: Promise<void> = Promise.resolve();
  private listeners = new Set<() => void>();
  private _state: AutosaveState = 'saved';
  private _savedAt: number | null = null;
  private readonly delay: number;
  private readonly snapshotEvery: number;
  private readonly keep: number;
  private readonly now: () => number;
  /** Milliseconds the last save spent writing the project as text (for the speed tests). */
  lastSerializeMs = 0;

  constructor(
    private editor: Editor,
    private store: ProjectStore,
    private meta: () => FileMeta,
    opts: AutosaveOptions = {},
  ) {
    this.delay = opts.delay ?? 1000;
    this.snapshotEvery = opts.snapshotEvery ?? 5 * 60_000;
    this.keep = opts.keep ?? 20;
    this.now = opts.now ?? Date.now;
    this.saved = editor.doc;
    this.savedMeta = metaKey(meta());
    this.lastSnapshotAt = this.now();
    editor.subscribe(() => this.changed());
  }

  get state(): AutosaveState {
    return this._state;
  }

  get savedAt(): number | null {
    return this._savedAt;
  }

  /** Call when the file details change (opened, saved, renamed) so they are kept too. */
  changed(): void {
    if (this.editor.doc === this.saved && metaKey(this.meta()) === this.savedMeta) return;
    this.setState('pending');
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.whenIdle(), this.delay);
  }

  /**
   * Starts from a document that is already stored (after loading or
   * replacing it), so it is not written again until it changes.
   */
  markSaved(doc: Project = this.editor.doc): void {
    this.saved = doc;
    this.savedMeta = metaKey(this.meta());
  }

  /** Saves now if anything changed (the tab is being hidden or closed). */
  flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.editor.doc === this.saved && metaKey(this.meta()) === this.savedMeta) return this.writing;
    this.writing = this.writing.then(() => this.write());
    return this.writing;
  }

  /** Takes a recovery snapshot of the current project now (before it is replaced). */
  snapshot(reason: string, doc: Project = this.editor.doc): Promise<void> {
    const json = JSON.stringify(withoutUnusedPictures(doc));
    this.writing = this.writing.then(() => this.store.addSnapshot(snapshotInfo(doc, reason, this.now()), json, this.keep)).catch(() => this.setState('error'));
    return this.writing;
  }

  listSnapshots(): Promise<SnapshotInfo[]> {
    return this.store.listSnapshots();
  }

  snapshotJson(id: number): Promise<string | null> {
    return this.store.snapshotJson(id);
  }

  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private whenIdle(): void {
    this.timer = null;
    // Never during a drag or other gesture: try again once it is over.
    if (this.editor.hasPreview) {
      this.timer = setTimeout(() => this.whenIdle(), this.delay / 2);
      return;
    }
    const idle = (globalThis as { requestIdleCallback?: (fn: () => void, o: { timeout: number }) => void }).requestIdleCallback;
    if (idle) idle(() => void this.flush(), { timeout: 500 });
    else void this.flush();
  }

  private async write(): Promise<void> {
    const doc = this.editor.doc;
    const meta = this.meta();
    const t0 = performance.now();
    const json = JSON.stringify(withoutUnusedPictures(doc));
    this.lastSerializeMs = performance.now() - t0;
    const now = this.now();
    try {
      await this.store.saveCurrent({ json, savedAt: now, ...meta });
      this.saved = doc;
      this.savedMeta = metaKey(meta);
      this._savedAt = now;
      if (now - this.lastSnapshotAt >= this.snapshotEvery) {
        this.lastSnapshotAt = now;
        await this.store.addSnapshot(snapshotInfo(doc, 'Autosave', now), json, this.keep);
      }
      this.setState(this.editor.doc === this.saved ? 'saved' : 'pending');
    } catch {
      this.setState('error');
    }
  }

  private setState(s: AutosaveState): void {
    if (s === this._state) return;
    this._state = s;
    for (const l of this.listeners) l();
  }
}

function metaKey(m: FileMeta): string {
  return `${m.dirty}|${m.fileName ?? ''}|${m.handle ? 'h' : ''}`;
}

export function snapshotInfo(doc: Project, reason: string, takenAt: number): Omit<SnapshotInfo, 'id'> {
  return {
    takenAt,
    reason,
    name: doc.name,
    sheets: doc.sheets.length,
    rooms: doc.sheets.reduce((n, s) => n + s.rooms.length, 0),
  };
}
