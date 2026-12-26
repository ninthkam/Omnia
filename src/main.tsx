import { render } from 'preact';
import { copySource, deleteSelection, runAction } from './editor/actions';
import { Editor } from './editor/editor';
import { PrefsStore } from './editor/prefs';
import { addPhotoFiles, isPhotoFile } from './editor/photos';
import { parseClip, parsePictures, parseTerrain, serializeClip, serializeTerrain } from './editor/clipboard';
import { deleteTerrain, placeTerrain, selectedToCopy } from './editor/levelActions';
import { placeCopies } from './editor/paste';
import { DEFAULT_KEYMAP, LEVEL_ACTIONS, matchAction, REPEATING_ACTIONS, type ActionId } from './input/keymap';
import { IS_MAC, isTypingTarget, isPressable } from './input/platform';
import { App } from './ui/App';
import type { CanvasView } from './view/canvasView';
import { Autosaver } from './storage/autosave';
import { loadAutosave } from './storage/startup';
import { IdbStore, MemoryStore, type ProjectStore } from './storage/store';
import { ProjectSession } from './editor/projectSession';
import { exportDialog } from './ui/ExportDialog';
import { TabPresence } from './storage/tabPresence';
import './styles.css';

// Development only: open with ?stress to load the seeded stress-test map.
// It autosaves to a store of its own, so it never replaces your own work.
const stress = import.meta.env.DEV && new URLSearchParams(location.search).has('stress');
const storeName = stress ? 'omnia-stress' : 'omnia';
const store: ProjectStore = typeof indexedDB !== 'undefined' ? new IdbStore(storeName) : new MemoryStore();
// Other tabs open on the same autosave (each tab warns while there are any).
const presence = new TabPresence(storeName);
window.addEventListener('pagehide', () => presence.close());

// Reopen the autosaved project, if there is one.
const start = stress ? { doc: (await import('./dev/stressMap')).generateStressMap(), saved: null } : await loadAutosave(store);
const editor = new Editor(start.doc);
const session = new ProjectSession(editor, start.saved ?? undefined);
const autosaver = new Autosaver(editor, store, () => session.meta());
session.autosaver = autosaver;
if (start.saved) autosaver.markSaved();
else void autosaver.flush();

// Save as soon as the tab is hidden; warn before closing with changes not saved to a file.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') void autosaver.flush();
});
window.addEventListener('beforeunload', (e) => {
  void autosaver.flush();
  if (session.dirty && editor.doc.sheets.some((s) => s.rooms.length || s.icons.length || s.notes.length)) e.preventDefault();
});

const prefs = new PrefsStore();
let view: CanvasView | null = null;

/** The shortcuts that work while a level is played. Undo there only goes back over changes to the character. */
const PLAY_ACTIONS: ReadonlySet<ActionId> = new Set<ActionId>(['file.save', 'edit.undo', 'edit.redo', 'view.character']);

window.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return; // a popup has the keyboard
  // While a level is played the keys move the character, and only a few shortcuts work.
  if (view?.play.active && !isTypingTarget(e.target) && !PLAY_ACTIONS.has(matchAction(e, DEFAULT_KEYMAP, IS_MAC, true) ?? 'cancel')) return;
  // Arrow keys on a focused slider move the slider, not the selection.
  if (e.key.startsWith('Arrow') && (e.target as HTMLInputElement | null)?.type === 'range') return;
  if (isTypingTarget(e.target)) {
    if (e.key === 'Escape') (e.target as HTMLElement).blur();
    return;
  }
  const action = matchAction(e, DEFAULT_KEYMAP, IS_MAC, editor.levelRoomId !== null);
  if (!action) return;
  // Enter on a focused button presses that button.
  if (e.key === 'Enter' && isPressable(e.target)) return;
  e.preventDefault();
  if (editor.levelRoomId !== null && !LEVEL_ACTIONS.has(action)) return; // acts on the map, which is out of sight
  if (e.repeat && !REPEATING_ACTIONS.has(action)) return;
  if (action === 'file.save') void session.save();
  else if (action === 'file.saveAs') void session.saveAs();
  else if (action === 'file.open') void session.open();
  else if (action === 'file.export') {
    view?.cancelGesture();
    exportDialog.set(true);
  }
  else runAction(action, editor, view, e.repeat);
});

// Copy, cut and paste use the browser's clipboard events, so the system
// clipboard works (including between tabs) without a permission prompt.
let pasteStep = 1;
const popupOpen = () => document.querySelector('dialog[open]') !== null || view?.play.active === true;
const copySelection = () => {
  if (editor.levelRoomId !== null) return serializeTerrain(selectedToCopy(editor), editor.doc.pictures);
  const c = copySource(editor);
  return serializeClip(c.rooms, c.groups, c.doors, c, editor.doc.pictures);
};
// While a level is open, copy, cut and paste act on its terrain, never on the map.
const hasCopyable = () => editor.levelRoomId !== null ? editor.elementSelection.size > 0 : [...editor.selection].some((id) => editor.index.room(id) || editor.index.isItem(id));
document.addEventListener('copy', (e) => {
  if (isTypingTarget(e.target) || view?.play.active || !hasCopyable() || !e.clipboardData) return;
  e.clipboardData.setData('text/plain', copySelection());
  e.preventDefault();
  pasteStep = 1;
});
document.addEventListener('cut', (e) => {
  if (isTypingTarget(e.target) || popupOpen() || !hasCopyable() || !e.clipboardData || view?.tool.active) return;
  e.clipboardData.setData('text/plain', copySelection());
  e.preventDefault();
  if (editor.levelRoomId !== null) deleteTerrain(editor, 'Cut');
  else {
    editor.resetContext();
    editor.dispatch(deleteSelection(editor, 'Cut'));
  }
  pasteStep = 0; // the first paste after a cut goes back in place
});
document.addEventListener('paste', (e) => {
  if (isTypingTarget(e.target) || popupOpen() || !e.clipboardData || view?.tool.active) return;
  const text = e.clipboardData.getData('text/plain');
  const terrain = parseTerrain(text);
  const clip = terrain ? null : parseClip(text);
  if (!terrain && !clip) {
    // A picture copied from somewhere else is a photo to draw over.
    const photos = [...e.clipboardData.files].filter(isPhotoFile);
    if (photos.length === 0) return;
    e.preventDefault();
    void addPhotoFiles(editor, photos);
    return;
  }
  e.preventDefault();
  const inLevel = editor.levelRoomId !== null;
  if (inLevel !== (terrain !== null)) {
    editor.say(terrain ? 'That was copied in a level: open one to paste it' : 'Rooms paste on the map: go back to it first');
    editor.dispatch(null);
    return;
  }
  if (terrain) {
    if (placeTerrain(editor, terrain, pasteStep, 'Paste', parsePictures(text))) pasteStep++;
    return;
  }
  if (!clip) return;
  if (placeCopies(editor, clip, pasteStep, view?.visibleRect() ?? null, 'Paste')) pasteStep++;
});

// Photos dropped on a level are added where they land. Any other file is
// refused, or Chrome would leave Omnia to show it.
const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;
document.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  e.dataTransfer!.dropEffect = popupOpen() || editor.levelRoomId === null ? 'none' : 'copy';
});
document.addEventListener('drop', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  if (popupOpen() || view?.tool.active) return;
  void addPhotoFiles(editor, [...e.dataTransfer!.files], view?.clientToWorld(e.clientX, e.clientY) ?? null);
});

render(
  <App
    editor={editor}
    prefs={prefs}
    session={session}
    presence={presence}
    lastEdited={start.saved?.savedAt ?? null}
    onView={(v) => {
      view = v;
    }}
  />,
  document.getElementById('app')!,
);

// Test hook for Playwright (development builds only).
if (import.meta.env.DEV) {
  (window as unknown as { __omnia: unknown }).__omnia = {
    editor,
    prefs,
    session,
    autosaver,
    store,
    presence,
    get view() {
      return view;
    },
  };
}
