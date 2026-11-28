import type { Editor } from '../editor/editor';
import { IS_MAC } from '../input/platform';
import type { CanvasView } from '../view/canvasView';
import { useSubscribe } from './useSubscribe';

function fmt(v: number): string {
  const r = Math.round(v * 100) / 100;
  return (r === 0 ? 0 : r).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export function StatusBar(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(view);
  if (!view) return <footer class="statusbar" />;

  const { camera, pointer, snapActive } = view.info;
  const { grid, scale } = editor.displayDoc.settings;
  const division = { 1: 'full cell', 2: '½ cell', 4: '¼ cell' }[grid.snapDivision];
  const flipped = (grid.mode === 'snap') !== snapActive;
  const mod = IS_MAC ? '⌘' : 'Ctrl';

  return (
    <footer class="statusbar" data-testid="status">
      <span data-testid="zoom">{Math.round(camera.zoom * 100)}%</span>
      <span data-testid="pointer">
        {pointer
          ? `${fmt(pointer.x / grid.cellSize)}, ${fmt(pointer.y / grid.cellSize)} cells` +
            (scale.gamePixelsPerCell
              ? ` · ${fmt((pointer.x / grid.cellSize) * scale.gamePixelsPerCell)}, ${fmt((pointer.y / grid.cellSize) * scale.gamePixelsPerCell)} px`
              : '')
          : '—'}
      </span>
      <span data-testid="snap" class={snapActive ? 'accent' : ''}>
        {snapActive ? `Snap: ${division}` : 'Guide only'}
        {flipped ? ` (${mod} held)` : ''}
      </span>
      <span class="grow" />
      <span class="muted">{editor.undoLabel ? `Undo: ${editor.undoLabel}` : 'No edits yet'}</span>
    </footer>
  );
}
