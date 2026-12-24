import { addElements } from '../../commands/levels';
import { newId } from '../../model/ids';
import { isArea, triggerSize } from '../../model/logic';
import type { LevelElement, Rect, TriggerElement, Vec, WireElement } from '../../model/types';
import type { LevelFrame, Tool, ToolHost, ToolPointer } from '../tool';
import { boxBetween, boxOf, drawsFree, localBounds, placePoint, tileAt, toLocal, toWorldRect } from './tiles';

/** Travel (screen px) before a press becomes a drag. */
const DRAG_THRESHOLD = 4;
/** How close (screen px) the pointer must be to a thin thing. */
const REACH_PX = 6;

type State =
  | { kind: 'idle' }
  /** Pressed on something a wire can start from. */
  | { kind: 'wire'; f: LevelFrame; from: LevelElement; screen: Vec; dragged: boolean; world: Vec }
  /** Dragging out an area. */
  | { kind: 'area'; f: LevelFrame; id: string; world: Vec };

/**
 * Logic tool. Dragging from a trigger or an item to something else joins them
 * with a wire. Anywhere else it places a trigger: a click for a lever or a
 * pressure plate, a drag for an area. A click on a trigger or an item selects
 * it, and a lever or plate can still be placed inside an area.
 */
export class LogicTool implements Tool {
  readonly id = 'logic' as const;
  private state: State = { kind: 'idle' };

  get active(): boolean {
    return this.state.kind !== 'idle';
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const f = host.levelFrame();
    if (!f) return false;
    host.setTriggerGhost(null);
    const from = startUnder(p, f, host);
    if (from) this.state = { kind: 'wire', f, from, screen: p.screen, dragged: false, world: p.world };
    else if (host.editor.triggerKind === 'area') this.state = { kind: 'area', f, id: newId(), world: p.world };
    else {
      place(p, f, host);
      return false;
    }
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    const s = this.state;
    const { editor } = host;
    if (s.kind === 'wire') {
      s.dragged ||= Math.hypot(p.screen.x - s.screen.x, p.screen.y - s.screen.y) >= DRAG_THRESHOLD;
      if (!s.dragged) return;
      const to = toLocal(s.f, p.world);
      host.setWireDraft({ from: s.from.id, to, target: editor.levelIndex.wireTargetAt(to, REACH_PX * host.worldPerPixel(), s.from.id) });
    } else if (s.kind === 'area') {
      const r = areaFrom(s.f, s.world, p.world, drawsFree(host, p.mod));
      if (r.width < s.f.tile / 4 || r.height < s.f.tile / 4) {
        editor.cancelPreview();
        host.setMeasure(null);
        return;
      }
      const area: TriggerElement = { id: s.id, type: 'trigger', kind: 'area', ...r };
      editor.setPreview(addElements(editor.doc, editor.activeSheetId, s.f.room.id, [area], 'Add trigger area'));
      const rect = toWorldRect(s.f, r);
      host.setMeasure({ rect, text: host.sizeLabel(rect) });
    }
  }

  up(p: ToolPointer, host: ToolHost): void {
    const s = this.state;
    const { editor } = host;
    this.clear(host);
    if (s.kind === 'area') {
      if (editor.hasPreview && editor.commitPreview()) editor.setElementSelection([s.id]);
    } else if (s.kind === 'wire') {
      if (s.dragged) join(s.from, toLocal(s.f, p.world), s.f, host);
      else if (isArea(s.from) && editor.triggerKind !== 'area') place(p, s.f, host);
      else editor.setElementSelection([s.from.id]);
    }
  }

  cancel(host: ToolHost): void {
    this.clear(host);
    host.setTriggerGhost(null);
    host.editor.cancelPreview();
  }

  leave(host: ToolHost): void {
    host.setTriggerGhost(null);
  }

  hoverCursor(p: ToolPointer, host: ToolHost): string {
    const f = host.levelFrame();
    const { triggerKind } = host.editor;
    const from = f && startUnder(p, f, host);
    const places = f && triggerKind !== 'area' && (!from || isArea(from));
    host.setTriggerGhost(places ? { kind: triggerKind, box: boxAt(p, f, host) } : null);
    return !f ? 'default' : from && !places ? 'pointer' : places ? 'copy' : 'crosshair';
  }

  private clear(host: ToolHost): void {
    this.state = { kind: 'idle' };
    host.setWireDraft(null);
    host.setMeasure(null);
  }
}

function startUnder(p: ToolPointer, f: LevelFrame, host: ToolHost): LevelElement | null {
  return host.editor.levelIndex.wireStartAt(toLocal(f, p.world), REACH_PX * host.worldPerPixel());
}

/** Where a click puts a lever or plate: standing on the bottom of the tile under the pointer, or under the pointer itself with Freehand on. Kept inside the room. */
function boxAt(p: ToolPointer, f: LevelFrame, host: ToolHost): Rect {
  const size = triggerSize(host.editor.triggerKind, f.tile);
  const b = localBounds(f);
  let [x, y] = [0, 0];
  if (drawsFree(host, p.mod)) {
    const at = placePoint(f, p.world, true);
    [x, y] = [at.x - size.width / 2, at.y - size.height];
  } else {
    const t = tileAt(f, p.world);
    [x, y] = [t.col * f.tile, (t.row + 1) * f.tile - size.height];
  }
  return { x: Math.max(b.x, Math.min(b.x + b.width - size.width, x)), y: Math.max(b.y, y), ...size };
}

function place(p: ToolPointer, f: LevelFrame, host: ToolHost): void {
  const { editor } = host;
  const made: TriggerElement = { id: newId(), type: 'trigger', kind: editor.triggerKind, ...boxAt(p, f, host) };
  const label = made.kind === 'lever' ? 'Add lever' : 'Add pressure plate';
  if (editor.dispatch(addElements(editor.doc, editor.activeSheetId, f.room.id, [made], label))) editor.setElementSelection([made.id]);
}

/** The box dragged out for an area: whole tiles, or from point to point with Freehand on. */
function areaFrom(f: LevelFrame, from: Vec, to: Vec, free: boolean): Rect {
  return free ? boxBetween(placePoint(f, from, true), placePoint(f, to, true)) : boxOf(f, tileAt(f, from), tileAt(f, to));
}

/** Adds a wire to whatever is at the point it was let go, or says why not. */
function join(from: LevelElement, at: Vec, f: LevelFrame, host: ToolHost): void {
  const { editor } = host;
  const index = editor.levelIndex;
  const reach = REACH_PX * host.worldPerPixel();
  const to = index.wireTargetAt(at, reach, from.id);
  if (to === null) {
    const under = index.elementAt(at, reach);
    editor.say(
      under && (under.type === 'block' || under.type === 'shape' || under.type === 'platform')
        ? 'Ground can’t be wired: use a trap door or a mover there instead'
        : 'Let go on something that moves, an item, or a door in the wall',
    );
    editor.dispatch(null);
    return;
  }
  const same = index.allWires.find((w) => w.from === from.id && w.to === to);
  if (same) {
    editor.say('Those two are already joined');
    editor.setElementSelection([same.id]);
    editor.dispatch(null);
    return;
  }
  const wire: WireElement = { id: newId(), type: 'wire', from: from.id, to, text: '' };
  if (editor.dispatch(addElements(editor.doc, editor.activeSheetId, f.room.id, [wire], 'Add wire'))) editor.setElementSelection([wire.id]);
}
