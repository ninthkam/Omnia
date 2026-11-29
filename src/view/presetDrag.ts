import { placePreset, presetBounds, type Placement } from '../editor/presets';
import type { Preset } from '../model/types';
import type { CanvasView } from './canvasView';

/** How far (screen px) the pointer must move before a press on a card becomes a drag. */
const DRAG_PX = 4;

/**
 * Dragging a preset card onto the map. While the pointer is over the map,
 * the placed copy is shown live (snapped, with its doors and icons); letting
 * go there places it as one undo step and selects it. Letting go elsewhere,
 * or pressing Esc, places nothing.
 */
export function startPresetDrag(view: CanvasView, preset: Preset, down: PointerEvent, onEnd?: (placed: boolean) => void): void {
  const { editor } = view;
  const bounds = presetBounds(preset, view.measureText());
  if (!bounds) return;
  let dragging = false;
  let placement: Placement | null = null;
  let lastKey = '';

  const update = (e: PointerEvent) => {
    const world = view.clientToWorld(e.clientX, e.clientY);
    if (!world) {
      if (placement) editor.setPreview(null);
      placement = null;
      lastKey = '';
      return;
    }
    // The pointer holds the preset by its middle; its top-left corner snaps.
    const corner = view.snap({ x: world.x - bounds.width / 2, y: world.y - bounds.height / 2 }, e.metaKey || e.ctrlKey);
    const dx = corner.x - bounds.x;
    const dy = corner.y - bounds.y;
    const key = `${dx},${dy}`;
    if (key === lastKey) return;
    lastKey = key;
    placement = placePreset(editor.doc, editor.activeSheetId, preset, dx, dy, editor.activeLayerId);
    editor.setPreview(placement?.command ?? null);
  };

  const finish = (place: boolean) => {
    window.removeEventListener('pointermove', move, true);
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('keydown', key, true);
    document.body.classList.remove('dragging-preset');
    let placed = false;
    if (place && placement) {
      editor.resetContext();
      placed = editor.commitPreview({ touched: placement.roomIds, select: placement.select });
      if (placed) view.canvas.focus({ preventScroll: true });
    } else if (placement) {
      editor.cancelPreview();
    }
    placement = null;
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
