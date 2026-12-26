import { isFigure, isItem } from '../model/terrain';
import type { ItemElement, LevelElement, Requirement, Vec } from '../model/types';
import type { Theme } from '../themes/theme';
import { worldToScreen } from '../view/camera';
import { drawGlyph, drawIconLabel, iconColor, type IconGhost } from './items';
import type { LevelScene } from './level';

/** Items and player figures in an open level. */

/** An item's colour: its own, else that of the key or ability it is about, else as on the map. */
function itemColor(e: ItemElement, req: Requirement | undefined, theme: Theme): string {
  return e.color ?? req?.color ?? iconColor({ color: null, kind: e.kind }, theme);
}

/** Draws the items and figures among `visible`; those in `outside` are ringed in the warning colour. Returns how many items were drawn. */
export function drawItems(ctx: CanvasRenderingContext2D, s: LevelScene, visible: readonly LevelElement[], outside: ReadonlySet<LevelElement>): number {
  const { theme, camera, origin } = s;
  let drawn = 0;
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  for (const e of visible) {
    if (isFigure(e)) {
      const at = worldToScreen(camera, { x: e.x + origin.x, y: e.y + origin.y });
      drawFigure(ctx, at, s.player * camera.zoom, theme);
      if (outside.has(e)) ring(ctx, { x: at.x, y: at.y - (s.player * camera.zoom) / 2 }, s.player * camera.zoom * 0.62, theme);
      continue;
    }
    if (!isItem(e)) continue;
    drawn++;
    const id = e.kind === 'lock' ? e.requirementId : e.givesRequirementId;
    const req = id ? s.requirements.get(id) : undefined;
    const c = worldToScreen(camera, { x: e.x + origin.x, y: e.y + origin.y });
    const px = e.size * camera.zoom * theme.icon.scale;
    const color = itemColor(e, req, theme);
    // An enemy that counts as beaten.
    const met = s.items?.byId.get(e.id);
    ctx.globalAlpha = met?.role === 'foe' && met.on ? 0.35 : 1;
    if (px < theme.icon.minPx) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(c.x, c.y, Math.max(1.2, px / 2.5), 0, Math.PI * 2);
      ctx.fill();
    } else drawGlyph(ctx, e.kind, c, px, color, theme);
    if (outside.has(e)) ring(ctx, c, Math.max(6, px * 0.75), theme);
    const label = e.label || req?.name;
    if (label && px >= 14) drawIconLabel(ctx, label, c, px, theme);
    ctx.globalAlpha = 1;
    if (s.savedAt === e.id) {
      ctx.strokeStyle = theme.level.figure;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, px * 0.8, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  return drawn;
}

function ring(ctx: CanvasRenderingContext2D, c: Vec, r: number, theme: Theme): void {
  ctx.strokeStyle = theme.overlap.color;
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** A stick figure standing on `feet`, `h` pixels tall. */
export function drawFigure(ctx: CanvasRenderingContext2D, feet: Vec, h: number, theme: Theme): void {
  const at = (x: number, y: number): [number, number] => [feet.x + x * h, feet.y - y * h];
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(...at(-0.15, 0.02));
    ctx.lineTo(...at(0, 0.38));
    ctx.lineTo(...at(0.15, 0.02));
    ctx.moveTo(...at(0, 0.38));
    ctx.lineTo(...at(0, 0.72));
    ctx.moveTo(...at(-0.18, 0.46));
    ctx.lineTo(...at(0, 0.64));
    ctx.lineTo(...at(0.18, 0.46));
    ctx.moveTo(...at(0.12, 0.85));
    ctx.arc(...at(0, 0.85), h * 0.12, 0, Math.PI * 2);
  };
  const w = Math.max(1.25, h * 0.055);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  path();
  ctx.strokeStyle = theme.icon.halo;
  ctx.lineWidth = w + 3;
  ctx.stroke();
  ctx.strokeStyle = theme.level.figure;
  ctx.lineWidth = w;
  ctx.stroke();
  ctx.lineCap = 'butt';
}

/** What a click with the Item or Player tool would place. Positions are on the map. */
export function drawGhosts(ctx: CanvasRenderingContext2D, s: LevelScene, item: IconGhost | null, figure: Vec | null): void {
  ctx.globalAlpha = 0.6;
  if (item) drawGlyph(ctx, item.kind, worldToScreen(s.camera, item), item.size * s.camera.zoom * s.theme.icon.scale, iconColor({ color: null, kind: item.kind }, s.theme), s.theme);
  if (figure) drawFigure(ctx, worldToScreen(s.camera, figure), s.player * s.camera.zoom, s.theme);
  ctx.globalAlpha = 1;
}
