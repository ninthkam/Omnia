/**
 * Reading and writing files on disk. In Chrome this uses the File System
 * Access API, so Save writes straight back to the file that was opened.
 * Other browsers fall back to an upload box and a download.
 */

export interface FileKind {
  description: string;
  /** Full extension, e.g. ".omnia.json". */
  extension: string;
}

export const PROJECT_FILE: FileKind = { description: 'Omnia project', extension: '.omnia.json' };
export const LIBRARY_FILE: FileKind = { description: 'Omnia preset library', extension: '.omnia-presets.json' };

/** A file handle from the File System Access API (only the parts we use). */
export interface FileHandle {
  readonly kind: 'file';
  readonly name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
  queryPermission?(opts: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission?(opts: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
}

interface PickerWindow {
  showOpenFilePicker?(opts: object): Promise<FileHandle[]>;
  showSaveFilePicker?(opts: object): Promise<FileHandle>;
}

const w = () => window as unknown as PickerWindow;

export function hasFileAccess(): boolean {
  return typeof w().showOpenFilePicker === 'function' && typeof w().showSaveFilePicker === 'function';
}

/** The person closed the file picker without choosing. */
export function isCancel(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError';
}

function pickerTypes(kind: FileKind) {
  // Pickers only take the last part of an extension; the suggested name carries the rest.
  return [{ description: kind.description, accept: { 'application/json': ['.json'] } }];
}

/** "World" -> "World.omnia.json" (characters that are not allowed in file names are replaced). */
export function fileNameFor(name: string, kind: FileKind): string {
  const base = name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Untitled';
  return base + kind.extension;
}

/** Asks for a file to open. Returns null if the person cancels. */
export async function openFile(kind: FileKind): Promise<{ text: string; name: string; handle: FileHandle | null } | null> {
  if (hasFileAccess()) {
    try {
      const [handle] = await w().showOpenFilePicker!({ id: 'omnia', types: pickerTypes(kind), multiple: false });
      if (!handle) return null;
      const file = await handle.getFile();
      return { text: await file.text(), name: handle.name, handle };
    } catch (e) {
      if (isCancel(e)) return null;
      throw e;
    }
  }
  const file = await uploadBox(kind);
  return file ? { text: await file.text(), name: file.name, handle: null } : null;
}

/**
 * Writes text to a file. With a handle (and permission, which Chrome may ask
 * for again after a reload) it writes straight to that file; otherwise it
 * asks where to save. Without the File System Access API it downloads.
 * Returns the handle written to, null for a download, or undefined if the
 * person cancelled.
 */
export async function saveFile(text: string, kind: FileKind, suggestedName: string, handle: FileHandle | null): Promise<FileHandle | null | undefined> {
  if (!hasFileAccess()) {
    download(text, suggestedName);
    return null;
  }
  try {
    let target = handle;
    if (target && !(await writable(target))) target = null;
    target ??= await w().showSaveFilePicker!({ id: 'omnia', suggestedName, types: pickerTypes(kind) });
    const stream = await target.createWritable();
    await stream.write(text);
    await stream.close();
    return target;
  } catch (e) {
    if (isCancel(e)) return undefined;
    throw e;
  }
}

async function writable(handle: FileHandle): Promise<boolean> {
  if (!handle.queryPermission) return true;
  if ((await handle.queryPermission({ mode: 'readwrite' })) === 'granted') return true;
  return (await handle.requestPermission?.({ mode: 'readwrite' })) === 'granted';
}

function download(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function uploadBox(kind: FileKind): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = `${kind.extension},.json,application/json`;
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
