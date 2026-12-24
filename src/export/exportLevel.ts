import type { Editor } from '../editor/editor';
import { joinedRooms, NeighbourLevels, type NeighbourLevel } from '../editor/neighbours';
import { LevelIndex } from '../editor/levelIndex';
import { SheetIndex } from '../editor/sheetIndex';
import { outsideElements } from '../geometry/levelTerrain';
import { inflateRect, rectsIntersect } from '../geometry/rect';
import type { MeasureText } from '../model/items';
import { cameraSize, clampTilesPerCell, levelOrigin, playerHeight, tileSize } from '../model/levels';
import { isOverlay, isWire, withTheirWires } from '../model/logic';
import { isTrace } from '../model/photos';
import { roomBounds, unionRects } from '../model/rooms';
import { isTerrain } from '../model/terrain';
import type { LevelElement, Rect, Room, Vec } from '../model/types';
import { isZone } from '../model/zones';
import { createTextMeasure } from '../render/items';
import { renderLevel, STILL } from '../render/level';
import { getTheme } from '../themes';
import { sizeImage, type ExportOptions, type ImagePlan, type LevelShows, type ViewState } from './exportMap';

/**
 * Pictures of the open level, drawn by the level renderer itself, so they
 * look as they do on screen in the chosen theme. Trace photos, selections and
 * warnings are never in them, nor is what lies outside the room.
 */

/** A tile's size in a picture of the whole level or of some pieces, at 1×. */
export const LEVEL_TILE_PX = 32;
/** Space round the room for the labels at its openings, in screen pixels. */
const LABEL_SPACE = { x: 160, y: 84 };

export interface LevelPlan extends ImagePlan {
  room: Room;
  /** What is drawn, and where the level starts on the map. */
  contents: readonly LevelElement[];
  origin: Vec;
  index: SheetIndex;
  /** Only the room itself, or only some pieces, with nothing around. */
  alone: boolean;
}

export type LevelPlanResult = { ok: true; plan: LevelPlan } | { ok: false; error: string };

export const ALL_SHOWN: LevelShows = { markup: true, zones: true, neighbours: false };

/** What of a level is in its pictures. Wires need both their ends, or a door to lead to. */
function shownIn(contents: readonly LevelElement[], shows: LevelShows, doors: readonly string[]): LevelElement[] {
  const kept = contents.filter((e) => !isTrace(e) && (isZone(e) ? shows.zones : shows.markup || !isOverlay(e)));
  const ids = new Set([...kept.filter((e) => !isWire(e)).map((e) => e.id), ...doors]);
  return kept.filter((e) => !isWire(e) || (ids.has(e.from) && ids.has(e.to)));
}

/**
 * Works out what a picture of the open level covers and how big it is: the
 * whole room with space for the labels at its openings, the selected pieces
 * with a tile of margin, or exactly what is on screen.
 */
export function planLevel(editor: Editor, opts: ExportOptions, extra: { view: ViewState | null; measure?: MeasureText }): LevelPlanResult {
  const { activeSheet: sheet, index } = editor;
  const { settings } = editor.displayDoc;
  const room = editor.levelRoomId === null ? undefined : index.room(editor.levelRoomId);
  if (!room) return { ok: false, error: 'No level is open' };
  const shows = opts.level ?? ALL_SHOWN;
  const tile = tileSize(settings);
  const player = playerHeight(settings);
  const origin = levelOrigin(room);
  const zoom = LEVEL_TILE_PX / tile;
  const boundsOf = (elements: readonly LevelElement[]): Rect | null => {
    const placed = new LevelIndex().sync(elements, player, extra.measure, editor.wireEnds);
    const all = unionRects(elements.map((e) => placed.boundsOf(e.id)).filter((b): b is Rect => b !== undefined));
    return all && { ...all, x: all.x + origin.x, y: all.y + origin.y };
  };

  if (opts.area === 'selection') {
    const contents = shownIn(withTheirWires(editor.levelContents, editor.elementSelection), shows, []);
    const bounds = boundsOf(contents);
    if (!bounds) return { ok: false, error: editor.elementSelection.size > 0 ? 'Nothing selected is shown: turn on what it is below' : 'Select pieces of the level to export' };
    const rect = inflateRect(bounds, tile);
    // A room so large that its walls are out of the picture, in the colour of the real one.
    const color = index.roomColor(room, '');
    const box = inflateRect(rect, tile * 40);
    const wide: Room = { ...room, regionId: null, groupId: null, color: color || null, parts: [{ id: `${room.id}-all`, type: 'rect', ...box }] as Room['parts'] };
    const own = new SheetIndex().sync({ ...sheet, regions: [], groups: [], rooms: [wide], doors: [], icons: [], notes: [] });
    return { ok: true, plan: { ...sizeImage(rect, zoom, opts), room: wide, contents, origin, index: own, alone: true } };
  }

  const outside = new Set(outsideElements(room, editor.levelContents, player));
  const inside = editor.levelContents.filter((e) => isTerrain(e) || !outside.has(e));
  const openings = index.doorsOfRoom(room.id);
  const contents = shownIn(inside, shows, openings.map((d) => d.door.id));
  const plan = { room, contents, origin, index, alone: !shows.neighbours };
  if (opts.area === 'view') {
    const v = extra.view;
    if (!v || v.width <= 0 || v.height <= 0) return { ok: false, error: 'The level is not on screen' };
    const { x, y, zoom: seen } = v.camera;
    return { ok: true, plan: { ...plan, ...sizeImage({ x, y, width: v.width / seen, height: v.height / seen }, seen, opts) } };
  }
  const bounds = roomBounds(room);
  if (!bounds) return { ok: false, error: 'This room has no shape yet' };
  // Ground stops at the walls; routes, callouts and zones may reach past them.
  const boxes = [bounds, boundsOf(contents.filter((e) => !isTerrain(e)))];
  // The levels next door are shown whole, but not one that has been moved far away.
  if (shows.neighbours) {
    const beside = inflateRect(bounds, settings.grid.cellSize);
    boxes.push(...joinedRooms(index, room.id).map(roomBounds).filter((b) => b && rectsIntersect(b, beside)));
  }
  const all = unionRects(boxes.filter((b): b is Rect => b !== null))!;
  const [px, py] = openings.length > 0 ? [LABEL_SPACE.x / zoom, LABEL_SPACE.y / zoom] : [tile, tile];
  const rect = { x: all.x - px, y: all.y - py, width: all.width + px * 2, height: all.height + py * 2 };
  return { ok: true, plan: { ...plan, ...sizeImage(rect, zoom, opts) } };
}

/** Draws a picture of a level. */
export function drawLevelPicture(ctx: CanvasRenderingContext2D, editor: Editor, plan: LevelPlan, opts: ExportOptions): void {
  const { settings, requirements } = editor.displayDoc;
  const theme = getTheme(opts.themeId);
  const measure = createTextMeasure(theme.note.font);
  const player = playerHeight(settings);
  const { room, contents, index } = plan;
  const next: NeighbourLevel[] = plan.alone ? [] : new NeighbourLevels().of(index, editor.activeSheet, settings, room.id, measure);
  renderLevel(ctx, {
    ...STILL,
    room,
    index,
    grid: { ...settings.grid, visible: opts.grid },
    tile: tileSize(settings),
    tilesPerCell: clampTilesPerCell(settings.scale.tilesPerCell),
    origin: plan.origin,
    theme,
    camera: { x: plan.rect.x, y: plan.rect.y, zoom: plan.zoom },
    width: plan.width,
    height: plan.height,
    dpr: opts.format === 'png' ? plan.scale : 1,
    requirements: new Map(requirements.map((r) => [r.id, r])),
    showRoomNames: settings.showRoomNames,
    contents,
    terrain: new LevelIndex().sync(contents, player, measure, editor.wireEnds),
    player,
    screen: cameraSize(settings),
    neighbours: next,
    picture: { alone: plan.alone, background: !(opts.format === 'png' && opts.transparent) },
  });
}
