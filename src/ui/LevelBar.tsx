import type { Editor } from '../editor/editor';
import type { PrefsStore } from '../editor/prefs';
import { roomBounds } from '../model/rooms';
import { tileSize } from '../model/levels';
import type { CanvasView } from '../view/canvasView';
import { Segmented } from './fields';
import { DEFAULT_KEYMAP, shortcutLabel } from '../input/keymap';
import { IS_MAC } from '../input/platform';
import { CharacterToggle } from './CharacterPanel';
import { PresetsToggle } from './PresetsDrawer';
import { useSubscribe } from './useSubscribe';

/** "24 × 16 tiles": the size of a room's level. */
export function levelSizeText(editor: Editor, roomId: string): string {
  const room = editor.index.room(roomId);
  const b = room && roomBounds(room);
  if (!b) return '';
  const tile = tileSize(editor.displayDoc.settings);
  const n = (v: number) => Math.round((v / tile) * 100) / 100;
  return `${n(b.width)} × ${n(b.height)} tiles`;
}

/** Tiles or Freehand: how terrain is drawn from now on. It never changes what is already there. */
export function DrawModeToggle(props: { editor: Editor; testId: string; onPick?: () => void }) {
  const { editor, testId, onPick } = props;
  return (
    <span title="How you draw (Shift+G)">
      <Segmented
        testId={testId}
        value={editor.freehand ? 'freehand' : 'tiles'}
        options={[
          { value: 'tiles', label: 'Tiles' },
          { value: 'freehand', label: 'Freehand' },
        ]}
        onChange={(v) => {
          editor.freehand = v === 'freehand';
          onPick?.();
        }}
      />
    </span>
  );
}

/** The bar over an open level: back to the map, which room this is, its size, playing it, the test character, how you draw, the levels next door and the presets. */
export function LevelBar(props: { editor: Editor; prefs: PrefsStore; view: CanvasView | null; roomId: string }) {
  const { editor, prefs, view, roomId } = props;
  useSubscribe(editor);
  useSubscribe(prefs);
  const neighbours = prefs.get().showNeighbours;
  const room = editor.index.room(roomId);
  if (!room) return null;
  return (
    <div class="level-bar" data-testid="level-bar" role="group" aria-label="Level">
      <button
        type="button"
        class="btn"
        data-testid="level-back"
        title="Back to the map (Esc)"
        onClick={() => {
          view?.cancelGesture();
          editor.exitContext();
          view?.canvas.focus();
        }}
      >
        ← Map
      </button>
      <strong data-testid="level-name">{room.name || 'Unnamed room'}</strong>
      <span class="muted" data-testid="level-size">
        {levelSizeText(editor, roomId)}
      </span>
      <button type="button" class="btn primary" data-testid="level-play" title={`Play this level (${shortcutLabel(DEFAULT_KEYMAP, 'level.play', IS_MAC)})`} onClick={() => view?.play.start()}>
        ▶ Play
      </button>
      <CharacterToggle view={view} open={prefs.get().characterInLevel} shortcut={shortcutLabel(DEFAULT_KEYMAP, 'view.character', IS_MAC)} />
      <DrawModeToggle editor={editor} testId="draw-mode" onPick={() => view?.canvas.focus()} />
      <button
        type="button"
        class={`btn ${neighbours ? 'on' : ''}`}
        data-testid="neighbours-toggle"
        aria-pressed={neighbours}
        title={`${neighbours ? 'Hide' : 'Show'} the levels this room's doors lead to (${shortcutLabel(DEFAULT_KEYMAP, 'view.neighbours', IS_MAC)}). Double-click one to open it.`}
        onClick={() => {
          view?.toggleNeighbours();
          view?.canvas.focus();
        }}
      >
        Neighbours
      </button>
      <PresetsToggle editor={editor} prefs={prefs} class="btn" />
    </div>
  );
}
