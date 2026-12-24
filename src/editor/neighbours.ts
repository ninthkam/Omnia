import { openingsOf } from '../geometry/openings';
import { rectContains } from '../geometry/rect';
import { roomRects } from '../geometry/levelTerrain';
import type { MeasureText } from '../model/items';
import { levelContents } from '../model/levelContents';
import { playerHeight, tileSize } from '../model/levels';
import type { Id, LevelElement, ProjectSettings, Room, Sheet, Vec } from '../model/types';
import { LevelIndex } from './levelIndex';
import type { SheetIndex } from './sheetIndex';

/** The level of a room next door, as the neighbour view shows it. */
export interface NeighbourLevel {
  room: Room;
  contents: readonly LevelElement[];
  terrain: LevelIndex;
}

/** The rooms that doors lead to from a room (or into it from), each once. Rooms on hidden layers are left out. */
export function joinedRooms(index: SheetIndex, roomId: Id): Room[] {
  const ids = new Set(openingsOf(roomId, index.doorsOfRoom(roomId)).filter((o) => o.onWall).map((o) => o.toRoomId));
  return [...ids].flatMap((id) => {
    const room = id === null || id === roomId || !index.isVisible(id) ? undefined : index.room(id);
    return room ? [room] : [];
  });
}

/** Whether a point on the map is in a room. */
export function inRoom(room: Room, p: Vec): boolean {
  return roomRects(room.parts, { x: 0, y: 0 }).some((r) => rectContains(r, p));
}

/** Keeps the levels next door ready to draw, so only what changed is looked at again. */
export class NeighbourLevels {
  private kept = new Map<Id, LevelIndex>();

  of(index: SheetIndex, sheet: Pick<Sheet, 'icons' | 'layers'>, settings: ProjectSettings, roomId: Id, measure?: MeasureText): NeighbourLevel[] {
    const rooms = joinedRooms(index, roomId);
    const ids = new Set(rooms.map((r) => r.id));
    for (const id of [...this.kept.keys()]) if (!ids.has(id)) this.kept.delete(id);
    return rooms.map((room) => {
      let terrain = this.kept.get(room.id);
      if (!terrain) this.kept.set(room.id, (terrain = new LevelIndex()));
      const contents = levelContents(room, sheet, tileSize(settings));
      return { room, contents, terrain: terrain.sync(contents, playerHeight(settings), measure) };
    });
  }

  clear(): void {
    this.kept.clear();
  }
}
