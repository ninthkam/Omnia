import { screenIn, isTooSmall, isZone, zoneKind } from '../model/zones';
import type { LevelElement, Rect, ZoneElement } from '../model/types';
import { worldToScreen } from '../view/camera';
import { fontAt } from './items';
import type { LevelScene } from './level';
import { newPath } from './paths';
import type { TerrainScene } from './terrain';

/**
 * Camera zones in an open level: an outline with a tag in its corner. A fixed
 * zone has a double line, so the two kinds can be told apart without reading.
 * They have no fill, since one often covers the whole room.
 */

type Scene = LevelScene & TerrainScene;

const DASH = [8, 5];

function boxOnScreen(s: LevelScene, r: Rect): Rect {
  const at = worldToScreen(s.camera, { x: r.x + s.origin.x, y: r.y + s.origin.y });
  return { x: at.x, y: at.y, width: r.width * s.camera.zoom, height: r.height * s.camera.zoom };
}

const colorOf = (s: LevelScene, e: LevelElement, outside: ReadonlySet<LevelElement>) => (outside.has(e) ? s.theme.overlap.color : s.theme.level.camera);

/** The outlines of the zones among `visible`. */
export function drawZones(ctx: CanvasRenderingContext2D, s: Scene, visible: readonly LevelElement[], outside: ReadonlySet<LevelElement>): void {
  const zones = visible.filter(isZone);
  if (zones.length === 0) return;
  ctx.setLineDash([]);
  ctx.lineJoin = 'miter';
  for (const [set, color] of [[zones.filter((e) => !outside.has(e)), s.theme.level.camera], [zones.filter((e) => outside.has(e)), s.theme.overlap.color]] as const) {
    if (set.length === 0) continue;
    const p = newPath(ctx);
    for (const e of set) {
      const r = boxOnScreen(s, e);
      p.rect(r.x, r.y, r.width, r.height);
      if (zoneKind(e) === 'fixed' && r.width > 12 && r.height > 12) p.rect(r.x + 4, r.y + 4, r.width - 8, r.height - 8);
    }
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = s.theme.canvas.background;
    ctx.lineWidth = 4;
    ctx.stroke(p);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.75;
    ctx.stroke(p);
  }
}

/** Their tags, over everything but callouts, so a zone can always be found and picked. */
export function drawZoneTags(ctx: CanvasRenderingContext2D, s: Scene, visible: readonly LevelElement[], outside: ReadonlySet<LevelElement>): void {
  for (const e of visible) {
    if (!isZone(e)) continue;
    const tag = s.terrain.zoneTag(e, 1 / s.camera.zoom);
    if (!tag) continue;
    const r = boxOnScreen(s, tag.box);
    ctx.globalAlpha = 1;
    ctx.fillStyle = colorOf(s, e, outside);
    ctx.fillRect(r.x, r.y, r.width, r.height);
    drawLabel(ctx, s, tag.text, r.x + 6, r.y + r.height / 2 + 0.5, r.width - 10);
  }
}

function drawLabel(ctx: CanvasRenderingContext2D, s: LevelScene, text: string, x: number, y: number, width: number): void {
  ctx.font = fontAt(s.theme.note.font, 11);
  ctx.textAlign = 'start';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = s.theme.canvas.background;
  // Never wider than its tag, whatever the font does.
  ctx.fillText(text, x, y, Math.max(1, width));
}

/** One camera view in the middle of the selected zone. It takes the warning colour when a camera that follows would show past the zone. */
export function drawZoneView(ctx: CanvasRenderingContext2D, s: Scene, e: ZoneElement): void {
  drawView(ctx, s, screenIn(e, s.screen), isTooSmall(e, s.screen) ? s.theme.overlap.color : s.theme.level.camera, 0.95);
}

/** The zone a click with the Camera tool would place. */
export function drawZoneGhost(ctx: CanvasRenderingContext2D, s: LevelScene, box: Rect): void {
  drawView(ctx, s, box, s.theme.level.camera, 0.85);
}

function drawView(ctx: CanvasRenderingContext2D, s: LevelScene, box: Rect, color: string, opacity: number): void {
  const r = boxOnScreen(s, box);
  ctx.globalAlpha = opacity;
  ctx.strokeStyle = s.theme.canvas.background;
  ctx.setLineDash([]);
  ctx.lineWidth = 3.5;
  ctx.strokeRect(r.x, r.y, r.width, r.height);
  ctx.strokeStyle = color;
  ctx.setLineDash(DASH);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(r.x, r.y, r.width, r.height);
  ctx.setLineDash([]);
  const text = '1 screen';
  ctx.font = fontAt(s.theme.note.font, 11);
  if (r.width > 70 && r.height > 24) {
    // In the bottom-right corner, away from the tag.
    ctx.textAlign = 'end';
    ctx.textBaseline = 'bottom';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = s.theme.canvas.background;
    ctx.strokeText(text, r.x + r.width - 6, r.y + r.height - 5);
    ctx.fillStyle = color;
    ctx.fillText(text, r.x + r.width - 6, r.y + r.height - 5);
    ctx.textAlign = 'start';
  }
  ctx.globalAlpha = 1;
}

