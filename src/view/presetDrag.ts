import type { Command } from '../commands/command';
import { levelPlacer, levelPresetBounds, type LevelPlacement } from '../editor/levelPresets';
import { placePreset, presetBounds, type Placement } from '../editor/presets';
import { levelOrigin, playerHeight } from '../model/levels';
import type { LevelPreset, Preset, Vec } from '../model/types';
import type { CanvasView } from './canvasView';

/** How far (screen px) the pointer must move before a press on a card becomes a drag. */
const DRAG_PX = 4;

/** What a drag carries: where it would land under a point of the map, and how it is put down. */
interface Carried<P extends { command: Command }> {
  /** `mod` is whether Mod is held, which swaps snapping. */
  at(world: Vec, mod: boolean): P | null;
  /** Commits the preview of `placed`. */
  drop(placed: P): boolean;
}

/** Dragging a preset of rooms from the drawer onto the map. */
export function startPresetDrag(view: CanvasView, preset: Preset, down: PointerEvent, onEnd?: (placed: boolean) => void): void {
  const { editor } = view;
  const bounds = presetBounds(preset, view.measureText());
  if (!bounds) return;
  let last: { dx: number; dy: number; placed: Placement | null } | null = null;
  carry<Placement>(
    view,
    down,
    {
      at: (world, mod) => {
        // The pointer holds the preset by its middle; its top-left corner snaps.
        const corner = view.snap({ x: world.x - bounds.width / 2, y: world.y - bounds.height / 2 }, mod);
        const [dx, dy] = [corner.x - bounds.x, corner.y - bounds.y];
        if (!last || last.dx !== dx || last.dy !== dy) last = { dx, dy, placed: placePreset(editor.doc, editor.activeSheetId, preset, dx, dy, editor.activeLayerId) };
        return last.placed;
      },
      drop: (placed) => {
        editor.resetContext();
        return editor.commitPreview({ touched: placed.roomIds, select: placed.select });
      },
    },
    onEnd,
  );
}

/** Dragging a preset of pieces of a level into the open level. */
export function startLevelPresetDrag(view: CanvasView, preset: LevelPreset, down: PointerEvent, onEnd?: (placed: boolean) => void): void {
  const { editor } = view;
  const room = editor.levelRoomId === null ? undefined : editor.index.room(editor.levelRoomId);
  const bounds = levelPresetBounds(preset, playerHeight(editor.doc.settings));
  const place = levelPlacer(editor, preset);
  if (!room || !bounds || !place) return;
  const origin = levelOrigin(room);
  let last: { x: number; y: number; placed: LevelPlacement | null } | null = null;
  carry<LevelPlacement>(
    view,
    down,
    {
      at: (world, mod) => {
        // Its first tile snaps, rather than its edge, so pieces drawn off the tiles keep their place on them.
        const free = editor.freehand !== mod;
        const first = view.snap({ x: world.x - bounds.x - bounds.width / 2, y: world.y - bounds.y - bounds.height / 2 }, mod);
        const [x, y] = [first.x - origin.x, first.y - origin.y];
        if (!last || last.x !== x || last.y !== y) last = { x, y, placed: place({ x, y }, free) };
        return last.placed;
      },
      drop: (placed) => {
        if (!editor.commitPreview()) return false;
        view.setTool('select');
        editor.setElementSelection(placed.ids);
        return true;
      },
    },
    onEnd,
  );
}

/**
 * Follows the pointer from a press on a card. While it is over the canvas,
 * the placed copy is shown live; letting go there places it as one undo step
 * and selects it. Letting go elsewhere, or pressing Esc, places nothing.
 */
function carry<P extends { command: Command }>(view: CanvasView, down: PointerEvent, carried: Carried<P>, onEnd?: (placed: boolean) => void): void {
  const { editor } = view;
  let dragging = false;
  let shown: P | null = null;

  const update = (e: PointerEvent) => {
    const world = view.clientToWorld(e.clientX, e.clientY);
    const next = world && carried.at(world, e.metaKey || e.ctrlKey);
    if (next === shown) return;
    shown = next;
    editor.setPreview(next?.command ?? null);
  };

  const finish = (place: boolean) => {
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('keydown', key, true);
    document.body.classList.remove('dragging-preset');
    let placed = false;
    if (place && shown) {
      placed = carried.drop(shown);
      if (placed) view.canvas.focus({ preventScroll: true });
    } else if (shown) {
      editor.cancelPreview();
    }
    shown = null;
    onEnd?.(placed);
  };
  const move = (e: PointerEvent) => {
    if (!dragging) {
      if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < DRAG_PX) return;
      dragging = true;
      document.body.classList.add('dragging-preset');
    }
    update(e);
  };
  const up = (e: PointerEvent) => {
    if (dragging) update(e);
    finish(dragging);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    finish(false);
  };
  window.addEventListener('pointermove', move, true);
  window.addEventListener('pointerup', up, true);
  window.addEventListener('keydown', key, true);
}
