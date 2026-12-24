import { isTrace, traceOpacity, traceTurns } from '../model/photos';
import type { LevelElement, TraceElement } from '../model/types';
import { worldToScreen } from '../view/camera';
import type { LevelScene } from './level';
import type { TerrainScene } from './terrain';

/** A picture ready to draw, one still being opened, or one that is not in the world or cannot be read. */
export type Photo = ImageBitmap | 'loading' | 'missing';
export type PhotoSource = (pictureId: string) => Photo;

/**
 * Trace photos in an open level: behind the grid and the ground, or in front
 * of the ground. They keep to the room, but one being lined up shows whole.
 */
export function drawPhotos(ctx: CanvasRenderingContext2D, s: LevelScene & TerrainScene, visible: readonly LevelElement[], inside: Path2D, front: boolean): void {
  if (!s.photos) return;
  for (const e of visible) {
    if (!isTrace(e) || (e.front === true) !== front) continue;
    const photo = s.photos(e.pictureId);
    if (photo === 'loading') continue;
    ctx.save();
    if (!s.elementSelection.has(e.id)) ctx.clip(inside, 'evenodd');
    drawPhoto(ctx, s, e, photo);
    ctx.restore();
  }
}

function drawPhoto(ctx: CanvasRenderingContext2D, s: LevelScene, e: TraceElement, photo: ImageBitmap | 'missing'): void {
  const at = worldToScreen(s.camera, { x: e.x + s.origin.x, y: e.y + s.origin.y });
  const [w, h] = [e.width * s.camera.zoom, e.height * s.camera.zoom];
  if (photo === 'missing') {
    ctx.strokeStyle = s.theme.overlap.color;
    ctx.fillStyle = s.theme.overlap.color;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(at.x, at.y, w, h);
    ctx.setLineDash([]);
    ctx.font = s.theme.note.font.replace('{size}', '12');
    ctx.textBaseline = 'top';
    ctx.fillText('This photo is missing', at.x + 8, at.y + 8);
    return;
  }
  const turns = traceTurns(e);
  ctx.globalAlpha = traceOpacity(e);
  ctx.translate(at.x + w / 2, at.y + h / 2);
  ctx.rotate((turns * Math.PI) / 2);
  const [pw, ph] = turns % 2 ? [h, w] : [w, h];
  ctx.drawImage(photo, -pw / 2, -ph / 2, pw, ph);
}
