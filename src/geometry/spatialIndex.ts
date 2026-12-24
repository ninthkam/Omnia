import type { Rect } from '../model/types';

/**
 * A uniform-grid spatial index: the map is cut into square buckets and each
 * item is listed in every bucket its bounds touch. Simple, fast to update one
 * item at a time, and good for rooms, which are of similar sizes.
 */
export class SpatialIndex {
  private buckets = new Map<number, Set<string>>();
  private bounds = new Map<string, Rect>();

  constructor(readonly bucketSize = 512) {}

  get size(): number {
    return this.bounds.size;
  }

  has(id: string): boolean {
    return this.bounds.has(id);
  }

  boundsOf(id: string): Rect | undefined {
    return this.bounds.get(id);
  }

  set(id: string, rect: Rect): void {
    const was = this.bounds.get(id);
    // Something nudged is mostly in the same buckets still.
    if (was && this.sameBuckets(was, rect)) {
      this.bounds.set(id, rect);
      return;
    }
    this.delete(id);
    this.bounds.set(id, rect);
    this.forBuckets(rect, (key) => {
      let b = this.buckets.get(key);
      if (!b) this.buckets.set(key, (b = new Set()));
      b.add(id);
    });
  }

  delete(id: string): void {
    const rect = this.bounds.get(id);
    if (!rect) return;
    this.bounds.delete(id);
    this.forBuckets(rect, (key) => {
      const b = this.buckets.get(key);
      if (!b) return;
      b.delete(id);
      if (b.size === 0) this.buckets.delete(key);
    });
  }

  clear(): void {
    this.buckets.clear();
    this.bounds.clear();
  }

  /** Ids whose bounds intersect `rect` (edges touching count). */
  query(rect: Rect): string[] {
    const out: string[] = [];
    const x1 = rect.x + rect.width;
    const y1 = rect.y + rect.height;
    const test = (id: string) => {
      const b = this.bounds.get(id)!;
      return b.x <= x1 && rect.x <= b.x + b.width && b.y <= y1 && rect.y <= b.y + b.height;
    };
    const s = this.bucketSize;
    const cols = Math.floor(x1 / s) - Math.floor(rect.x / s) + 1;
    const rows = Math.floor(y1 / s) - Math.floor(rect.y / s) + 1;
    // A huge query (zoomed far out) is cheaper as one pass over every item.
    if (cols * rows > this.bounds.size) {
      for (const id of this.bounds.keys()) if (test(id)) out.push(id);
      return out;
    }
    const seen = new Set<string>();
    this.forBuckets(rect, (key) => {
      const b = this.buckets.get(key);
      if (!b) return;
      for (const id of b) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (test(id)) out.push(id);
      }
    });
    return out;
  }

  private sameBuckets(a: Rect, b: Rect): boolean {
    const s = this.bucketSize;
    return (
      Math.floor(a.x / s) === Math.floor(b.x / s) &&
      Math.floor(a.y / s) === Math.floor(b.y / s) &&
      Math.floor((a.x + a.width) / s) === Math.floor((b.x + b.width) / s) &&
      Math.floor((a.y + a.height) / s) === Math.floor((b.y + b.height) / s)
    );
  }

  private forBuckets(rect: Rect, fn: (key: number) => void): void {
    const s = this.bucketSize;
    const ix0 = Math.floor(rect.x / s);
    const iy0 = Math.floor(rect.y / s);
    const ix1 = Math.floor((rect.x + rect.width) / s);
    const iy1 = Math.floor((rect.y + rect.height) / s);
    for (let ix = ix0; ix <= ix1; ix++) for (let iy = iy0; iy <= iy1; iy++) fn(bucketKey(ix, iy));
  }
}

/** Packs two bucket coordinates (each within ±2^25) into one number. */
function bucketKey(ix: number, iy: number): number {
  return (ix + 0x2000000) * 0x4000000 + (iy + 0x2000000);
}
