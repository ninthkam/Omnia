import { levelOrigin } from '../model/levels';
import type { LevelElement, Room } from '../model/types';
import type { Builder } from './builder';

/**
 * The levels of the sample world's Surface sheet, one for each room, short
 * and mostly easy. Sizes are in tiles from the top-left corner of the room; a
 * door is 4 tiles long, and a jump goes 4 up. `tests/support/worldRun.ts`
 * walks through all of them, so change that along with them. What also has an
 * icon on the map is not in here: it is that icon, and `sampleWorld.ts` says
 * where it is in the level.
 *
 * The way through: Wall Climb is in Forge Heart, at the bottom of a pit that
 * only climbing leads out of. It reaches the ledges over cracked floors, and
 * a drop from there breaks through: in Moss Corridor to the Red Key. It also
 * opens the top of Fern Shaft, and the key the way on to the halls, where
 * Dash is. Dash opens the way back down from Bellows Stair to Forge Heart.
 */

export function worldLevels(b: Builder): Record<string, LevelElement[]> {
  /** Thin platforms as [left, top, width], from the bottom up. */
  const steps = (...list: [number, number, number][]) => list.map(([x, y, width]) => b.platform(x, y, width));
  return {
    'Lantern Gate': [
      b.ground([0, 12, 32, 4], [0, 8, 3, 4], [22, 10, 5, 2], [27, 8, 5, 4]),
      b.figure(9, 12),
      ...steps([12, 9, 3], [16, 6, 3], [16, 3, 3]),
      b.note([9, 9.8], [6.5, 2.5], 'Press Return to play, and walk through the doors. Hold Shift to run.'),
      b.note([17.5, 2], [24.5, 2.5], 'Someone lives up here.'),
    ],
    "Hermit's Nook": [
      b.ground([0, 13, 4, 3], [8, 13, 12, 3]),
      ...steps([13, 9.5, 5]),
      b.item('currency', 15.5, 8.75),
    ],
    'Moss Corridor': [
      b.ground([0, 4, 3, 4], [3, 6, 2, 2], [8, 0, 2, 5], [35, 6, 2, 2], [37, 4, 3, 4]),
      b.special('climbable', [16, 2, 3, 3]),
      b.shape([[23, 8], [25, 7.3, 1], [27, 7, 1], [29, 7.3, 1], [31, 8]]),
      b.note([17.5, 2], [27, 2.5], 'With Wall Climb you can get up here. Drop onto the cracked floor to break it.'),
    ],
    'Fern Shaft': [
      // The way down from the corridor.
      b.ground([0, 32, 3.5, 1.5]),
      ...steps([2, 45, 3], [6.5, 41.5, 3.5], [2, 38.5, 3], [6, 35.5, 3.5]),
      b.special('kill', [9, 47.5, 3, 0.5]),
      // The way up, for those who can climb.
      b.special('climbable', [10.5, 20, 1.5, 11.5]),
      ...steps([6.5, 17, 3], [2.5, 14, 3], [4.5, 11, 3], [3.5, 7.5, 3]),
      b.ground([8, 4, 4, 1.5]),
    ],
    'Canopy Walk': [
      b.ground([0, 4, 4, 4], [4, 6, 6, 2], [15, 6, 6, 2], [26, 6, 6, 2], [32, 4, 4, 4]),
      b.special('kill', [10, 7, 5, 1]),
      b.special('kill', [21, 7, 5, 1]),
    ],
    'Root Cellar': [
      b.ground([0, 13, 8, 3], [12, 13, 20, 3]),
      ...steps([1, 10, 3], [5, 7, 3], [4.5, 3.5, 3]),
      b.shape([[17, 13], [19, 12, 1], [21, 11.6, 1], [23, 12, 1], [25, 13]]),
    ],
    'Smoke Spire': [
      b.ground([0, 22, 24, 2]),
      ...steps([5, 19, 3], [1, 16, 3], [5, 13, 3], [1, 10, 3], [5, 7, 3], [0.5, 3.5, 3]),
    ],
    'Ash Gate': [
      b.ground([0, 13, 10, 3], [13, 13, 11, 3], [15, 10.5, 4, 2.5], [19, 8, 5, 5]),
      b.special('kill', [10, 15, 3, 1]),
      ...steps([7.5, 10, 3], [4, 7, 3], [5, 3.5, 3]),
    ],
    'Cinder Run': [
      b.ground([0, 4, 3, 4], [3, 6, 2, 2], [15, 0, 2, 5], [43, 6, 2, 2], [45, 4, 3, 4]),
      b.special('kill', [10.5, 7.5, 2.5, 0.5]),
      b.special('climbable', [24, 2, 3, 3]),
      b.special('kill', [33, 7.5, 3, 0.5]),
    ],
    'Forge Heart': [
      b.ground([0, 8, 5, 16], [5, 20, 15, 4]),
      b.special('climbable', [5, 8, 1, 12]),
      b.special('kill', [10, 19.5, 2, 0.5]),
      ...steps([8, 5.5, 3], [12.5, 2.5, 3]),
      b.note([6, 14], [13.5, 11.5], 'Take Wall Climb, then hold C beside this wall and go up.'),
    ],
    'Slag Pit': [
      b.ground([0, 13, 24, 3]),
      ...steps([8, 10, 3], [4, 7, 3], [5, 3.5, 3]),
      b.item('currency', 22, 12.25),
    ],
    'Tide Hall': [
      b.ground([0, 12, 8, 12], [12, 12, 3, 12], [15, 20, 11, 4], [26, 12, 6, 12]),
      b.special('water', [15, 12.5, 11, 7.5]),
      ...steps([8, 21, 2], [10, 18, 2], [8, 15, 2], [19, 9.5, 3]),
      b.item('currency', 20.5, 19.25),
    ],
    Reliquary: [
      b.ground([0, 13, 16, 3], [20, 13, 12, 3], [24, 10.5, 4, 2.5], [28, 8, 4, 5]),
      ...steps([5, 10, 3], [9, 7, 3], [9, 3.5, 3]),
      b.item('collectible', 22, 12.25, 'Relic'),
    ],
    'Drip Gallery': [
      b.ground([0, 14, 11, 2]),
      b.special('water', [11, 14.3, 9, 1.7]),
      ...steps([8, 11, 3], [4.5, 8, 3], [8, 5, 3], [4.5, 2.5, 3], [15, 9, 4]),
    ],
    'Bellows Stair': [
      b.ground([0, 4, 4, 1.5], [0, 24, 4, 1.5], [8, 24, 4, 1.5]),
      ...steps([4.5, 21, 3], [8, 18, 3], [4, 14.5, 3], [8, 11, 3], [5, 7.5, 3]),
      // The way down to the gate, and back up from it.
      ...steps([2, 45, 3], [7, 41.5, 3], [2, 38, 3], [7, 34.5, 3], [2, 31, 3], [5, 27.5, 3]),
      b.note([6, 47], [6, 43.2], 'Dash opens this gate.'),
    ],
    'Flooded Nave': [
      b.ground([0, 8, 4, 12], [8, 14, 3, 6], [11, 18, 13, 2], [24, 14, 4, 6], [32, 14, 8, 6]),
      b.special('water', [11, 14.5, 13, 3.5]),
      ...steps([4, 17, 2], [5, 11, 2.5], [30, 17, 2], [14, 11, 3], [20, 10.5, 3]),
    ],
    'Archive Stacks': [
      b.ground([0, 21, 8, 3], [12, 21, 12, 3], [16, 12, 8, 1.5]),
      ...steps([2, 18, 4], [8, 15, 5], [3, 12, 4], [9, 9, 4], [4, 6, 4], [4, 3, 3]),
    ],
    'Sunken Vault': [
      b.ground([0, 12, 20, 4], [11, 11, 2.5, 1], [16.5, 0, 1, 9]),
      b.special('breakable', [16.5, 9, 1, 3]),
      ...steps([8, 9, 3], [4, 6, 3], [5, 3, 3]),
      b.item('currency', 19, 11.25),
      b.note([17, 10], [12.5, 4.5], 'Dash (X) through cracked ground.'),
    ],
    Kiln: [
      b.ground([0, 8, 20, 4]),
      ...steps([13, 5.5, 3], [8.5, 2.5, 3]),
    ],
  };
}

/** Puts a level into each room that has one. */
export function withLevels(rooms: readonly Room[], levels: Record<string, LevelElement[]>): Room[] {
  return rooms.map((r) => (levels[r.name] ? { ...r, level: { ...levelOrigin(r), elements: levels[r.name]! } } : r));
}
