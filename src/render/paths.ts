import type { SheetIndex } from '../editor/sheetIndex';

/**
 * The renderer draws to a canvas context. For SVG export it is handed a
 * recording context instead (src/export/svgContext.ts), which builds paths
 * of its own and can name groups. These helpers let the drawing code work
 * with either, so the screen, PNG and SVG are always drawn by the same code.
 */

interface RecordingContext {
  createPath(d?: string): Path2D;
  beginGroup(id: string, label: string): void;
  endGroup(): void;
}

function recorder(ctx: CanvasRenderingContext2D): RecordingContext | null {
  return 'createPath' in ctx ? (ctx as unknown as RecordingContext) : null;
}

/** A new path (optionally from SVG path data) for this context. */
export function newPath(ctx: CanvasRenderingContext2D, d?: string): Path2D {
  const r = recorder(ctx);
  if (r) return r.createPath(d);
  return d === undefined ? new Path2D() : new Path2D(d);
}

/** Whether the context records (SVG export) rather than draws. */
export function isRecording(ctx: CanvasRenderingContext2D): boolean {
  return recorder(ctx) !== null;
}

/** Starts a named group (SVG export only; nothing on a canvas). */
export function beginGroup(ctx: CanvasRenderingContext2D, id: string, label = id): void {
  recorder(ctx)?.beginGroup(id, label);
}

export function endGroup(ctx: CanvasRenderingContext2D): void {
  recorder(ctx)?.endGroup();
}

/**
 * Sub-groups by layer inside a kind's group (SVG export only), e.g.
 * rooms > "Background" layer. Call `enter` with each item's layer as items
 * are drawn in order, and `close` at the end.
 */
export interface LayerGroups {
  enter(layerId: string): void;
  close(): void;
}

const NO_GROUPS: LayerGroups = { enter() {}, close() {} };

export function layerGroups(ctx: CanvasRenderingContext2D, kind: string, index: SheetIndex): LayerGroups {
  const r = recorder(ctx);
  if (!r) return NO_GROUPS;
  let current: string | null = null;
  return {
    enter(layerId) {
      if (layerId === current) return;
      if (current !== null) r.endGroup();
      current = layerId;
      const name = index.layer(layerId)?.name || 'Layer';
      r.beginGroup(`${kind}-${name}`, `${name}`);
    },
    close() {
      if (current !== null) r.endGroup();
      current = null;
    },
  };
}
