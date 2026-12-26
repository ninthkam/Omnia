import { openingsOf, wallsWithGaps, type Opening } from '../geometry/openings';
import { inflateRect, rectsIntersect } from '../geometry/rect';
import { roomOutline } from '../geometry/roomOutline';
import { roomRects } from '../geometry/levelTerrain';
import { levelOrigin } from '../model/levels';
import { isOverlay } from '../model/logic';
import { isTrace } from '../model/photos';
import { isFigure } from '../model/terrain';
import type { LevelElement, Rect } from '../model/types';
import { worldToScreen } from '../view/camera';
import { drawItems } from './levelItems';
import { drawTriggers } from './logic';
import { STILL, type LevelScene } from './level';
import { drawMoving } from './moving';
import { drawMines, drawWind } from './obstacles';
import { drawSeers } from './seers';
import { drawOpening, drawWallPieces, fadeBack, onScreen } from './openings';
import { beginGroup, endGroup, newPath } from './paths';
import { addOutline, themedRoomColors } from './rooms';
import { drawTerrain, type TerrainScene } from './terrain';

const NOTHING: ReadonlySet<LevelElement> = new Set();

/**
 * The levels next door, in the neighbour view: ground, items, moving things, obstacles,
 * levers and plates, drawn as in an open level and then dimmed together, so
 * floors and doorways can be lined up without mistaking them for the open
 * one. What is for its own level only (markup, wires, areas, camera zones,
 * photos and figures) is left out, and so is anything outside its room.
 * Returns how many doors were drawn.
 */
export function drawNeighbours(ctx: CanvasRenderingContext2D, s: LevelScene & TerrainScene, view: Rect): number {
  const near = inflateRect(view, Math.max(s.tile, 24 / s.camera.zoom));
  const { wallWidth, doorGlyph } = s.theme.level;
  // As far as the walls reach outside a room, and the marks of its doors.
  const wall = wallWidth + (s.theme.room.glow?.width ?? 0) / 2;
  const reach = Math.max(wallWidth * 2, doorGlyph);
  const veil = newPath(ctx);
  let doors = 0;
  let any = false;
  for (const { room, contents, terrain } of s.neighbours) {
    const boxes = roomRects(room.parts, { x: 0, y: 0 });
    if (!boxes.some((b) => rectsIntersect(b, near))) continue;
    if (!any) beginGroup(ctx, 'neighbours', 'Neighbouring levels');
    any = true;
    const own: LevelScene & TerrainScene = { ...s, ...STILL, room, contents, terrain, origin: levelOrigin(room), neighbours: [] };
    const drawn = drawOne(ctx, own, near, view);
    doors += drawn.length;
    for (const { side, seg } of drawn) {
      const [a, b] = [worldToScreen(s.camera, seg.a), worldToScreen(s.camera, seg.b)];
      const [across, along] = side === 'n' || side === 's' ? [1, reach] : [reach, 1];
      veil.rect(a.x - across, a.y - along, b.x - a.x + across * 2, b.y - a.y + along * 2);
    }
    for (const b of boxes) {
      const at = worldToScreen(s.camera, b);
      veil.rect(at.x - wall, at.y - wall, b.width * s.camera.zoom + wall * 2, b.height * s.camera.zoom + wall * 2);
    }
  }
  if (!any) return 0;
  // One veil over them all, so where two meet it is not dimmed twice.
  fadeBack(ctx, s, s.theme.level.neighbourFade, () => ctx.fill(veil, 'nonzero'));
  endGroup(ctx);
  return doors;
}

function drawOne(ctx: CanvasRenderingContext2D, s: LevelScene & TerrainScene, near: Rect, view: Rect): Opening[] {
  const { theme, camera, dpr, room, origin, index } = s;
  const outline = roomOutline(room);
  const inside = newPath(ctx);
  addOutline(inside, outline, camera, dpr, 0);
  const color = index.roomColor(room, theme.room.color);
  fadeBack(ctx, s, 1, () => ctx.fill(inside, 'evenodd'));
  ctx.globalAlpha = theme.level.fillOpacity;
  ctx.fillStyle = color;
  ctx.fill(inside, 'evenodd');
  ctx.globalAlpha = 1;
  const visible = s.terrain.elementsIn({ ...near, x: near.x - origin.x, y: near.y - origin.y }).filter((e) => !isOverlay(e) && !isTrace(e) && !isFigure(e));
  if (visible.length > 0) {
    ctx.save();
    ctx.clip(inside, 'evenodd');
    drawTerrain(ctx, s, visible, NOTHING, inside, (p) => addOutline(p, outline, camera, dpr, 0), color);
    drawWind(ctx, s, visible, NOTHING);
    drawMines(ctx, s, visible, NOTHING);
    drawMoving(ctx, s, visible, NOTHING);
    drawSeers(ctx, s, visible, NOTHING);
    drawTriggers(ctx, s, visible, NOTHING);
    drawItems(ctx, s, visible, NOTHING);
    ctx.restore();
  }
  const openings = openingsOf(room.id, index.doorsOfRoom(room.id));
  drawWallPieces(ctx, s, wallsWithGaps(outline, openings), theme.wall?.color ?? themedRoomColors(theme, color).stroke);
  return openings.filter((o) => onScreen(o, view) && drawOpening(ctx, s, o));
}
