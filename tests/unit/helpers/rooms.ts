import { createDoor } from '../../../src/commands/doors';
import { SheetIndex } from '../../../src/editor/sheetIndex';
import { syncDoors } from '../../../src/geometry/doors';
import { openingsOf } from '../../../src/geometry/openings';
import { levelContents } from '../../../src/model/levelContents';
import { createProject } from '../../../src/model/project';
import { createRoom } from '../../../src/model/rooms';
import type { Door, LevelElement, Project, Room, Sheet, Side } from '../../../src/model/types';
import type { Controls } from '../../../src/play/character';
import { PlaySession } from '../../../src/play/session';
import { setUpPlay, type RoomOnMap } from '../../../src/play/setup';
import { TILE } from './play';

/** Worlds of a few rooms, and goes that lead through them, in tiles. */

export interface RoomSpec {
  /** Left, top, width and height on the map. */
  at: readonly [number, number, number, number];
  /** What is in its level, from its top-left corner; none for a room without a level. */
  has?: LevelElement[];
}

/** A door in a wall of a room: where it starts along the wall, and how long it is. */
export interface DoorSpec extends Partial<Pick<Door, 'type' | 'requirementId' | 'direction' | 'id'>> {
  room: string;
  side: Side;
  from: number;
  long: number;
}

export function worldOf(rooms: Record<string, RoomSpec>, doors: readonly DoorSpec[], base: Project = createProject()): Project {
  const sheet = base.sheets[0]!;
  const made = new Map(
    Object.entries(rooms).map(([name, { at: [x, y, width, height], has }]): [string, Room] => {
      const room = createRoom({ x: x * TILE, y: y * TILE, width: width * TILE, height: height * TILE }, sheet.layers[0]!.id, name);
      return [name, { ...room, id: name, level: has ? { x: x * TILE, y: y * TILE, elements: has } : null }];
    }),
  );
  const next: Sheet = {
    ...sheet,
    rooms: [...made.values()],
    doors: doors.map(({ room, side, from, long, ...more }) => {
      const r = made.get(room)!;
      return { ...createDoor({ layerId: sheet.layers[0]!.id, roomId: r.id, partId: r.parts[0]!.id, side, offset: from * TILE, width: long * TILE }), ...more } as Door;
    }),
  };
  return { ...base, sheets: [{ ...next, doors: syncDoors(null, next, 'stay') ?? next.doors }] };
}

/** One go, started in a room. */
export class Go {
  readonly s: PlaySession;
  /** Rooms that were worked out, in turn. */
  readonly loaded: string[] = [];
  private now = 0;

  constructor(readonly doc: Project, room: string, private readonly frame = 10) {
    const sheet = doc.sheets[0]!;
    const index = new SheetIndex().sync(sheet);
    const find = (id: string): RoomOnMap | null => {
      const r = index.room(id);
      return r ? { room: r, contents: levelContents(r, sheet, TILE), openings: openingsOf(id, index.doorsOfRoom(id)) } : null;
    };
    const start = find(room)!;
    const setup = setUpPlay(start.room, start.contents, doc, start.openings, new Set(), find)!;
    const { load } = setup.rooms!;
    setup.rooms!.load = (id) => {
      this.loaded.push(id);
      return load(id);
    };
    this.s = new PlaySession(setup);
    this.s.advance(0);
  }

  get in(): string {
    return this.s.room.id;
  }

  get c() {
    return this.s.character;
  }

  /** Where the feet are on the map. */
  get onMap(): { x: number; y: number } {
    const { origin } = this.s.room;
    return { x: this.c.x + origin.x, y: this.c.y + origin.y };
  }

  /** Holds something for a time, or until something is so. Returns whether that happened. */
  hold(controls: Partial<Controls>, seconds = 0.1, until?: () => boolean): boolean {
    this.s.control(this.now, { move: 0, run: false, jump: false, down: false, dash: false, grab: false, up: false, upJumps: false, use: false, tilt: 0, ...controls });
    for (const end = this.now + seconds * 1000; this.now < end - 1e-6; ) {
      this.s.advance((this.now += this.frame));
      if (until?.()) return true;
    }
    return !until;
  }

  /** Goes on until it is in a room and can move again. */
  into(room: string, controls: Partial<Controls>, seconds = 5): boolean {
    return this.hold(controls, seconds, () => this.in === room && this.s.frame().fade === 0);
  }
}
