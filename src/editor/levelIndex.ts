import { shapeRings } from '../geometry/curves';
import { areaContains } from '../geometry/polygon';
import { shareArea } from '../geometry/rectRegion';
import { sharedArea } from '../geometry/levelTerrain';
import { SpatialIndex } from '../geometry/spatialIndex';
import { inflateRect, rectContains } from '../geometry/rect';
import { isLocked } from '../model/levelContents';
import { estimateText, type MeasureText } from '../model/items';
import { beatPlace, beatsOf, calloutBox, distanceToMarkup, isCallout, isMarkup, isRoute, markupBounds, markupTouches, type CalloutBox } from '../model/markup';
import { bodyBox, distanceToPath, isMoving } from '../model/moving';
import { groundKind, SURFACE_ORDER } from '../model/surfaces';
import { elementBounds, isBlock, isFigure, isItem, isPlatform, isShape } from '../model/terrain';
import type { Beat, CalloutElement, LevelElement, Rect, RouteElement, Vec } from '../model/types';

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
  /** Off while markup is hidden: it is then neither drawn nor picked. */
  markup = true;

  /** `player` is the figure's height in map units, and `measure` how wide the text of callouts is. */
  sync(elements: readonly LevelElement[] = NOTHING, player = 0, measure = estimateText): this {
    if (elements === this.synced && player === this.player && measure === this.measure) return this;
    const resized = player !== this.player;
    const reset = measure !== this.measure;
    this.measure = measure;
    this.player = player;
    this.synced = elements;
    elements.forEach((e, i) => {
      if (this.order.get(e.id) !== i) this.order.set(e.id, i);
      if (this.byId.get(e.id) === e && !(resized && isFigure(e)) && !(reset && isCallout(e))) return;
      this.byId.set(e.id, e);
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
      }
    }
    return this;
  }

  element(id: string): LevelElement | undefined {
    return this.byId.get(id);
  }

  boundsOf(id: string): Rect | undefined {
    return this.index.boundsOf(id);
  }

  /** Whether something can be picked now. */
  private open(e: LevelElement): boolean {
    return !isLocked(e) && (this.markup || !isMarkup(e));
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
    return (this.synced ?? []).filter((e) => this.index.has(e.id) && this.open(e)).map((e) => e.id);
  }

  /** Elements whose box is in an area, in drawing order. */
  elementsIn(area: Rect): LevelElement[] {
    return this.index
      .query(area)
      .sort((a, b) => this.order.get(a)! - this.order.get(b)!)
      .map((id) => this.byId.get(id)!);
  }

  /** The topmost element under a point: callouts, items and figures, moving things, jumps and routes, platforms, paths, then ground. Thin things can be picked from `reach` away. */
  elementAt(p: Vec, reach: number): LevelElement | null {
    const near = this.elementsIn({ x: p.x - reach, y: p.y - reach, width: reach * 2, height: reach * 2 })
      .filter((e) => this.open(e))
      .reverse();
    const callout = near.find((e) => isCallout(e) && (rectContains(this.calloutBox(e), p) || distanceToMarkup(e, p) <= reach));
    if (callout) return callout;
    const item = near.find((e) => (isItem(e) || isFigure(e)) && rectContains(this.boundsOf(e.id)!, p));
    if (item) return item;
    const moving = near.filter(isMoving);
    const body = moving.find((e) => rectContains(inflateRect(bodyBox(e), e.type === 'roller' ? 0 : reach), p));
    if (body) return body;
    const line = near.find((e) => isMarkup(e) && distanceToMarkup(e, p) <= reach);
    if (line) return line;
    const platform = near.find(isPlatform);
    if (platform) return platform;
    const path = moving.find((e) => distanceToPath(e, p) <= reach);
    if (path) return path;
    let top: LevelElement | null = null;
    let rank = -1;
    for (const e of near) {
      if (!(isBlock(e) ? e.rects.some((r) => rectContains(r, p)) : isShape(e) && areaContains(shapeRings(e), p))) continue;
      const at = SURFACE_ORDER.indexOf(groundKind(e));
      if (at > rank) [top, rank] = [e, at];
    }
    return top;
  }

  /** Elements a selection box touches. */
  elementsTouching(area: Rect): LevelElement[] {
    return this.elementsIn(area).filter((e) => this.open(e) && (isBlock(e) ? e.rects.some((r) => shareArea(r, area)) : isShape(e) ? sharedArea(shapeRings(e), area) > 0 : isMoving(e) ? touches(bodyBox(e), area) : isMarkup(e) ? markupTouches(e, area, this.measure) : true));
  }
}

const NOTHING: readonly LevelElement[] = [];

/** Whether two boxes meet; one may be a line. */
function touches(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}
