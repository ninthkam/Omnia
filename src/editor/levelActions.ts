import { addElements, flipShapes, moveElements, removeElements, replaceElement, setSurface, setTriggerKind, updateMarkup, updateZones } from '../commands/levels';
import { blockPoints } from '../geometry/levelTerrain';
import { EPS } from '../geometry/rectRegion';
import type { ActionId } from '../input/keymap';
import { isOnMap, levelContents } from '../model/levelContents';
import { levelOrigin, playerHeight, tileSize } from '../model/levels';
import { roomBounds, unionRects } from '../model/rooms';
import { isMoving, MOVING_KINDS } from '../model/moving';
import { isCrusher, isWind, OBSTACLE_KINDS } from '../model/obstacles';
import { copyElements, isTrigger, TRIGGER_KINDS, withTheirWires } from '../model/logic';
import { withPictures } from '../commands/photos';
import { isTrace } from '../model/photos';
import { isZone, ZONE_KINDS } from '../model/zones';
import { isArc, isMarkup, isRoute, markupStart, ROUTE_KINDS } from '../model/markup';
import { canRound, isSound, withMovedPoints, withoutPoints, withRounded, type PointedElement } from '../model/points';
import { GROUND_KINDS, GROUND_LABELS, kindsFor, PLATFORM_KINDS, type GroundKind } from '../model/surfaces';
import { elementBounds, elementCentre, isBlock, isShape, translateElement } from '../model/terrain';
import type { LevelElement, Picture, Rect, Room, RouteKind, ShapeElement } from '../model/types';
import type { CanvasView } from '../view/canvasView';
import type { Editor } from './editor';

/** Editing actions inside an open level. They act on the selected terrain. */

const NUDGE: Record<string, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

/** The room whose level is open (committed document), or null. */
function openRoom(editor: Editor): Room | null {
  return editor.levelRoomId === null ? null : (editor.index.room(editor.levelRoomId) ?? null);
}

/** Runs an action on the open level's terrain. Returns false if it is not one of these actions. */
export function runLevelAction(id: ActionId, editor: Editor, view: CanvasView | null, repeat: boolean): boolean {
  const room = openRoom(editor);
  if (!room) return false;
  const selected = editor.elementSelection;
  const sheetId = editor.activeSheetId;
  const busy = view?.tool.active ?? false;
  // These tools take the keys 1 to 6 for what they draw, whatever is selected.
  const drawsGround = view?.toolId === 'block' || view?.toolId === 'platform';
  switch (id) {
    case 'edit.delete':
      if (!busy && editor.selectedBeat) deleteBeat(editor);
      else if (!busy && editor.pointSelection.size > 0) deletePoints(editor);
      else if (!busy) deleteTerrain(editor);
      return true;
    case 'edit.selectAll':
      if (!busy) editor.setElementSelection(editor.levelIndex.pickable);
      return true;
    case 'edit.duplicate':
      if (!busy) placeTerrain(editor, selectedToCopy(editor), 1, 'Duplicate');
      return true;
    case 'grid.toggleSnap':
      // Inside a level this key chooses how terrain is drawn; the map keeps its own snapping.
      if (!busy) editor.freehand = !editor.freehand;
      return true;
    case 'terrain.flip':
      flip(editor, view);
      return true;
    case 'ground.type1':
    case 'ground.type2':
    case 'ground.type3':
    case 'ground.type4':
    case 'ground.type5':
    case 'ground.type6':
    case 'ground.type7':
      if (view?.toolId === 'moving') {
        // 5 to 7 stand for nothing here.
        editor.movingKind = MOVING_KINDS[Number(id.slice(-1)) - 1] ?? editor.movingKind;
        view.refreshGesture();
      } else if (view?.toolId === 'obstacle') {
        editor.obstacleKind = OBSTACLE_KINDS[Number(id.slice(-1)) - 1] ?? editor.obstacleKind;
        view.refreshGesture();
      } else if (view?.toolId === 'logic' || (!busy && !drawsGround && view?.toolId !== 'route' && onlyTriggers(editor))) {
        const kind = TRIGGER_KINDS[Number(id.slice(-1)) - 1];
        if (kind && view?.toolId === 'logic') editor.triggerKind = kind;
        else if (kind) editor.dispatch(setTriggerKind(editor.doc, sheetId, room.id, selected, kind));
      } else if (view?.toolId === 'camera' || (!busy && !drawsGround && view?.toolId !== 'route' && onlyZones(editor))) {
        const kind = ZONE_KINDS[Number(id.slice(-1)) - 1];
        if (kind && view?.toolId === 'camera') editor.zoneKind = kind;
        else if (kind) editor.dispatch(updateZones(editor.doc, sheetId, room.id, selected, { kind }, 'Change camera zone'));
      } else if (view?.toolId === 'route' || (!busy && !drawsGround && selectedTerrain(editor).some(isRoute) && !selectedTerrain(editor).some((e) => kindsFor(e).length > 0))) {
        const kind = ROUTE_KINDS[Number(id.slice(-1)) - 1];
        if (kind && view?.toolId === 'route') editor.routeKind = kind;
        else if (kind) setRouteKind(editor, kind);
      } else pickGround(editor, view, GROUND_KINDS[Number(id.slice(-1)) - 1]!);
      return true;
  }
  if (!id.startsWith('nudge')) return false;
  if (busy || selected.size === 0) return true;
  const [ux, uy] = NUDGE[id.split('.')[1]!]!;
  const { settings } = editor.doc;
  // Arrow: one tile. Shift+Arrow: one cell of the map.
  // A photo being lined up goes a quarter as far.
  const fine = selectedTerrain(editor).every(isTrace) ? 4 : 1;
  const step = (id.startsWith('nudgeCell') ? settings.grid.cellSize : tileSize(settings)) / fine;
  const shape = editor.selectedPointed;
  if (shape && editor.pointSelection.size > 0) {
    changePoints(editor, withMovedPoints(shape, editor.pointSelection, ux * step, uy * step), 'Nudge point', repeat);
    return true;
  }
  editor.dispatch(moveElements(editor.doc, sheetId, room.id, selected, ux * step, uy * step, 'Nudge'), { merge: repeat });
  return true;
}

/** Whether nothing but camera zones is selected. */
function onlyZones(editor: Editor): boolean {
  const list = selectedTerrain(editor);
  return list.length > 0 && list.every(isZone);
}

/** Whether triggers are selected, with no ground or route that the keys 1 to 6 would change instead. */
function onlyTriggers(editor: Editor): boolean {
  const list = selectedTerrain(editor);
  return list.some(isTrigger) && !list.some((e) => isRoute(e) || kindsFor(e).length > 0);
}

/** 1 to 6: what the Ground or Platform tool draws with; with another tool, the type of the selected ground. */
function pickGround(editor: Editor, view: CanvasView | null, kind: GroundKind): void {
  const room = openRoom(editor);
  if (!room) return;
  const label = GROUND_LABELS[kind].toLowerCase();
  const platform = view?.toolId === 'platform';
  if (view?.toolId === 'block' || platform) {
    if (platform && !PLATFORM_KINDS.includes(kind)) {
      editor.say(`A thin platform can’t be ${label}`);
      editor.dispatch(null);
    } else {
      editor.ground = kind;
      view.refreshGesture();
    }
    return;
  }
  if (view?.tool.active) return;
  const pieces = selectedTerrain(editor).filter((e) => kindsFor(e).length > 0);
  if (!pieces.some((e) => kindsFor(e).includes(kind))) editor.say(pieces.length ? `A thin platform can’t be ${label}` : 'Select some ground to change its type');
  editor.dispatch(setSurface(editor.doc, editor.activeSheetId, room.id, editor.elementSelection, kind));
}

/** Makes the selected routes intended, secret or return ones. */
export function setRouteKind(editor: Editor, kind: RouteKind): void {
  const room = openRoom(editor);
  if (!room) return;
  editor.dispatch(updateMarkup(editor.doc, editor.activeSheetId, room.id, editor.elementSelection, (e) => (e.type === 'route' && e.kind !== kind ? { ...e, kind } : e), 'Change route'));
}

/** Deletes the selected beat. The ones after it count one less. */
export function deleteBeat(editor: Editor): void {
  const room = openRoom(editor);
  const picked = editor.selectedBeat;
  if (!room || !picked) return;
  editor.dispatch(updateMarkup(editor.doc, editor.activeSheetId, room.id, new Set([picked.route.id]), (e) => (e.type === 'route' ? { ...e, beats: e.beats.filter((b) => b.id !== picked.beat.id) } : e), 'Delete beat'));
}

/** Everything selected in the level, in drawing order. */
export function selectedTerrain(editor: Editor): LevelElement[] {
  const room = openRoom(editor);
  if (!room) return [];
  return levelContents(room, editor.activeSheet, tileSize(editor.doc.settings)).filter((e) => editor.elementSelection.has(e.id));
}

/** The same, with the wires that join them to each other, for copying. */
export function selectedToCopy(editor: Editor): LevelElement[] {
  return withTheirWires(editor.levelContents, editor.elementSelection);
}

export function deleteTerrain(editor: Editor, label = 'Delete'): void {
  const room = openRoom(editor);
  if (!room) return;
  const icons = selectedTerrain(editor).filter(isOnMap).length;
  if (icons > 0) editor.say(icons === 1 ? 'Its icon is gone from the map too' : 'Their icons are gone from the map too');
  editor.dispatch(removeElements(editor.doc, editor.activeSheetId, room.id, editor.elementSelection, label));
}

/** Replaces the selected shape, path or arrow, unless that would leave something that does not work. */
function changePoints(editor: Editor, next: PointedElement, label: string, merge = false): boolean {
  const room = openRoom(editor);
  const was = editor.selectedPointed;
  if (!room || !was) return false;
  if (!isSound(next, was)) {
    editor.say(next.type === 'shape' ? 'That would make the shape cross itself' : next.type === 'arc' ? 'A jump needs to go somewhere' : 'The arrow needs a length');
    editor.dispatch(null);
    return false;
  }
  return editor.dispatch(replaceElement(editor.doc, editor.activeSheetId, room.id, next, label), { merge });
}

/** Why points cannot be deleted when too few would be left. */
const NEEDED: Record<PointedElement['type'], string> = {
  shape: 'A shape needs at least three points',
  launchPad: 'A launch pad needs its arrow: press Esc, then Delete, for the whole pad',
  mover: 'A path needs the place it starts: press Esc, then Delete, for the whole thing',
  roller: 'A path needs the place it starts: press Esc, then Delete, for the whole thing',
  drone: 'A path needs the place it starts: press Esc, then Delete, for the whole drone',
  route: 'A route needs both its ends: press Esc, then Delete, for the whole route',
  arc: 'A jump needs all its points: press Esc, then Delete, for the whole jump',
  callout: 'A callout needs both its ends: press Esc, then Delete, for the whole callout',
};

/** Deletes the selected points; a shape keeps at least three, and a path the place it starts. */
export function deletePoints(editor: Editor): void {
  const shape = editor.selectedPointed;
  const at = editor.pointSelection;
  if (!shape || at.size === 0) return;
  const next = withoutPoints(shape, at);
  if (!next) {
    editor.say(NEEDED[shape.type]);
    editor.dispatch(null);
    return;
  }
  changePoints(editor, next, at.size === 1 ? 'Delete point' : 'Delete points');
}

/** Makes the selected points of the selected shape or route (all of them, if none are selected) rounded or sharp. */
export function setRounded(editor: Editor, smooth: boolean): void {
  const shape = editor.selectedPointed;
  if (shape && canRound(shape)) changePoints(editor, withRounded(shape, editor.pointSelection, smooth), smooth ? 'Round points' : 'Sharpen points');
}

/** The selected block as a shape, if exactly one is selected and one ring of points can describe it. */
export function blockAsShape(editor: Editor): ShapeElement | null {
  const [e, ...more] = selectedTerrain(editor);
  if (!e || more.length || !isBlock(e)) return null;
  const points = blockPoints(e);
  if (!points) return null;
  const { rects: _, ...rest } = e;
  return { ...rest, type: 'shape', points };
}

/** Turns the selected block into a shape, so its points can be moved. */
export function editBlockPoints(editor: Editor): void {
  const room = openRoom(editor);
  const next = blockAsShape(editor);
  if (room && next) editor.dispatch(replaceElement(editor.doc, editor.activeSheetId, room.id, next, 'Edit points'));
}

/** F: flips the selected slopes, other shapes and moving things; with the Slope tool, the slope being drawn and the ones after it. */
function flip(editor: Editor, view: CanvasView | null): void {
  if (view?.toolId === 'slope') {
    editor.slopeCeiling = !editor.slopeCeiling;
    view.refreshGesture();
    return;
  }
  if (view?.tool.active) return;
  flipSelected(editor);
}

/** Whether flipping does anything to it. */
export function canFlip(e: LevelElement): boolean {
  return isShape(e) || isMoving(e) || isWind(e) || isCrusher(e) || isArc(e) || isRoute(e);
}

export function flipSelected(editor: Editor): void {
  const room = openRoom(editor);
  if (!room) return;
  if (!selectedTerrain(editor).some(canFlip)) {
    editor.say('Select a slope, a shape, a route or something that moves to flip');
    editor.dispatch(null);
    return;
  }
  editor.dispatch(flipShapes(editor.doc, editor.activeSheetId, room.id, editor.elementSelection));
}

/**
 * Adds copies of anything in a level to the open level as one undo step and selects
 * them. They land where the originals are in their own level, moved by `step`
 * tiles (0 = in place, for the first paste after a cut), and are brought
 * inside the room if that spot is outside it.
 */
export function placeTerrain(editor: Editor, source: readonly LevelElement[], step: number, label: string, pictures: readonly Picture[] = []): boolean {
  const room = openRoom(editor);
  const bounds = anchorBounds(source, playerHeight(editor.doc.settings));
  const box = room && roomBounds(room);
  if (!room || !bounds || !box) return false;
  const tile = tileSize(editor.doc.settings);
  const origin = levelOrigin(room);
  const dx = fitInside(bounds.x + step * tile, bounds.width, box.x - origin.x, box.width, tile) - bounds.x;
  const dy = fitInside(bounds.y + step * tile, bounds.height, box.y - origin.y, box.height, tile) - bounds.y;
  const copies = copyElements(source.map((e) => translateElement(e, dx, dy)));
  if (!editor.dispatch(withPictures(editor.doc, pictures, label, (doc) => addElements(doc, editor.activeSheetId, room.id, copies, label)))) return false;
  editor.setElementSelection(copies.map((e) => e.id));
  return true;
}

/** What of some copies is kept inside a room. Routes and jumps may run out of it, so only where they start is, and camera zones and photos may be larger than it. */
export function anchorBounds(source: readonly LevelElement[], player: number): Rect | null {
  return unionRects(source.map((e) => (isMarkup(e) ? { ...markupStart(e), width: 0, height: 0 } : isZone(e) || isTrace(e) ? { ...elementCentre(e)!, width: 0, height: 0 } : elementBounds(e, player))).filter((b): b is Rect => b !== null));
}

/** Moves a span by whole tiles until it is inside another, or starts with it if it is too long. No further than needed if `tile` is 0. */
export function fitInside(at: number, size: number, from: number, length: number, tile: number): number {
  const steps = (v: number) => (tile > 0 ? Math.ceil(v / tile - EPS) * tile : v);
  const over = at + size - (from + length);
  if (over > EPS) at -= steps(over);
  if (at < from - EPS) at += steps(from - at);
  return at;
}
