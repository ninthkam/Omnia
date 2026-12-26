import { shapeRings } from '../geometry/curves';
import { areaContains } from '../geometry/polygon';
import { shareArea } from '../geometry/rectRegion';
import { sharedArea } from '../geometry/levelTerrain';
import { SpatialIndex } from '../geometry/spatialIndex';
import { inflateRect, rectContains, rectsIntersect } from '../geometry/rect';
import { isLocked } from '../model/levelContents';
import { isArea, isOverlay, isTrigger, isWire, triggerKind, wireBounds, wireLine, wireTo } from '../model/logic';
import { isTrace } from '../model/photos';
import { isZone, zoneTag } from '../model/zones';
import { estimateText, type MeasureText } from '../model/items';
import { beatPlace, beatsOf, calloutBox, distanceToLine, distanceToMarkup, lineTouches, isCallout, isMarkup, isRoute, markupBounds, markupTouches, type CalloutBox } from '../model/markup';
import { bodyBox, distanceToPath, isMoving } from '../model/moving';
import { isMine, isSeer, isStillObstacle, isWind } from '../model/obstacles';
import { groundKind, SURFACE_ORDER } from '../model/surfaces';
import { elementBounds, isBlock, isFigure, isItem, isPlatform, isShape } from '../model/terrain';
import type { Beat, CalloutElement, Id, LevelElement, Rect, RouteElement, TriggerElement, Vec, WireElement, ZoneElement } from '../model/types';

/** What a wire can lead to that is not among the level's contents. Positions are measured from the level's origin. */
export interface WireEnds {
  /** The doors in the room's walls, each the gap from `a` to `b`. */
  doors: readonly { id: Id; a: Vec; b: Vec }[];
  /** Icons in the room on hidden layers. Wires to and from them are not shown. */
  hidden: readonly Id[];
}

export const NO_ENDS: WireEnds = { doors: [], hidden: [] };

/** A wire as it is drawn. A loose one leads to something in another room. */
export interface WirePath {
  wire: WireElement;
  line: readonly Vec[];
  loose: boolean;
}

/** How far a loose wire sticks out, as a share of the player's height. */
const LOOSE = 1.4;

/**
 * Spatial index of the open level, for drawing only what is in view and for
 * picking. It updates by comparing elements, so only what changed is indexed
 * again. Positions are measured from the level's origin.
 */
export class LevelIndex {
  private index = new SpatialIndex(64);
  private byId = new Map<string, LevelElement>();
  private order = new Map<string, number>();
  private synced: readonly LevelElement[] | null = null;
  private player = 0;
  private measure: MeasureText = estimateText;
  private ends: WireEnds = NO_ENDS;
  /** Kept out of `index`: a wire can cross a whole level, and so hundreds of its buckets, while there are few enough to look through. */
  private wires = new Map<Id, WirePath & { ends: readonly unknown[]; box: Rect }>();
  private wireIds = new Set<Id>();
  private setOff: ReadonlySet<Id> = new Set();
  /** Off while markup is hidden: it is then neither drawn nor picked, and nor are wires, trigger areas and camera zones. */
  markup = true;

  /** `player` is the figure's height in map units, `measure` how wide the text of callouts is, and `ends` what else wires can lead to. */
  sync(elements: readonly LevelElement[] = NOTHING, player = 0, measure = estimateText, ends = NO_ENDS): this {
    if (elements === this.synced && player === this.player && measure === this.measure && ends === this.ends) return this;
    this.ends = ends;
    const resized = player !== this.player;
    const reset = measure !== this.measure;
    this.measure = measure;
    this.player = player;
    this.synced = elements;
    elements.forEach((e, i) => {
      if (this.order.get(e.id) !== i) this.order.set(e.id, i);
      if (this.byId.get(e.id) === e && !(resized && isFigure(e)) && !(reset && isCallout(e))) return;
      this.byId.set(e.id, e);
      if (isWire(e)) {
        this.wireIds.add(e.id);
        this.index.delete(e.id);
        return;
      }
      if (this.wireIds.delete(e.id)) this.wires.delete(e.id);
      const b = isCallout(e) ? markupBounds(e, measure) : elementBounds(e, player);
      if (b) this.index.set(e.id, b);
      else this.index.delete(e.id);
    });
    // Anything over is gone from the level.
    if (this.order.size > elements.length) {
      const left = new Set(elements.map((e) => e.id));
      for (const id of [...this.order.keys()].filter((id) => !left.has(id))) {
        this.order.delete(id);
        this.byId.delete(id);
        this.index.delete(id);
        this.wireIds.delete(id);
        this.wires.delete(id);
      }
    }
    for (const w of this.allWires) this.layWire(w);
    if (this.wireIds.size > 0 || this.setOff.size > 0) this.setOff = new Set(this.allWires.map((w) => w.to));
    return this;
  }

  /** Works out where a wire runs, unless its ends are as they were. */
  private layWire(wire: WireElement): void {
    const ends = [wire, this.end(wire.from), this.end(wire.to), this.player, this.ends.hidden] as const;
    const was = this.wires.get(wire.id);
    if (was && ends.every((v, i) => v === was.ends[i])) return;
    const [from, to] = [this.boxOfEnd(wire.from), this.boxOfEnd(wire.to)];
    if (!from || (!to && this.ends.hidden.includes(wire.to))) {
      this.wires.delete(wire.id);
      return;
    }
    const out = this.player * LOOSE;
    const end = to ?? { x: from.x + from.width + out, y: from.y - out / 2 };
    // Most wires are not on screen, so a line is only worked out when it is asked for.
    let line: readonly Vec[] | null = null;
    this.wires.set(wire.id, {
      wire,
      loose: !to,
      ends,
      box: wireBounds(from, end),
      get line() {
        return (line ??= 'width' in end ? wireLine(from, end) : wireTo(from, end));
      },
    });
  }

  private end(id: Id): unknown {
    return this.byId.get(id) ?? this.ends.doors.find((d) => d.id === id);
  }

  /** The box of what a wire can join: a door's gap, a thing where it starts, or an item or trigger. Null if it is not in this level. */
  boxOfEnd(id: Id): Rect | null {
    const e = this.byId.get(id);
    if (e) return isMoving(e) ? bodyBox(e) : isItem(e) || isTrigger(e) || isStillObstacle(e) ? elementBounds(e) : null;
    const door = this.ends.doors.find((d) => d.id === id);
    return door ? { x: Math.min(door.a.x, door.b.x), y: Math.min(door.a.y, door.b.y), width: Math.abs(door.a.x - door.b.x), height: Math.abs(door.a.y - door.b.y) } : null;
  }

  /** Where a wire runs, or null if an end of it is hidden. */
  wirePath(id: Id): WirePath | null {
    return this.wires.get(id) ?? null;
  }

  /** Every wire, whether or not it can be drawn. */
  get allWires(): WireElement[] {
    return [...this.wireIds].map((id) => this.byId.get(id) as WireElement);
  }

  /** Whether a wire leads to something. */
  isSetOff(id: Id): boolean {
    return this.setOff.has(id);
  }

  /** Doors a wire can lead to. */
  get doors(): WireEnds['doors'] {
    return this.ends.doors;
  }

  /** Whether a wire can start at something: a trigger, or an item that is not locked. */
  startsWires(e: LevelElement): boolean {
    return (isTrigger(e) || isItem(e)) && this.open(e);
  }

  /** What a wire could start from at a point: a lever, plate or item, else the smallest area. */
  wireStartAt(p: Vec, reach: number): LevelElement | null {
    const near = this.elementsIn({ x: p.x - reach, y: p.y - reach, width: reach * 2, height: reach * 2 }).filter((e) => this.startsWires(e));
    return near.findLast((e) => !isArea(e) && rectContains(inflateRect(elementBounds(e)!, isTrigger(e) ? reach : 0), p)) ?? this.areaAt(p);
  }

  /** The smallest trigger area round a point. */
  areaAt(p: Vec): TriggerElement | null {
    if (!this.markup) return null;
    const round = this.elementsIn({ ...p, width: 0, height: 0 }).filter(isArea);
    return round.reduce<TriggerElement | null>((best, e) => (best && best.width * best.height < e.width * e.height ? best : e), null);
  }

  /** A zone's tag, where one screen pixel is `px` large. */
  zoneTag(e: ZoneElement, px: number) {
    return zoneTag(e, px, this.measure);
  }

  /** The topmost camera zone whose edge or tag is under a point. */
  zoneAt(p: Vec, reach: number, px: number): ZoneElement | null {
    if (!this.markup) return null;
    const near = this.elementsIn({ x: p.x - reach, y: p.y - reach, width: reach * 2, height: reach * 2 }).filter(isZone);
    return near.findLast((e) => this.onTag(e, p, px)) ?? near.findLast((e) => onEdge(e, p, reach)) ?? null;
  }

  private onTag(e: ZoneElement, p: Vec, px: number): boolean {
    const tag = px > 0 ? this.zoneTag(e, px) : null;
    return !!tag && rectContains(tag.box, p);
  }

  /** Whether a wire can lead to something in the level. */
  endsWires(e: LevelElement): boolean {
    return (isMoving(e) || isItem(e) || isStillObstacle(e)) && !isLocked(e);
  }

  /** What a wire could lead to at a point: something that moves, an obstacle, an item or a door, but not what it starts from. What is in wind comes before the wind. */
  wireTargetAt(p: Vec, reach: number, from: Id): Id | null {
    const near = this.elementsIn({ x: p.x - reach, y: p.y - reach, width: reach * 2, height: reach * 2 }).filter((e) => e.id !== from && this.endsWires(e));
    const under = near.filter((e) => rectContains(inflateRect(this.boxOfEnd(e.id)!, reach), p));
    const hit = under.findLast((e) => !isWind(e));
    if (hit) return hit.id;
    let best: Id | null = null;
    let least = reach * 2;
    for (const d of this.ends.doors) {
      const away = distanceToLine([d.a, d.b], p);
      if (away <= least) [best, least] = [d.id, away];
    }
    return best ?? under.at(-1)?.id ?? null;
  }

  element(id: string): LevelElement | undefined {
    return this.byId.get(id);
  }

  boundsOf(id: string): Rect | undefined {
    return this.wires.get(id)?.box ?? this.index.boundsOf(id);
  }

  /** Whether something can be picked now. Photos never are, so they do not get in the way: the inspector selects them. */
  private open(e: LevelElement): boolean {
    return !isLocked(e) && !isTrace(e) && (this.markup || !isOverlay(e));
  }

  /** The box of a callout's text. */
  calloutBox(e: CalloutElement): CalloutBox {
    return calloutBox(e, this.measure);
  }

  /** The beat whose badge, `radius` large, is under a point. Later ones are on top. */
  beatAt(p: Vec, radius: number): { route: RouteElement; beat: Beat } | null {
    if (!this.markup) return null;
    for (const route of this.elementsIn({ x: p.x - radius, y: p.y - radius, width: radius * 2, height: radius * 2 }).filter(isRoute).reverse()) {
      const beat = beatsOf(route).findLast((b) => {
        const at = beatPlace(route, b);
        return Math.hypot(at.x - p.x, at.y - p.y) <= radius;
      });
      if (beat) return { route, beat };
    }
    return null;
  }

  /** The route nearest to a point, within `reach`. */
  routeAt(p: Vec, reach: number): RouteElement | null {
    if (!this.markup) return null;
    const near = this.elementsIn({ x: p.x - reach, y: p.y - reach, width: reach * 2, height: reach * 2 }).filter(isRoute);
    let best: RouteElement | null = null;
    for (const e of near) {
      const d = distanceToMarkup(e, p);
      if (d <= reach) [best, reach] = [e, d];
    }
    return best;
  }

  /** Everything this build can draw and pick, in drawing order. */
  get pickable(): string[] {
    return (this.synced ?? []).filter((e) => (this.index.has(e.id) || this.wires.has(e.id)) && this.open(e)).map((e) => e.id);
  }

  /** Elements whose box is in an area, in drawing order. */
  elementsIn(area: Rect): LevelElement[] {
    const wires = [...this.wires.values()].filter((w) => rectsIntersect(w.box, area)).map((w) => w.wire.id);
    return [...this.index.query(area), ...wires]
      .sort((a, b) => this.order.get(a)! - this.order.get(b)!)
      .map((id) => this.byId.get(id)!);
  }

  /** The topmost element under a point: callouts, the tags of camera zones, items, figures, mines, things that see, levers and plates, moving things, jumps, routes and wires, platforms, paths, the edges of areas and zones, ground, then wind. Thin things can be picked from `reach` away. Tags are only found when given `px`, the size of a screen pixel. */
  elementAt(p: Vec, reach: number, px = 0): LevelElement | null {
    const near = this.elementsIn({ x: p.x - reach, y: p.y - reach, width: reach * 2, height: reach * 2 })
      .filter((e) => this.open(e))
      .reverse();
    const callout = near.find((e) => isCallout(e) && (rectContains(this.calloutBox(e), p) || distanceToMarkup(e, p) <= reach));
    if (callout) return callout;
    const tagged = near.find((e) => isZone(e) && this.onTag(e, p, px));
    if (tagged) return tagged;
    const item = near.find((e) => {
      const pad = isTrigger(e) && triggerKind(e) !== 'area' ? reach / 2 : isItem(e) || isFigure(e) || isMine(e) || isSeer(e) ? 0 : null;
      return pad !== null && rectContains(inflateRect(this.boundsOf(e.id)!, pad), p);
    });
    if (item) return item;
    const moving = near.filter(isMoving);
    const body = moving.find((e) => rectContains(inflateRect(bodyBox(e), e.type === 'roller' || e.type === 'drone' ? 0 : reach), p));
    if (body) return body;
    const line = near.find((e) => (isMarkup(e) && distanceToMarkup(e, p) <= reach) || (isWire(e) && distanceToLine(this.wires.get(e.id)!.line, p) <= reach));
    if (line) return line;
    const platform = near.find(isPlatform);
    if (platform) return platform;
    const path = moving.find((e) => distanceToPath(e, p) <= reach);
    if (path) return path;
    const area = near.find((e) => isArea(e) && onEdge(e, p, reach)) ?? near.find((e) => isZone(e) && onEdge(e, p, reach));
    if (area) return area;
    let top: LevelElement | null = null;
    let rank = -1;
    for (const e of near) {
      if (!(isBlock(e) ? e.rects.some((r) => rectContains(r, p)) : isShape(e) && areaContains(shapeRings(e), p))) continue;
      const at = SURFACE_ORDER.indexOf(groundKind(e));
      if (at > rank) [top, rank] = [e, at];
    }
    return top ?? near.find((e) => isWind(e) && rectContains(e, p)) ?? null;
  }

  /** Elements a selection box touches. */
  elementsTouching(area: Rect): LevelElement[] {
    return this.elementsIn(area).filter((e) => this.open(e) && (isBlock(e) ? e.rects.some((r) => shareArea(r, area)) : isShape(e) ? sharedArea(shapeRings(e), area) > 0 : isMoving(e) ? touches(bodyBox(e), area) : isMarkup(e) ? markupTouches(e, area, this.measure) : isWire(e) ? lineTouches(this.wires.get(e.id)!.line, area) : isArea(e) || isZone(e) || isWind(e) ? !holds(e, area) : true));
  }
}

const NOTHING: readonly LevelElement[] = [];

/** Whether a point is on the edge of a box, or within `reach` of it. */
function onEdge(r: Rect, p: Vec, reach: number): boolean {
  return rectContains(inflateRect(r, reach), p) && !(r.width > reach * 2 && r.height > reach * 2 && rectContains(inflateRect(r, -reach), p));
}

/** Whether one box is wholly inside another, so a selection box drawn in an area does not take the area. */
function holds(outer: Rect, r: Rect): boolean {
  return r.x > outer.x && r.y > outer.y && r.x + r.width < outer.x + outer.width && r.y + r.height < outer.y + outer.height;
}

/** Whether two boxes meet; one may be a line. */
function touches(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}
