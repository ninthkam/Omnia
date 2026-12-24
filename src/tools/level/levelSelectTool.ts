import { addElements, moveElements, replaceElement } from '../../commands/levels';
import { hitPoint, type PointHit } from '../../geometry/pointHandles';
import { HANDLE_CURSORS, handleAnchor, hitHandle, resizeInProportion, resizeRect, type HandleId } from '../../geometry/handles';
import { copyElements, isTrigger, withTheirWires } from '../../model/logic';
import { arcText, isCallout, isMarkup, markupStart } from '../../model/markup';
import { bodyBox, isMoving } from '../../model/moving';
import { isTrace } from '../../model/photos';
import { rectContains } from '../../geometry/rect';
import { canRound, handleBox, isLoose, isSound, pointOffset, pointsOf, resized, withMovedPoints, withNewPoint, withRounded, type PointedElement } from '../../model/points';
import { elementBounds, isFigure, translateElement } from '../../model/terrain';
import type { LevelElement, Rect, RouteElement, ShapeElement, Vec } from '../../model/types';
import type { LevelFrame, Tool, ToolHost, ToolPointer } from '../tool';
import { BeatDrag, beatUnder } from './beatDrag';
import { boxBetween, drawsFree, placeBy, placePoint, toLocal, toWorldRect } from './tiles';

/** Pointer travel (screen px) before a press becomes a drag. */
const DRAG_THRESHOLD = 3;
/** How close (screen px) a click must be to a platform. */
export const PLATFORM_REACH_PX = 6;
/** Two clicks on the same point within this time are a double-click. */
const DOUBLE_CLICK_MS = 400;

type State =
  | { kind: 'idle' }
  | { kind: 'beat'; drag: BeatDrag }
  | { kind: 'press'; id: string; screen: Vec; world: Vec; alt: boolean; wasSelected: boolean }
  | { kind: 'blank'; screen: Vec; world: Vec; shift: boolean }
  | { kind: 'marquee'; from: Vec; base: ReadonlySet<string> }
  | { kind: 'move'; from: Vec; anchor: Vec; ids: ReadonlySet<string>; copies: LevelElement[] | null; loose: boolean }
  | { kind: 'resize'; element: LevelElement; handle: HandleId; start: Rect; grab: Vec }
  /** A point pressed (`hit.kind` point) or a dot between two points, which adds one. Nothing changes until the pointer travels. */
  | { kind: 'point'; shape: PointedElement; hit: PointHit; ids: ReadonlySet<number>; at: Vec; screen: Vec; grab: Vec; dragged: boolean };

/**
 * Select tool inside a level: click a piece of terrain (Shift+click for more),
 * drag to move, Alt+drag to move a copy, drag on empty space to select with a
 * box, and handles to resize. One selected shape, path or arrow shows its
 * points: drag them, or a small dot to add one, and double-click one of a
 * shape's or a route's to make it rounded or sharp. Beats slide along their
 * route, and a double-click on a callout edits its text, or on a level next
 * door (in the neighbour view) opens it. Everything lands on tile lines, or
 * anywhere with Freehand on (Mod swaps them).
 */
export class LevelSelectTool implements Tool {
  readonly id = 'select' as const;
  private state: State = { kind: 'idle' };
  private lastClick: { shape: string; index: number; at: number } | null = null;

  get active(): boolean {
    return this.state.kind !== 'idle';
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const { editor } = host;
    const f = host.levelFrame();
    if (!f) return false;
    const beat = p.shift ? null : beatUnder(p, f, host);
    if (beat) {
      this.state = { kind: 'beat', drag: new BeatDrag(f, beat.route, beat.beat, p.screen, host) };
      return true;
    }
    const point = pointAt(p, f, host);
    if (point) return this.pressPoint(point, p, f, host);
    const grabbed = this.handleAt(p, host);
    if (grabbed) {
      const element = editor.levelIndex.element(grabbed.id);
      const start = element && handleBox(element);
      if (!element || !start) return false;
      const anchor = handleAnchor(start, grabbed.handle);
      const at = toLocal(f, p.world);
      this.state = { kind: 'resize', element, handle: grabbed.handle, start, grab: { x: anchor.x - at.x, y: anchor.y - at.y } };
      return true;
    }
    const hit = elementUnder(p, f, host);
    if (!hit) {
      this.state = { kind: 'blank', screen: p.screen, world: p.world, shift: p.shift };
      return true;
    }
    const selected = editor.elementSelection;
    const wasSelected = selected.has(hit.id);
    if (p.shift) {
      const next = new Set(selected);
      if (!next.delete(hit.id)) next.add(hit.id);
      editor.setElementSelection(next);
      return false;
    }
    if (!wasSelected) editor.setElementSelection([hit.id]);
    this.state = { kind: 'press', id: hit.id, screen: p.screen, world: p.world, alt: p.alt, wasSelected };
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    const { editor } = host;
    const f = host.levelFrame();
    if (!f) return;
    if (this.state.kind === 'press' || this.state.kind === 'blank') {
      const { screen } = this.state;
      if (Math.hypot(p.screen.x - screen.x, p.screen.y - screen.y) < DRAG_THRESHOLD) return;
      this.state = this.beginDrag(this.state, f, host);
    }
    const s = this.state;
    if (s.kind === 'beat') return s.drag.move(p, host);
    const free = drawsFree(host, p.mod) || (s.kind === 'move' && s.loose);
    if (s.kind === 'point') {
      if (!s.dragged && Math.hypot(p.screen.x - s.screen.x, p.screen.y - s.screen.y) < DRAG_THRESHOLD) return;
      s.dragged = true;
      const to = placeFor(s.shape, f, { x: p.world.x + s.grab.x, y: p.world.y + s.grab.y }, free, s.hit.index);
      const [dx, dy] = [to.x - s.at.x, to.y - s.at.y];
      if (s.hit.kind === 'point' && dx === 0 && dy === 0) editor.setPreview(null);
      else this.showShape(s.hit.kind === 'point' ? withMovedPoints(s.shape, s.ids, dx, dy) : withNewPoint(s.shape, s.hit.index, to), s.shape, s.hit.kind === 'point' ? 'Move point' : 'Add point', f, host, s.hit.kind === 'point' ? s.hit.index : s.hit.index + 1);
      return;
    }
    const sheetId = editor.activeSheetId;
    const roomId = f.room.id;
    if (s.kind === 'marquee') {
      const box = boxBetween(s.from, p.world);
      host.setMarquee(box);
      const local = { ...box, ...toLocal(f, box) };
      editor.setElementSelection([...s.base, ...editor.levelIndex.elementsTouching(local).map((e) => e.id)]);
    } else if (s.kind === 'move') {
      // On tiles, the grabbed piece's corner lands on a tile line; the rest of the selection keeps its distance.
      const near = (v: number) => (free ? v : Math.round(v / f.tile) * f.tile);
      const dx = near(s.anchor.x + p.world.x - s.from.x) - s.anchor.x;
      const dy = near(s.anchor.y + p.world.y - s.from.y) - s.anchor.y;
      editor.setPreview(
        s.copies
          ? addElements(editor.doc, sheetId, roomId, s.copies.map((e) => translateElement(e, dx, dy)), 'Duplicate')
          : moveElements(editor.doc, sheetId, roomId, s.ids, dx, dy),
      );
    } else if (s.kind === 'resize') {
      const to = placePoint(f, { x: p.world.x + s.grab.x, y: p.world.y + s.grab.y }, free);
      const r = isTrace(s.element) ? resizeInProportion(s.start, s.handle, { x: p.world.x + s.grab.x - f.origin.x, y: p.world.y + s.grab.y - f.origin.y }, f.tile) : resizeRect(s.start, s.handle, to, free ? f.tile / 4 : f.tile);
      editor.setPreview(replaceElement(editor.doc, sheetId, roomId, resized(s.element, r), 'Resize'));
      const rect = toWorldRect(f, r);
      host.setMeasure({ rect, text: host.sizeLabel(rect) });
    }
  }

  up(_p: ToolPointer, host: ToolHost): void {
    const { editor } = host;
    const s = this.state;
    this.clear(host);
    if (s.kind === 'beat') return s.drag.up(host);
    if (s.kind === 'point') {
      const { hit } = s;
      const f = host.levelFrame();
      if (hit.kind === 'edge' && !s.dragged && f) {
        const at = s.shape.type === 'shape' ? s.at : placeFor(s.shape, f, { x: s.at.x + f.origin.x, y: s.at.y + f.origin.y }, host.editor.freehand);
        this.showShape(withNewPoint(s.shape, hit.index, at), s.shape, 'Add point', f, host, hit.index + 1);
      }
      host.setMeasure(null);
      const done = editor.hasPreview && editor.commitPreview();
      if (hit.kind === 'edge' ? done : !s.dragged) editor.setPointSelection([hit.kind === 'edge' ? hit.index + 1 : hit.index]);
      if (hit.kind === 'point' && !s.dragged && f && canRound(s.shape)) this.clickPoint(s.shape, hit.index, f, host);
      else this.lastClick = null;
      return;
    }
    if (s.kind === 'press') {
      editor.setPointSelection([]);
      editor.selectBeat(null);
      if (this.secondClick(s.id, -1)) {
        const e = editor.levelIndex.element(s.id);
        if (e && isCallout(e)) host.editCallout(e, false);
      }
      return editor.elementSelection.size > 1 ? editor.setElementSelection([s.id]) : undefined;
    }
    if (s.kind === 'blank' && !s.shift) {
      const next = host.neighbourAt(s.world);
      if (next && this.secondClick(next.id, -1)) return editor.switchLevel(next.id);
      // An area is picked by its edge, so what is in it can be; a click on nothing else in it takes it as well.
      const f = host.levelFrame();
      const area = f && editor.levelIndex.areaAt(toLocal(f, s.world));
      editor.setElementSelection(area ? [area.id] : []);
    }
    if ((s.kind === 'move' || s.kind === 'resize') && editor.hasPreview) {
      const done = editor.commitPreview();
      if (done && s.kind === 'move' && s.copies) editor.setElementSelection(s.copies.map((e) => e.id));
    }
  }

  cancel(host: ToolHost): void {
    if (!this.active) return;
    this.clear(host);
    host.editor.cancelPreview();
  }

  hoverCursor(p: ToolPointer, host: ToolHost): string {
    const f = host.levelFrame();
    if (!f) return 'default';
    if (beatUnder(p, f, host)) return 'move';
    const point = pointAt(p, f, host);
    if (point) return point.kind === 'point' ? 'move' : 'copy';
    const h = this.handleAt(p, host);
    if (h) return HANDLE_CURSORS[h.handle];
    return elementUnder(p, f, host) || host.neighbourAt(p.world) ? 'pointer' : 'default';
  }

  /** Whether this click on something, or on one of its points, is the second of a double-click. */
  private secondClick(id: string, index: number): boolean {
    const now = performance.now();
    const last = this.lastClick;
    this.lastClick = { shape: id, index, at: now };
    if (last?.shape !== id || last.index !== index || now - last.at > DOUBLE_CLICK_MS) return false;
    this.lastClick = null;
    return true;
  }

  /** The second click on the same point turns it from sharp to rounded, or back. */
  private clickPoint(shape: ShapeElement | RouteElement, index: number, f: LevelFrame, host: ToolHost): void {
    if (!this.secondClick(shape.id, index)) return;
    const { editor } = host;
    const smooth = !pointsOf(shape)[index]!.smooth;
    const next = withRounded(shape, new Set([index]), smooth);
    if (!isSound(next, shape)) {
      editor.say('That would make the shape cross itself');
      editor.dispatch(null);
      return;
    }
    editor.dispatch(replaceElement(editor.doc, editor.activeSheetId, f.room.id, next, smooth ? 'Round point' : 'Sharpen point'));
  }

  private pressPoint(hit: PointHit & { at: Vec }, p: ToolPointer, f: LevelFrame, host: ToolHost): boolean {
    const { editor } = host;
    const shape = editor.selectedPointed!;
    let ids = editor.pointSelection;
    if (hit.kind === 'point') {
      if (p.shift) {
        const next = new Set(ids);
        if (!next.delete(hit.index)) next.add(hit.index);
        editor.setPointSelection(next);
        return false;
      }
      if (!ids.has(hit.index)) editor.setPointSelection((ids = new Set([hit.index])));
    }
    const { at } = hit;
    const local = toLocal(f, p.world);
    this.state = { kind: 'point', shape, hit, ids, at, screen: p.screen, grab: { x: at.x - local.x, y: at.y - local.y }, dragged: false };
    return true;
  }

  /** Previews changed points. A shape that would cross itself is not shown: the last good one stays. `index` is the point that changed. */
  private showShape(next: PointedElement, was: PointedElement, label: string, f: LevelFrame, host: ToolHost, index: number): void {
    if (!isSound(next, was)) return;
    const { editor } = host;
    editor.setPreview(replaceElement(editor.doc, editor.activeSheetId, f.room.id, next, label));
    if (isLoose(next)) return;
    const rect = toWorldRect(f, spanOf(next, index));
    host.setMeasure({ rect, text: next.type === 'arc' ? arcText(next, f.tile) : host.sizeLabel(rect) });
  }

  private clear(host: ToolHost): void {
    this.state = { kind: 'idle' };
    host.setMeasure(null);
    host.setMarquee(null);
  }

  private handleAt(p: ToolPointer, host: ToolHost): { id: string; handle: HandleId } | null {
    const t = host.handleTarget();
    if (t?.kind !== 'element') return null;
    const handle = hitHandle(host.toScreenRect(t.bounds), p.screen, false, t.only);
    return handle && { id: t.id, handle };
  }

  private beginDrag(s: Extract<State, { kind: 'press' | 'blank' }>, f: LevelFrame, host: ToolHost): State {
    const { editor } = host;
    if (s.kind === 'blank') {
      const base = s.shift ? editor.elementSelection : new Set<string>();
      return { kind: 'marquee', from: s.world, base };
    }
    const ids = editor.elementSelection;
    // A figure stands on its feet, in the middle of a tile, and triggers on the bottom of their box.
    const grabbed = editor.levelIndex.element(s.id)!;
    const b = isFigure(grabbed) ? { x: grabbed.x - f.tile / 2, y: grabbed.y } : isTrigger(grabbed) ? { x: grabbed.x, y: grabbed.y + grabbed.height } : grabbed.type === 'launchPad' ? { ...(grabbed as LevelElement & Vec) } : isMoving(grabbed) ? bodyBox(grabbed) : isMarkup(grabbed) ? markupStart(grabbed) : editor.levelIndex.boundsOf(s.id)!;
    const copies = s.alt ? copyElements(withTheirWires(editor.levelContents, ids)) : null;
    return { kind: 'move', from: s.world, anchor: { x: b.x, y: b.y }, ids, copies, loose: isLoose(grabbed) || isTrace(grabbed) };
  }
}

/** Where a dragged point lands. Routes, callouts and jumps may leave the room. Stops and arrows keep to the tiles by the thing they belong to; an arrow may leave the room. */
function placeFor(e: PointedElement, f: LevelFrame, world: Vec, free: boolean, index = 0): Vec {
  if (isLoose(e)) return toLocal(f, world);
  if (e.type === 'arc') {
    const at = placeBy(f, world, { x: 0, y: 0 }, free, false);
    // The top of a jump may be over the middle of a tile.
    return free || index !== 1 ? at : { ...at, x: (Math.round((toLocal(f, world).x * 2) / f.tile) * f.tile) / 2 };
  }
  return e.type === 'shape' ? placePoint(f, world, free) : placeBy(f, world, pointOffset(e), free, e.type !== 'launchPad');
}

/** What to measure while a point is dragged: the whole shape, the leg up to a stop, or how far an arrow throws. */
function spanOf(e: PointedElement, index: number): Rect {
  if (e.type === 'shape' || e.type === 'arc') return elementBounds(e)!;
  const points = pointsOf(e);
  const at = points[index]!;
  return boxBetween(at, e.type === 'launchPad' ? { x: e.x + e.width / 2, y: e.y } : (points[index - 1] ?? points[index + 1] ?? at));
}

/** The point or dot of the selected shape, path or arrow under the pointer. */
function pointAt(p: ToolPointer, f: LevelFrame, host: ToolHost) {
  const shape = host.editor.selectedPointed;
  return shape && hitPoint(shape, toLocal(f, p.world), 1 / host.worldPerPixel());
}

function elementUnder(p: ToolPointer, f: LevelFrame, host: ToolHost): LevelElement | null {
  const { editor } = host;
  const at = toLocal(f, p.world);
  // A photo being lined up is on top of everything, until it is done.
  const [id] = editor.elementSelection;
  const photo = editor.elementSelection.size === 1 && id !== undefined ? editor.levelIndex.element(id) : undefined;
  if (photo && isTrace(photo) && !p.shift && rectContains(photo, at)) return photo;
  const hit = editor.levelIndex.elementAt(at, PLATFORM_REACH_PX * host.worldPerPixel(), host.worldPerPixel());
  if (hit) return hit;
  // An area that is already selected can be dragged by its inside.
  const area = editor.levelIndex.areaAt(at);
  return area && editor.elementSelection.has(area.id) ? area : null;
}
