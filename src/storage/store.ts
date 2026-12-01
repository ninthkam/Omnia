import type { FileHandle } from './files';

/**
 * Where the project is kept in the browser between visits: the current
 * project (autosaved), and rolling recovery snapshots. The project is kept
 * as the same JSON text as a project file, so reading it back goes through
 * the same checks and migrations as opening a file.
 */

export interface SavedProject {
  json: string;
  savedAt: number;
  /** Whether it has changes that are not in its file on disk. */
  dirty: boolean;
  /** The file it was opened from or saved to, if any. */
  fileName: string | null;
  /** Chrome's handle to that file, so Save writes to it again after a reload. */
  handle: FileHandle | null;
}

export interface SnapshotInfo {
  id: number;
  takenAt: number;
  /** Why it was taken, e.g. "Autosave" or "Before opening Deep Hollow.omnia.json". */
  reason: string;
  name: string;
  sheets: number;
  rooms: number;
}

export interface ProjectStore {
  loadCurrent(): Promise<SavedProject | null>;
  saveCurrent(p: SavedProject): Promise<void>;
  /** Adds a snapshot and drops the oldest beyond `keep`. */
  addSnapshot(info: Omit<SnapshotInfo, 'id'>, json: string, keep: number): Promise<void>;
  /** Newest first. */
  listSnapshots(): Promise<SnapshotInfo[]>;
  snapshotJson(id: number): Promise<string | null>;
}

/** A store in memory (unit tests, and browsers without IndexedDB). */
export class MemoryStore implements ProjectStore {
  current: SavedProject | null = null;
  snapshots: { info: SnapshotInfo; json: string }[] = [];
  private nextId = 1;

  async loadCurrent() {
    return this.current;
  }
  async saveCurrent(p: SavedProject) {
    this.current = p;
  }
  async addSnapshot(info: Omit<SnapshotInfo, 'id'>, json: string, keep: number) {
    this.snapshots.push({ info: { ...info, id: this.nextId++ }, json });
    while (this.snapshots.length > keep) this.snapshots.shift();
  }
  async listSnapshots() {
    return this.snapshots.map((s) => s.info).reverse();
  }
  async snapshotJson(id: number) {
    return this.snapshots.find((s) => s.info.id === id)?.json ?? null;
  }
}

/**
 * The store in IndexedDB (not localStorage, which is capped at about 5 MB:
 * too small for a large world with its snapshots). Snapshot details and
 * their JSON are kept apart, so listing snapshots does not read every map.
 */
export class IdbStore implements ProjectStore {
  private db: Promise<IDBDatabase>;

  constructor(name = 'omnia') {
    this.db = new Promise((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('current');
        db.createObjectStore('snapshots', { keyPath: 'id', autoIncrement: true });
        db.createObjectStore('snapshotData');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async loadCurrent(): Promise<SavedProject | null> {
    const db = await this.db;
    return (await request(db.transaction('current').objectStore('current').get('project'))) ?? null;
  }

  async saveCurrent(p: SavedProject): Promise<void> {
    const db = await this.db;
    const tx = db.transaction('current', 'readwrite');
    try {
      tx.objectStore('current').put(p, 'project');
    } catch (e) {
      // A file handle that cannot be stored: keep the project without it.
      if (!(e instanceof DOMException && e.name === 'DataCloneError') || !p.handle) throw e;
      tx.objectStore('current').put({ ...p, handle: null }, 'project');
    }
    await done(tx);
  }

  async addSnapshot(info: Omit<SnapshotInfo, 'id'>, json: string, keep: number): Promise<void> {
    const db = await this.db;
    const tx = db.transaction(['snapshots', 'snapshotData'], 'readwrite');
    const meta = tx.objectStore('snapshots');
    const data = tx.objectStore('snapshotData');
    const id = (await request(meta.add(info))) as number;
    data.put(json, id);
    const keys = (await request(meta.getAllKeys())) as number[];
    for (const old of keys.sort((a, b) => a - b).slice(0, Math.max(0, keys.length - keep))) {
      meta.delete(old);
      data.delete(old);
    }
    await done(tx);
  }

  async listSnapshots(): Promise<SnapshotInfo[]> {
    const db = await this.db;
    const all = (await request(db.transaction('snapshots').objectStore('snapshots').getAll())) as SnapshotInfo[];
    return all.sort((a, b) => b.id - a.id);
  }

  async snapshotJson(id: number): Promise<string | null> {
    const db = await this.db;
    return ((await request(db.transaction('snapshotData').objectStore('snapshotData').get(id))) as string | undefined) ?? null;
  }
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
