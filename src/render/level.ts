import type { NeighbourLevel } from '../editor/neighbours';
import type { SheetIndex } from '../editor/sheetIndex';
import { outsideElements } from '../geometry/levelTerrain';
import { openingsOf, wallsWithGaps } from '../geometry/openings';
import { inflateRect } from '../geometry/rect';
import { roomOutline } from '../geometry/roomOutline';
import type { GridSettings, LevelElement, Rect, Requirement, Room, Vec } from '../model/types';
import { isItem } from '../model/terrain';
import type { Hazards } from '../play/hazards';
import type { Hunters } from '../play/hunters';
import type { Items } from '../play/items';
import type { DoorNow } from '../play/rooms';
import { stateOf, type Signals } from '../play/signals';
import type { Shown } from '../play/travel';
import type { Theme } from '../themes/theme';
import { visibleWorldRect, type Camera } from '../view/camera';
import { drawDoors } from './doors';
import type { IconGhost } from './items';
import { drawGhosts, drawItems } from './levelItems';
import { drawNeighbours } from './neighbours';
import { drawOpening, drawOpeningLabel, drawWallPieces, fadeBack, onScreen, openingNow } from './openings';
import { beginGroup, endGroup, newPath } from './paths';
import { drawGrid, drawMarquee, drawSnapMarker, intersect, type RenderResult } from './renderer';
import { addOutline, drawMeasure, drawRoomList, drawRoomNames, themedRoomColors, type RoomLayer } from './rooms';
import { isOverlay } from '../model/logic';
import { isZone, type ScreenSize } from '../model/zones';
import { drawZoneGhost, drawZones, drawZoneTags, drawZoneView } from './zones';
import { drawAppearing, drawAreas, drawTriggerGhost, drawTriggers, drawWireDraft, drawWires, type TriggerGhost, type WireDraft } from './logic';
import { drawBeats, drawCallouts, drawMarkupLines } from './markup';
import { drawMoving } from './moving';
import { drawMines, drawWind } from './obstacles';
import { drawSeers, drawSight } from './seers';
import { drawPhotos, type PhotoSource } from './photos';
import { drawPieces } from './pieces';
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
  /** The levels of the rooms its doors lead to, in the neighbour view. */
  neighbours: readonly NeighbourLevel[];
  /** Where moving things are while the level is played, in tiles. Without it they are where they start, with their paths. */
  moved?: (id: string) => Shown | null;
  /** What triggers have set off while the level is played. */
  signals?: Signals;
  /** While it is played: the doors, by their id. */
  doors?: ReadonlyMap<string, DoorNow>;
  /** Its items while it is played, and the save point reached last. */
  items?: Items;
  /** Which mines are armed, and how long it has been played (seconds), for the wind. */
  hazards?: Hazards;
  /** What crushers, chase drones and turrets are up to, and how far it is from the last tick to the next (0 to 1). */
  hunters?: Hunters;
  share?: number;
  time?: number;
  savedAt?: string | null;
  /** Set for a picture of the level: nothing is flagged, `alone` leaves out everything outside the room, and the background can be left out. */
  picture?: { alone: boolean; background: boolean };
}

const NONE: ReadonlySet<string> = new Set();
const NOTHING: ReadonlySet<LevelElement> = new Set();

/** A level with no tool at work and nothing selected, for pictures of it. */
export const STILL = {
  snapMarker: null,
  hoverTile: null,
  marquee: null,
  ink: null,
  inkRoute: null,
  eraser: null,
  measure: null,
  itemGhost: null,
  figureGhost: null,
  triggerGhost: null,
  wireDraft: null,
  zoneGhost: null,
  photos: null,
  elementSelection: NONE,
  elementHandles: null,
  shapePoints: null,
  selectedBeat: null,
  calloutTyping: null,
} satisfies Partial<LevelScene & TerrainScene>;

export function renderLevel(ctx: CanvasRenderingContext2D, s: LevelScene & TerrainScene): RenderResult {
  const { theme, camera, dpr, room, index } = s;
  const look = theme.level;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.canvas.background;
  if (s.picture?.background !== false) ctx.fillRect(0, 0, s.width, s.height);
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
  // Those whose levels are shown are drawn after these, with their doors.
  const shownLevels = new Set([room.id, ...s.neighbours.map((n) => n.room.id)]);
  const openings = openingsOf(room.id, index.doorsOfRoom(room.id));
  let around: Room[] = [];
  let neighbourDoors = 0;
  let roomNamesDrawn = 0;
  if (!s.picture?.alone) {
    around = index.roomsIn(view).filter((r) => !shownLevels.has(r.id));
    const own = new Set([...shownLevels].flatMap((id) => index.doorsOfRoom(id).map((d) => d.door.id)));
    beginGroup(ctx, 'nearby', 'Nearby rooms');
    drawRoomList(ctx, layer, around);
    neighbourDoors = drawDoors(ctx, { index, view, camera, theme, requirements: s.requirements, selection: NONE, skip: own });
    roomNamesDrawn = drawRoomNames(ctx, layer, around);
    fadeBack(ctx, s, look.outsideFade, () => ctx.fillRect(0, 0, s.width, s.height));
    endGroup(ctx);
    neighbourDoors += drawNeighbours(ctx, s, view);
  }

  // The inside: a clear surface with a hint of the room's colour, and the tile grid.
  const outline = roomOutline(room);
  const inside = newPath(ctx);
  addOutline(inside, outline, camera, dpr, 0);
  const color = index.roomColor(room, theme.room.color);
  beginGroup(ctx, 'room', 'Room');
  fadeBack(ctx, s, 1, () => ctx.fill(inside, 'evenodd'));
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
  endGroup(ctx);

  const { signals } = s;
  // Items that wait for a trigger are not there yet, and what was collected or opened is gone.
  const there = (e: LevelElement) => {
    if (!signals || !isItem(e)) return true;
    const item = s.items?.byId.get(e.id);
    return stateOf(signals, e.id) !== 'waits' && !(item?.on && (item.role === 'pickup' || item.role === 'lock'));
  };
  const visible = (s.terrain.markup ? all : all.filter((e) => !isOverlay(e))).filter(there);
  const outside = s.picture ? NOTHING : new Set(outsideElements(room, s.contents, s.player));
  beginGroup(ctx, 'ground', 'Ground');
  drawTerrain(ctx, s, visible, outside, inside, (p) => addOutline(p, outline, camera, dpr, 0), color);
  if (s.changed) drawPieces(ctx, s, visible, s.changed, inside, color);
  drawPhotos(ctx, s, visible, inside, true);
  endGroup(ctx);
  beginGroup(ctx, 'zones', 'Areas and zones');
  drawWind(ctx, s, visible, outside);
  drawAreas(ctx, s, visible, outside);
  drawZones(ctx, s, visible, outside);
  // All of them: one out of sight may see into it.
  if (!s.moved && !s.picture && s.terrain.markup) drawSight(ctx, s, s.contents);
  endGroup(ctx);
  beginGroup(ctx, 'moving', 'Moving things');
  drawMines(ctx, s, visible, outside);
  drawMoving(ctx, s, visible, outside);
  // While it is played they may be far from where they were put.
  drawSeers(ctx, s, s.hunters ? s.contents : visible, outside);
  drawTriggers(ctx, s, visible, outside);
  endGroup(ctx);
  beginGroup(ctx, 'routes', 'Jumps and routes');
  drawMarkupLines(ctx, s, visible, outside);
  endGroup(ctx);
  beginGroup(ctx, 'items', 'Items');
  const iconsDrawn = drawItems(ctx, s, visible, outside);
  if (!signals) drawAppearing(ctx, s, visible);
  endGroup(ctx);

  // Walls, with a gap at every opening.
  beginGroup(ctx, 'walls', 'Walls and doors');
  const walls = wallsWithGaps(outline, openings);
  drawWallPieces(ctx, s, walls, theme.wall?.color ?? themedRoomColors(theme, color).stroke);
  let doorsDrawn = 0;
  const shown = openings.filter((o) => onScreen(o, view)).map((o) => openingNow(o, s.doors));
  for (const [o, state] of shown) if (drawOpening(ctx, s, o, state)) doorsDrawn++;
  for (const [o, state] of shown) drawOpeningLabel(ctx, s, o, state);
  endGroup(ctx);
  beginGroup(ctx, 'notes', 'Wires and callouts');
  drawWires(ctx, s, visible);
  drawBeats(ctx, s, visible, outside);
  drawZoneTags(ctx, s, visible, outside);
  drawCallouts(ctx, s, visible, outside);
  endGroup(ctx);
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
    roomsDrawn: around.length + s.neighbours.length + 1,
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
