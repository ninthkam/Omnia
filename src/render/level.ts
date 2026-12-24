import { DOOR_TYPE_LABELS, doorLabel, usesRequirement } from '../commands/doors';
import type { SheetIndex } from '../editor/sheetIndex';
import { outsideElements } from '../geometry/levelTerrain';
import { openingsOf, wallsWithGaps, type Opening } from '../geometry/openings';
import { inflateRect } from '../geometry/rect';
import { roomOutline } from '../geometry/roomOutline';
import type { GridSettings, LevelElement, Rect, Requirement, Room, Side, Vec } from '../model/types';
import type { Theme } from '../themes/theme';
import { visibleWorldRect, worldToScreen, type Camera } from '../view/camera';
import { doorColor, drawDoors, drawDoorShape } from './doors';
import { fontAt, type IconGhost } from './items';
import { drawGhosts, drawItems } from './levelItems';
import { newPath } from './paths';
import { drawGrid, drawMarquee, drawSnapMarker, intersect, type RenderResult } from './renderer';
import { addOutline, drawMeasure, drawRoomList, drawRoomNames, themedRoomColors, type RoomLayer } from './rooms';
import { isOverlay } from '../model/logic';
import { isZone, type ScreenSize } from '../model/zones';
import { drawZoneGhost, drawZones, drawZoneTags, drawZoneView } from './zones';
import { drawAppearing, drawAreas, drawTriggerGhost, drawTriggers, drawWireDraft, drawWires, type TriggerGhost, type WireDraft } from './logic';
import { drawBeats, drawCallouts, drawMarkupLines } from './markup';
import { drawMoving } from './moving';
import { drawPhotos, type PhotoSource } from './photos';
import { drawEraser, drawHoverTile, drawInk, drawTerrain, drawTerrainSelection, type TerrainScene } from './terrain';

/**
 * Draws one open level: the room's outline as its walls, with real gaps at
 * its doors, a grid of tiles inside, and the rooms around it faintly, so
 * passages line up. Only reads; nothing else on the map is drawn.
 */
export interface LevelScene {
  room: Room;
  index: SheetIndex;
  grid: GridSettings;
  /** Size of a level tile, in map units. */
  tile: number;
  tilesPerCell: number;
  /** Where the tile grid starts, in map units. */
  origin: Vec;
  theme: Theme;
  camera: Camera;
  width: number;
  height: number;
  dpr: number;
  requirements: ReadonlyMap<string, Requirement>;
  showRoomNames: boolean;
  snapMarker: Vec | null;
  /** The tile a tile tool would act on. */
  hoverTile: Rect | null;
  marquee: Rect | null;
  /** The line being drawn by hand, in map units. */
  ink: readonly Vec[] | null;
  /** The colour of the route that line will be, or null if it goes round ground. */
  inkRoute: string | null;
  /** The round eraser under the pointer, in map units. */
  eraser: (Vec & { radius: number }) | null;
  measure: { rect: Rect; text: string } | null;
  /** Everything in the level, the room's map icons too. */
  contents: readonly LevelElement[];
  /** The player figure's height, in map units. */
  player: number;
  /** What the Item and Player tools would place, on the map. */
  itemGhost: IconGhost | null;
  figureGhost: Vec | null;
  /** What the Logic tool would place, and the wire it is drawing. */
  triggerGhost: TriggerGhost | null;
  wireDraft: WireDraft | null;
  /** The zone the Camera tool would place, and the size of one camera view. */
  zoneGhost: Rect | null;
  screen: ScreenSize;
  /** The world's pictures, for trace photos; null while photos are hidden. */
  photos: PhotoSource | null;
}

const NONE: ReadonlySet<string> = new Set();
const OUT: Record<Side, Vec> = { n: { x: 0, y: -1 }, s: { x: 0, y: 1 }, e: { x: 1, y: 0 }, w: { x: -1, y: 0 } };
/** Openings shorter than this on screen have no label. */
const LABEL_MIN_PX = 14;

export function renderLevel(ctx: CanvasRenderingContext2D, s: LevelScene & TerrainScene): RenderResult {
  const { theme, camera, dpr, room, index } = s;
  const look = theme.level;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.canvas.background;
  ctx.fillRect(0, 0, s.width, s.height);
  const view = visibleWorldRect(camera, { width: s.width, height: s.height });

  // The rooms around it, drawn as on the map and then faded back.
  const layer: RoomLayer = {
    index,
    view,
    camera,
    dpr,
    theme,
    selection: NONE,
    partSelection: NONE,
    context: { kind: 'map' },
    blocked: NONE,
    handles: null,
    width: s.width,
    height: s.height,
    showRoomNames: s.showRoomNames,
    cellSize: s.grid.cellSize,
  };
  const around = index.roomsIn(view).filter((r) => r.id !== room.id);
  const openings = openingsOf(room.id, index.doorsOfRoom(room.id));
  const own = new Set(openings.map((o) => o.door.id));
  drawRoomList(ctx, layer, around);
  const neighbourDoors = drawDoors(ctx, { index, view, camera, theme, requirements: s.requirements, selection: NONE, skip: own });
  const roomNamesDrawn = drawRoomNames(ctx, layer, around);
  ctx.globalAlpha = look.outsideFade;
  ctx.fillStyle = theme.canvas.background;
  ctx.fillRect(0, 0, s.width, s.height);

  // The inside: a clear surface with a hint of the room's colour, and the tile grid.
  const outline = roomOutline(room);
  const inside = newPath(ctx);
  addOutline(inside, outline, camera, dpr, 0);
  const color = index.roomColor(room, theme.room.color);
  ctx.globalAlpha = 1;
  ctx.fill(inside, 'evenodd');
  ctx.globalAlpha = look.fillOpacity;
  ctx.fillStyle = color;
  ctx.fill(inside, 'evenodd');
  ctx.globalAlpha = 1;

  // A margin, so spikes, springs and labels at the edge of the window are not cut off.
  const near = inflateRect(view, Math.max(s.tile, 24 / camera.zoom));
  const all = s.terrain.elementsIn({ ...near, x: near.x - s.origin.x, y: near.y - s.origin.y });
  drawPhotos(ctx, s, all, inside, false);

  const bounds = index.rooms.boundsOf(room.id);
  const gridArea = bounds && intersect(view, bounds);
  if (s.grid.visible && gridArea) {
    ctx.save();
    ctx.clip(inside, 'evenodd');
    const { origin } = s;
    drawGrid(
      ctx,
      {
        grid: { ...s.grid, cellSize: s.tile, majorEvery: s.tilesPerCell },
        theme,
        camera: { ...camera, x: camera.x - origin.x, y: camera.y - origin.y },
        dpr,
      },
      { ...gridArea, x: gridArea.x - origin.x, y: gridArea.y - origin.y },
    );
    ctx.restore();
  }

  const visible = s.terrain.markup ? all : all.filter((e) => !isOverlay(e));
  const outside = new Set(outsideElements(room, s.contents, s.player));
  drawTerrain(ctx, s, visible, outside, inside, (p) => addOutline(p, outline, camera, dpr, 0), color);
  drawPhotos(ctx, s, visible, inside, true);
  drawAreas(ctx, s, visible, outside);
  drawZones(ctx, s, visible, outside);
  drawMoving(ctx, s, visible, outside);
  drawTriggers(ctx, s, visible, outside);
  drawMarkupLines(ctx, s, visible, outside);
  const iconsDrawn = drawItems(ctx, s, visible, outside);
  drawAppearing(ctx, s, visible);

  // Walls, with a gap at every opening.
  const walls = wallsWithGaps(outline, openings);
  drawWallPieces(ctx, s, walls, theme.wall?.color ?? themedRoomColors(theme, color).stroke);
  let doorsDrawn = 0;
  const shown = openings.filter((o) => onScreen(o, view));
  for (const o of shown) if (drawOpening(ctx, s, o)) doorsDrawn++;
  for (const o of shown) drawOpeningLabel(ctx, s, o);
  drawWires(ctx, s, visible);
  drawBeats(ctx, s, visible, outside);
  drawZoneTags(ctx, s, visible, outside);
  drawCallouts(ctx, s, visible, outside);
  drawTerrainSelection(ctx, s, visible);
  drawGhosts(ctx, s, s.itemGhost, s.figureGhost);
  // Looked up by id: the view of a small zone can be in sight when the zone is not.
  const chosen = s.elementSelection.size === 1 && s.terrain.markup ? s.terrain.element([...s.elementSelection][0]!) : undefined;
  if (chosen && isZone(chosen)) drawZoneView(ctx, s, chosen);
  if (s.zoneGhost) drawZoneGhost(ctx, s, s.zoneGhost);
  if (s.triggerGhost) drawTriggerGhost(ctx, s, s.triggerGhost);
  if (s.wireDraft) drawWireDraft(ctx, s, s.wireDraft, visible);
  if (s.hoverTile) drawHoverTile(ctx, s, s.hoverTile);
  if (s.ink) drawInk(ctx, s, s.ink, s.inkRoute ?? color, s.inkRoute === null);
  if (s.eraser) drawEraser(ctx, s, s.eraser);
  if (s.marquee) drawMarquee(ctx, s, s.marquee);
  if (s.measure) drawMeasure(ctx, s.measure.rect, s.measure.text, s);
  if (s.snapMarker) drawSnapMarker(ctx, s, s.snapMarker);
  ctx.globalAlpha = 1;

  return {
    roomsDrawn: around.length + 1,
    overlapAreasDrawn: 0,
    regionLabelsDrawn: 0,
    roomNamesDrawn,
    doorsDrawn: doorsDrawn + neighbourDoors,
    iconsDrawn,
    notesDrawn: 0,
    tethersDrawn: 0,
    wallsDrawn: walls.length,
    terrainDrawn: visible.length,
  };
}

function onScreen(o: Opening, view: Rect): boolean {
  const { a, b } = o.seg;
  return b.x >= view.x && a.x <= view.x + view.width && b.y >= view.y && a.y <= view.y + view.height;
}

function drawWallPieces(ctx: CanvasRenderingContext2D, s: LevelScene, walls: ReturnType<typeof wallsWithGaps>, color: string): void {
  const { theme, camera, dpr } = s;
  const w = theme.level.wallWidth;
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  const path = newPath(ctx);
  for (const p of walls) {
    const a = worldToScreen(camera, p.a);
    const b = worldToScreen(camera, p.b);
    // Run past corners by half a wall so they are filled; stop square at openings.
    const ea = p.cornerA ? w / 2 : 0;
    const eb = p.cornerB ? w / 2 : 0;
    const flat = p.side === 'n' || p.side === 's';
    path.moveTo(snap(a.x) - (flat ? ea : 0), snap(a.y) - (flat ? 0 : ea));
    path.lineTo(snap(b.x) + (flat ? eb : 0), snap(b.y) + (flat ? 0 : eb));
  }
  ctx.lineCap = 'butt';
  ctx.setLineDash([]);
  ctx.strokeStyle = color;
  const glow = theme.room.glow;
  if (glow) {
    ctx.globalAlpha = glow.opacity;
    ctx.lineWidth = w + glow.width;
    ctx.stroke(path);
  }
  ctx.globalAlpha = 1;
  ctx.lineWidth = w;
  ctx.stroke(path);
}

/** What is in the gap: nothing for an open door, else its type, drawn larger than on the map. */
function drawOpening(ctx: CanvasRenderingContext2D, s: LevelScene, o: Opening): boolean {
  const { theme, camera } = s;
  const a = worldToScreen(camera, o.seg.a);
  const b = worldToScreen(camera, o.seg.b);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len < 2) return false;
  const color = doorColor(o.door, theme, s.requirements);
  if (o.onWall) {
    // Clear the neighbour's outline from the gap, so an open door is really open.
    ctx.globalAlpha = 1;
    ctx.lineCap = 'butt';
    ctx.setLineDash([]);
    ctx.strokeStyle = theme.canvas.background;
    ctx.lineWidth = theme.level.wallWidth;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    // Short ends pointing outwards mark the passage on both sides of the gap.
    const n = OUT[o.side];
    const w = theme.level.wallWidth;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const p of [a, b]) {
      ctx.moveTo(p.x - n.x * w, p.y - n.y * w);
      ctx.lineTo(p.x + n.x * w * 2, p.y + n.y * w * 2);
    }
    ctx.stroke();
    if (o.door.type === 'open') return true;
  }
  const big: Theme = { ...theme, door: { ...theme.door, thickness: theme.level.doorThickness, glyph: theme.level.doorGlyph } };
  drawDoorShape(ctx, a, b, o.door.type, o.door, color, big, len >= theme.level.doorGlyph * 1.5, !o.onWall);
  return true;
}

/** The two lines beside an opening: where it leads, and what it takes to pass. */
export function openingText(o: Opening, roomName: string | null, requirement: string | null): [string, string] {
  const inward = o.door.type === 'oneWay' && o.direction === 'in';
  const to = o.toRoomId ? `${inward ? 'from' : 'to'} ${roomName || 'unnamed room'}` : inward ? 'Entrance' : 'Exit';
  if (!o.onWall) return [to, 'Not on an outer wall'];
  const { type } = o.door;
  if (type === 'open') return [to, ''];
  const kind = type === 'oneWay' ? `${DOOR_TYPE_LABELS.oneWay}, ${o.direction}` : doorLabel({ ...o.door, side: o.side });
  return [to, usesRequirement(type) ? `${kind} · ${requirement ?? 'nothing set'}` : kind];
}

function drawOpeningLabel(ctx: CanvasRenderingContext2D, s: LevelScene, o: Opening): void {
  const { theme, camera } = s;
  const a = worldToScreen(camera, o.seg.a);
  const b = worldToScreen(camera, o.seg.b);
  if (Math.hypot(b.x - a.x, b.y - a.y) < LABEL_MIN_PX) return;
  const req = o.door.requirementId ? s.requirements.get(o.door.requirementId) : undefined;
  const lines = openingText(o, o.toRoomId ? (s.index.room(o.toRoomId)?.name ?? null) : null, req?.name ?? null).filter((t) => t !== '');
  const size = theme.level.labelSize;
  ctx.font = fontAt(theme.labels.roomFont, size);
  const w = Math.max(...lines.map((t) => ctx.measureText(t).width)) + 14;
  const h = lines.length * (size + 4) + 8;
  const n = OUT[o.side];
  const gap = theme.level.wallWidth * 2 + theme.level.doorGlyph;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  // Outside the wall; inside it when there is no space outside, so the label never covers its own door.
  const place = (way: number) => ({ x: mid.x + n.x * way * (gap + w / 2) - w / 2, y: mid.y + n.y * way * (gap + h / 2) - h / 2 });
  const outside = place(1);
  const fits = n.x !== 0 ? outside.x >= 6 && outside.x + w <= s.width - 6 : outside.y >= 6 && outside.y + h <= s.height - 6;
  const at = fits ? outside : place(-1);
  const x = clamp(at.x, 6, s.width - w - 6);
  const y = clamp(at.y, 6, s.height - h - 6);
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.measure.background;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((t, i) => {
    ctx.fillStyle = i === 0 ? theme.measure.text : o.onWall ? doorColor(o.door, theme, s.requirements) : theme.overlap.color;
    ctx.fillText(t, x + w / 2, y + 4 + (size + 4) * (i + 0.5) + 0.5);
  });
  ctx.textAlign = 'start';
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
