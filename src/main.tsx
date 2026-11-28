import { render } from 'preact';
import { runAction } from './editor/actions';
import { Editor } from './editor/editor';
import { PrefsStore } from './editor/prefs';
import { DEFAULT_KEYMAP, matchAction } from './input/keymap';
import { IS_MAC, isTypingTarget } from './input/platform';
import { createProject } from './model/project';
import { App } from './ui/App';
import type { CanvasView } from './view/canvasView';
import './styles.css';

// Autosave and Save/Open arrive in build step 7; for now each load starts a new project.
const editor = new Editor(createProject());
const prefs = new PrefsStore();
let view: CanvasView | null = null;

window.addEventListener('keydown', (e) => {
  if (isTypingTarget(e.target)) {
    if (e.key === 'Escape') (e.target as HTMLElement).blur();
    return;
  }
  const action = matchAction(e, DEFAULT_KEYMAP, IS_MAC);
  if (!action) return;
  e.preventDefault();
  // Holding a key repeats only undo and redo.
  if (e.repeat && action !== 'edit.undo' && action !== 'edit.redo') return;
  runAction(action, editor, view);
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
