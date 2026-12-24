import { shapeRings } from '../geometry/curves';
import { areaContains } from '../geometry/polygon';
import { shareArea } from '../geometry/rectRegion';
import { sharedArea } from '../geometry/levelTerrain';
import { SpatialIndex } from '../geometry/spatialIndex';
import { inflateRect, rectContains } from '../geometry/rect';
import { isLocked } from '../model/levelContents';
import { bodyBox, distanceToPath, isMoving } from '../model/moving';
import { groundKind, SURFACE_ORDER } from '../model/surfaces';
import { elementBounds, isBlock, isFigure, isItem, isPlatform, isShape } from '../model/terrain';
import type { LevelElement, Rect, Vec } from '../model/types';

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

  /** `player` is the figure's height in map units. */
  sync(elements: readonly LevelElement[] = NOTHING, player = 0): this {
    if (elements === this.synced && player === this.player) return this;
    const resized = player !== this.player;
    this.player = player;
    this.synced = elements;
    this.order.clear();
    elements.forEach((e, i) => {
      this.order.set(e.id, i);
      if (this.byId.get(e.id) === e && !(resized && isFigure(e))) return;
      this.byId.set(e.id, e);
      const b = elementBounds(e, player);
      if (b) this.index.set(e.id, b);
      else this.index.delete(e.id);
    });
    for (const id of this.byId.keys()) {
      if (this.order.has(id)) continue;
      this.byId.delete(id);
      this.index.delete(id);
    }
    return this;
  }

  element(id: string): LevelElement | undefined {
    return this.byId.get(id);
  }

  boundsOf(id: string): Rect | undefined {
    return this.index.boundsOf(id);
  }

  /** Everything this build can draw and pick, in drawing order. */
  get pickable(): string[] {
    return (this.synced ?? []).filter((e) => this.index.has(e.id) && !isLocked(e)).map((e) => e.id);
  }

  /** Elements whose box is in an area, in drawing order. */
  elementsIn(area: Rect): LevelElement[] {
    return this.index
      .query(area)
      .sort((a, b) => this.order.get(a)! - this.order.get(b)!)
      .map((id) => this.byId.get(id)!);
  }

  /** The topmost element under a point: items and figures, moving things, platforms, paths, then ground. Thin things can be picked from `reach` away. */
  elementAt(p: Vec, reach: number): LevelElement | null {
    const near = this.elementsIn({ x: p.x - reach, y: p.y - reach, width: reach * 2, height: reach * 2 })
      .filter((e) => !isLocked(e))
      .reverse();
    const item = near.find((e) => (isItem(e) || isFigure(e)) && rectContains(this.boundsOf(e.id)!, p));
    if (item) return item;
    const moving = near.filter(isMoving);
    const body = moving.find((e) => rectContains(inflateRect(bodyBox(e), e.type === 'roller' ? 0 : reach), p));
    if (body) return body;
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
    return this.elementsIn(area).filter((e) => !isLocked(e) && (isBlock(e) ? e.rects.some((r) => shareArea(r, area)) : isShape(e) ? sharedArea(shapeRings(e), area) > 0 : isMoving(e) ? touches(bodyBox(e), area) : true));
  }
}

const NOTHING: readonly LevelElement[] = [];

/** Whether two boxes meet; one may be a line. */
function touches(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}
