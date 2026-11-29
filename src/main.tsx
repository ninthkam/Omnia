import { render } from 'preact';
import { runAction } from './editor/actions';
import { Editor } from './editor/editor';
import { PrefsStore } from './editor/prefs';
import { removeRooms } from './commands/rooms';
import { parseClip, serializeClip } from './editor/clipboard';
import { doorsOfRooms, wholeGroups } from './editor/copies';
import { placeCopies } from './editor/paste';
import { DEFAULT_KEYMAP, matchAction, REPEATING_ACTIONS } from './input/keymap';
import { IS_MAC, isTypingTarget } from './input/platform';
import { createProject } from './model/project';
import { App } from './ui/App';
import type { CanvasView } from './view/canvasView';
import './styles.css';

// Autosave and Save/Open arrive in build step 7; for now each load starts a new project.
const editor = new Editor(createProject());

// Development only: open with ?stress to load the seeded stress-test map.
if (import.meta.env.DEV && new URLSearchParams(location.search).has('stress')) {
  const { generateStressMap } = await import('./dev/stressMap');
  editor.replaceDocument(generateStressMap());
}
const prefs = new PrefsStore();
let view: CanvasView | null = null;

window.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return; // a popup has the keyboard
  // Arrow keys on a focused slider move the slider, not the selection.
  if (e.key.startsWith('Arrow') && (e.target as HTMLInputElement | null)?.type === 'range') return;
  if (isTypingTarget(e.target)) {
    if (e.key === 'Escape') (e.target as HTMLElement).blur();
    return;
  }
  const action = matchAction(e, DEFAULT_KEYMAP, IS_MAC);
  if (!action) return;
  e.preventDefault();
  if (e.repeat && !REPEATING_ACTIONS.has(action)) return;
  runAction(action, editor, view, e.repeat);
});

// Copy, cut and paste use the browser's clipboard events, so the system
// clipboard works (including between tabs) without a permission prompt.
let pasteStep = 1;
const popupOpen = () => document.querySelector('dialog[open]') !== null;
const copySelection = () => {
  const rooms = editor.selectedRooms;
  return serializeClip(rooms, wholeGroups(editor.activeSheet, editor.selection), doorsOfRooms(editor.activeSheet, rooms.map((r) => r.id)));
};
document.addEventListener('copy', (e) => {
  if (isTypingTarget(e.target) || editor.selection.size === 0 || !e.clipboardData) return;
  e.clipboardData.setData('text/plain', copySelection());
  e.preventDefault();
  pasteStep = 1;
});
document.addEventListener('cut', (e) => {
  if (isTypingTarget(e.target) || popupOpen() || editor.selectedRooms.length === 0 || !e.clipboardData || view?.tool.active) return;
  e.clipboardData.setData('text/plain', copySelection());
  e.preventDefault();
  editor.resetContext();
  editor.dispatch(removeRooms(editor.doc, editor.activeSheetId, editor.selection, 'Cut'));
  pasteStep = 0; // the first paste after a cut goes back in place
});
document.addEventListener('paste', (e) => {
  if (isTypingTarget(e.target) || popupOpen() || !e.clipboardData || view?.tool.active) return;
  const clip = parseClip(e.clipboardData.getData('text/plain'));
  if (!clip) return;
  e.preventDefault();
  if (placeCopies(editor, clip.rooms, pasteStep, view?.visibleRect() ?? null, 'Paste', clip.groups, clip.doors)) pasteStep++;
});

render(
  <App
    editor={editor}
    prefs={prefs}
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
    get view() {
      return view;
    },
  };
}
