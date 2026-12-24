import { addElements, updateMarkup } from '../../commands/levels';
import { lineFromStroke, nearestAlong } from '../../geometry/lines';
import { newId } from '../../model/ids';
import { arcBetween, arcText, isArc, isCallout } from '../../model/markup';
import type { CalloutElement, LevelElement, RouteElement, Vec } from '../../model/types';
import type { LevelFrame, Tool, ToolHost, ToolPointer } from '../tool';
import { BeatDrag, beatUnder } from './beatDrag';
import { DrawTool } from './drawTool';
import { drawsFree, placeBy, toLocal } from './tiles';

/** How close (screen px) a click must be to a route to add a beat to it. */
const ROUTE_REACH_PX = 8;
/** Travel (screen px) between the points kept of a stroke, and before a press becomes one. */
const STEP_PX = 1.5;
const DRAG_THRESHOLD = 5;
const ANYWHERE = { x: 0, y: 0 };

/** Jump arc tool: drag from take-off to landing. On tiles, both ends keep to the tile lines. Either may be outside the room. */
export class ArcTool extends DrawTool<{ id: string; world: Vec }> {
  readonly id = 'arc' as const;
  protected readonly label = 'Add jump arc';

  protected begin(p: ToolPointer): { id: string; world: Vec } {
    return { id: newId(), world: p.world };
  }

  protected shape(g: { id: string; world: Vec }, p: ToolPointer, f: LevelFrame, host: ToolHost): LevelElement | null {
    const free = drawsFree(host, p.mod);
    const [from, to] = [placeBy(f, g.world, ANYWHERE, free, false), placeBy(f, p.world, ANYWHERE, free, false)];
    if (Math.hypot(to.x - from.x, to.y - from.y) < f.tile / 4) return null;
    return { id: g.id, type: 'arc', ...arcBetween(from, to, f.tile) } as LevelElement;
  }

  protected override sizeText(e: LevelElement, f: LevelFrame): string | null {
    return isArc(e) ? arcText(e, f.tile) : null;
  }
}

type RouteGesture = { kind: 'stroke'; f: LevelFrame; world: Vec[]; screen: Vec; on: RouteElement | null; moved: boolean } | { kind: 'beat'; drag: BeatDrag };

/**
 * Route tool: drag along the way the player goes, and letting go tidies the
 * line. A click on a route adds a beat there, and a beat can be dragged
 * along its route.
 */
export class RouteTool implements Tool {
  readonly id = 'route' as const;
  private gesture: RouteGesture | null = null;

  get active(): boolean {
    return this.gesture !== null;
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const f = host.levelFrame();
    if (!f) return false;
    const hit = beatUnder(p, f, host);
    this.gesture = hit
      ? { kind: 'beat', drag: new BeatDrag(f, hit.route, hit.beat, p.screen, host) }
      : { kind: 'stroke', f, world: [p.world], screen: p.screen, on: this.routeUnder(p, f, host), moved: false };
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    const g = this.gesture;
    if (!g) return;
    if (g.kind === 'beat') return g.drag.move(p, host);
    const step = STEP_PX * host.worldPerPixel();
    for (const q of p.trail ?? [p.world]) {
      const last = g.world.at(-1)!;
      if (Math.hypot(q.x - last.x, q.y - last.y) >= step) g.world.push(q);
    }
    g.moved ||= Math.hypot(p.screen.x - g.screen.x, p.screen.y - g.screen.y) >= DRAG_THRESHOLD;
    if (g.moved) host.setInk(g.world, true);
  }

  up(_p: ToolPointer, host: ToolHost): void {
    const g = this.gesture;
    this.gesture = null;
    if (!g) return;
    if (g.kind === 'beat') return g.drag.up(host);
    host.setInk(null);
    const { editor } = host;
    const { f } = g;
    const local = g.world.map((q) => toLocal(f, q));
    if (!g.moved) {
      if (g.on) return addBeat(host, f, g.on, local[0]!);
      editor.say('Drag along the way the player goes, or click a route to add a beat');
      editor.dispatch(null);
      return;
    }
    const route: RouteElement = { id: newId(), type: 'route', kind: editor.routeKind, name: '', points: lineFromStroke(local, host.worldPerPixel()), beats: [] };
    if (editor.dispatch(addElements(editor.doc, editor.activeSheetId, f.room.id, [route], 'Draw route'))) editor.setElementSelection([route.id]);
  }

  cancel(host: ToolHost): void {
    this.gesture = null;
    host.setInk(null);
    host.editor.cancelPreview();
  }

  hoverCursor(p: ToolPointer, host: ToolHost): string {
    const f = host.levelFrame();
    if (!f) return 'default';
    return beatUnder(p, f, host) ? 'move' : this.routeUnder(p, f, host) ? 'copy' : 'crosshair';
  }

  private routeUnder(p: ToolPointer, f: LevelFrame, host: ToolHost): RouteElement | null {
    return host.editor.levelIndex.routeAt(toLocal(f, p.world), ROUTE_REACH_PX * host.worldPerPixel());
  }
}

/** Adds a beat to a route where it was clicked, and selects it. */
function addBeat(host: ToolHost, f: LevelFrame, route: RouteElement, p: Vec): void {
  const { editor } = host;
  const beat = { id: newId(), at: nearestAlong(route.points, p).at, text: '' };
  const add = updateMarkup(editor.doc, editor.activeSheetId, f.room.id, new Set([route.id]), (e) => (e.type === 'route' ? { ...e, beats: [...e.beats, beat] } : e), 'Add beat');
  if (!editor.dispatch(add)) return;
  editor.setElementSelection([route.id]);
  editor.selectBeat(beat.id);
}

/** Size of a new callout's text, and where it goes when the spot is only clicked, in tiles. */
const TEXT = 0.6;
const ASIDE = { x: 3, y: -2 };

/**
 * Callout tool: press on the spot you mean, drag to where the text goes, and
 * type. A click puts the text beside the spot; a click on a callout edits
 * its text. Nothing is added until there is text.
 */
export class CalloutTool implements Tool {
  readonly id = 'callout' as const;
  private gesture: { f: LevelFrame; screen: Vec; made: CalloutElement } | null = null;

  get active(): boolean {
    return this.gesture !== null;
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const f = host.levelFrame();
    if (!f) return false;
    const hit = this.calloutUnder(p, f, host);
    if (hit) {
      host.editor.setElementSelection([hit.id]);
      host.editCallout(hit, false);
      return false;
    }
    const spot = toLocal(f, p.world);
    const to = { x: spot.x + ASIDE.x * f.tile, y: spot.y + ASIDE.y * f.tile };
    this.gesture = { f, screen: p.screen, made: { id: newId(), type: 'callout', ...spot, to, text: '', size: TEXT * f.tile } };
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    const g = this.gesture;
    if (!g || Math.hypot(p.screen.x - g.screen.x, p.screen.y - g.screen.y) < DRAG_THRESHOLD) return;
    const { editor } = host;
    g.made = { ...g.made, to: toLocal(g.f, p.world) };
    editor.setPreview(addElements(editor.doc, editor.activeSheetId, g.f.room.id, [g.made], 'Add callout'));
  }

  up(_p: ToolPointer, host: ToolHost): void {
    const g = this.gesture;
    this.gesture = null;
    if (!g) return;
    host.editor.cancelPreview();
    host.editCallout(g.made, true);
  }

  cancel(host: ToolHost): void {
    this.gesture = null;
    host.editor.cancelPreview();
  }

  hoverCursor(p: ToolPointer, host: ToolHost): string {
    const f = host.levelFrame();
    return f && this.calloutUnder(p, f, host) ? 'text' : 'crosshair';
  }

  private calloutUnder(p: ToolPointer, f: LevelFrame, host: ToolHost): CalloutElement | null {
    const e = host.editor.levelIndex.elementAt(toLocal(f, p.world), 0);
    return e && isCallout(e) ? e : null;
  }
}
