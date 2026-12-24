import { shareArea } from '../geometry/rectRegion';
import { sharedArea } from '../geometry/levelTerrain';
import { SpatialIndex } from '../geometry/spatialIndex';
import { rectContains } from '../geometry/rect';
import { elementBounds, isBlock, isPlatform, isSlope, slopePoints } from '../model/terrain';
import type { Level, LevelElement, Rect, Vec } from '../model/types';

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

  sync(level: Level | null): this {
    const elements = level?.elements ?? NOTHING;
    if (elements === this.synced) return this;
    this.synced = elements;
    this.order.clear();
    elements.forEach((e, i) => {
      this.order.set(e.id, i);
      if (this.byId.get(e.id) === e) return;
      this.byId.set(e.id, e);
      const b = elementBounds(e);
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
    return (this.synced ?? []).filter((e) => this.index.has(e.id)).map((e) => e.id);
  }

  /** Elements whose box is in an area, in drawing order. */
  elementsIn(area: Rect): LevelElement[] {
    return this.index
      .query(area)
      .sort((a, b) => this.order.get(a)! - this.order.get(b)!)
      .map((id) => this.byId.get(id)!);
  }

  /** The topmost element under a point. Platforms are thin, so they can be picked from `reach` away. */
  elementAt(p: Vec, reach: number): LevelElement | null {
    const near = this.elementsIn({ x: p.x - reach, y: p.y - reach, width: reach * 2, height: reach * 2 }).reverse();
    return near.find(isPlatform) ?? near.find((e) => (isBlock(e) ? e.rects.some((r) => rectContains(r, p)) : isSlope(e) && inSlope(slopePoints(e), p))) ?? null;
  }

  /** Elements a selection box touches. */
  elementsTouching(area: Rect): LevelElement[] {
    return this.elementsIn(area).filter((e) => (isBlock(e) ? e.rects.some((r) => shareArea(r, area)) : isSlope(e) ? sharedArea(slopePoints(e), area) > 0 : true));
  }
}

const NOTHING: readonly LevelElement[] = [];

/** Whether a point is inside a triangle whose corners run clockwise. */
function inSlope(points: readonly Vec[], p: Vec): boolean {
  return points.every((a, i) => {
    const b = points[(i + 1) % points.length]!;
    return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0;
  });
}
