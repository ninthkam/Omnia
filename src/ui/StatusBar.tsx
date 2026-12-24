import { useEffect, useReducer } from 'preact/hooks';
import type { Editor } from '../editor/editor';
import { IS_MAC } from '../input/platform';
import { levelOrigin, tileSize } from '../model/levels';
import type { Room, Vec } from '../model/types';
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
  // Re-render once a notice has expired so it disappears.
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const notice = editor.notice;
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => tick(undefined), 4100);
    return () => clearTimeout(t);
  }, [notice]);
  if (!view) return <footer class="statusbar" />;
  const overlaps = editor.index.overlapPairCount;
  const selected = editor.selection.size;

  const { camera, pointer, snapActive } = view.info;
  const { grid, scale } = editor.displayDoc.settings;
  const division = { 1: 'full cell', 2: '½ cell', 4: '¼ cell' }[grid.snapDivision];
  const level = editor.levelRoomId === null ? null : (editor.index.room(editor.levelRoomId) ?? null);
  const flipped = (level ? !editor.freehand : grid.mode === 'snap') !== snapActive;
  const mod = IS_MAC ? '⌘' : 'Ctrl';

  return (
    <footer class="statusbar" data-testid="status">
      <span data-testid="zoom">{Math.round(camera.zoom * 100)}%</span>
      <span data-testid="pointer">
        {pointer && level
          ? tilePosition(editor, level, pointer)
          : pointer
          ? `${fmt(pointer.x / grid.cellSize)}, ${fmt(pointer.y / grid.cellSize)} cells` +
            (scale.gamePixelsPerCell
              ? ` · ${fmt((pointer.x / grid.cellSize) * scale.gamePixelsPerCell)}, ${fmt((pointer.y / grid.cellSize) * scale.gamePixelsPerCell)} px`
              : '')
          : '—'}
      </span>
      <span data-testid="snap" class={snapActive ? 'accent' : ''}>
        {snapActive ? `Snap: ${level ? 'tile' : division}` : level ? 'Freehand' : 'Guide only'}
        {flipped ? ` (${mod} held)` : ''}
      </span>
      {!level && selected > 0 && <span data-testid="selected">{selectionText(editor)}</span>}
      {level && editor.elementSelection.size > 0 && (
        <span data-testid="selected">{editor.elementSelection.size === 1 ? '1 piece selected' : `${editor.elementSelection.size} pieces selected`}</span>
      )}
      {!level && overlaps > 0 && (
        <span class="warn" data-testid="overlaps">
          ⚠ {overlaps === 1 ? '1 overlap' : `${overlaps} overlaps`}
        </span>
      )}
      {editor.context.kind !== 'map' && (
        <span class="accent" data-testid="context">
          {level
            ? `Level of ${level.name || 'room'} · Esc for the map`
            : editor.context.kind === 'parts'
            ? `Editing parts of ${editor.index.room(editor.context.roomId)?.name ?? 'room'} · Esc to finish`
            : `Inside ${editor.activeSheet.groups.find((g) => g.id === (editor.context as { groupId: string }).groupId)?.name ?? 'group'} · Esc to leave`}
        </span>
      )}
      <span class="grow" />
      {notice ? (
        <span class="warn" data-testid="notice">
          {notice}
        </span>
      ) : (
        <span class="muted">{editor.undoLabel ? `Undo: ${editor.undoLabel}` : 'No edits yet'}</span>
      )}
    </footer>
  );
}

/** "12, 5 tiles": a map point counted in tiles from where the level starts (its top-left corner). */
function tilePosition(editor: Editor, room: Room, p: Vec): string {
  const { settings } = editor.displayDoc;
  const o = levelOrigin(room);
  const tile = tileSize(settings);
  const x = (p.x - o.x) / tile;
  const y = (p.y - o.y) / tile;
  const px = settings.scale.gamePixelsPerCell;
  const perTile = px ? (px * tile) / settings.grid.cellSize : 0;
  return `${fmt(x)}, ${fmt(y)} tiles${px ? ` · ${fmt(x * perTile)}, ${fmt(y * perTile)} px` : ''}`;
}

/** "2 rooms, 1 icon selected". */
function selectionText(editor: Editor): string {
  const index = editor.index;
  let rooms = 0;
  let doors = 0;
  let icons = 0;
  let notes = 0;
  for (const id of editor.selection) {
    if (index.room(id)) rooms++;
    else if (index.isDoor(id)) doors++;
    else if (index.isIcon(id)) icons++;
    else if (index.isNote(id)) notes++;
  }
  const n = (k: number, one: string) => (k ? `${k} ${one}${k === 1 ? '' : 's'}` : '');
  return `${[n(rooms, 'room'), n(doors, 'door'), n(icons, 'icon'), n(notes, 'note')].filter(Boolean).join(', ')} selected`;
}
