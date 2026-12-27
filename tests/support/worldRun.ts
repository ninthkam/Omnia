import type { Project } from '../../src/model/types';
import type { Character } from '../../src/play/character';
import type { PlaySession } from '../../src/play/session';
import type { Step } from './sampleRun';

/**
 * Walks through the whole Surface sheet of the sample world, from Lantern
 * Gate to the way back up through the Dash gate, and visits all 19 rooms. The
 * levels are in `src/samples/worldLevels.ts`; places here are in tiles, as
 * they are there.
 */

/** Goes to a place, and in the air slows down in time to come down there. */
const steer = (c: Character, x: number) => {
  const left = x - (c.grounded ? c.x : c.x + (c.vx * Math.abs(c.vx)) / 72);
  return { move: Math.abs(left) > 0.12 ? Math.sign(left) : 0, run: Math.abs(x - c.x) > 2.5 };
};

/** Walks along the ground to a place. */
const walk = (x: number): Step => ({ name: `walk to ${x}`, hold: (c) => steer(c, x), until: (c) => c.grounded && Math.abs(c.x - x) < 0.3 && Math.abs(c.vx) < 2 });
/** Jumps, or drops, onto a place. */
const hop = (x: number, y: number): Step => ({
  name: `hop to ${x}, ${y}`,
  hold: (c) => ({ ...steer(c, x), jump: c.grounded ? !c.jumpHeld && (y < c.y - 0.2 || (y < c.y + 0.6 && Math.abs(x - c.x) > 2.5)) : c.vy < 0 }),
  until: (c) => c.grounded && Math.abs(c.y - y) < 0.2 && Math.abs(c.x - x) < 0.6 && Math.abs(c.vx) < 2,
});
/** Lets itself down to a place, off a ledge or through a thin platform. */
const drop = (x: number, y: number): Step => ({
  name: `drop to ${x}, ${y}`,
  hold: (c) => ({ ...steer(c, x), down: c.y < y - 1 && Math.abs(x - c.x) < 0.5 }),
  until: (c) => c.grounded && Math.abs(c.y - y) < 0.2 && Math.abs(c.x - x) < 0.6 && Math.abs(c.vx) < 2,
});
/** Climbs a wall it can jump to, up to its top. */
const climb = (way: 1 | -1, top: number): Step => ({
  name: `climb up to ${top}`,
  hold: (c) => ({ move: way, grab: true, up: true, jump: c.hold === 0 && (c.grounded ? !c.jumpHeld : c.vy < 0) }),
  until: (c) => c.grounded && Math.abs(c.y - top) < 0.1,
});
const act = (name: string, hold: Step['hold'], until: Step['until']): Step => ({ name, hold, until });

export function worldRun(doc: Project): readonly Step[] {
  const { rooms } = doc.sheets[0]!;
  const id = (name: string) => rooms.find((r) => r.name === name)!.id;
  const need = (name: string) => doc.requirements.find((r) => r.name === name)!.id;
  const inside = (room: string) => (_: Character, s: PlaySession) => s.room.id === id(room) && s.frame().fade === 0;
  /** Runs, falls or jumps through a door. */
  const go = (room: string, move: number): Step => act(`into ${room}`, { move, run: true }, inside(room));
  const fall = (room: string, x: number): Step => act(`down into ${room}`, (c) => ({ ...steer(c, x), down: true }), inside(room));
  const up = (room: string, x: number): Step => act(`up into ${room}`, (c, s) => (s.frame().fade > 0 ? {} : { ...steer(c, x), jump: c.grounded ? !c.jumpHeld : true }), inside(room));
  const take = (name: string, x: number): Step => act(`take ${name}`, (c) => steer(c, x), (_, s) => s.has(need(name)));

  return [
    // Up to the hermit and back.
    walk(13), hop(13.5, 9), hop(17, 6), hop(17.5, 3), up("Hermit's Nook", 18),
    hop(9.5, 13), walk(16), walk(9), fall('Lantern Gate', 6),
    // To the bottom of Forge Heart.
    drop(18, 12), walk(21), hop(23.5, 10), hop(29, 8), go('Moss Corridor', 1),
    walk(5.8), walk(32), walk(34), hop(36, 6), hop(38.5, 4), go('Fern Shaft', 1),
    drop(6.8, 35.5), drop(3.5, 38.5), drop(8, 41.5), drop(3.5, 45), fall('Ash Gate', 6),
    act('land', (c) => steer(c, 8.5), (c) => c.grounded && c.y > 9.9), drop(14.5, 13), hop(17, 10.5), hop(21, 8), go('Cinder Run', 1),
    walk(8.5), hop(14, 8), walk(32), hop(37.5, 8), walk(42), hop(44, 6), hop(46, 4), go('Forge Heart', 1),
    drop(8, 20), hop(13.5, 20), take('Wall Climb', 17),
    // Back up the wall, and through the cracked floor to the Slag Warden.
    walk(13.4), hop(8.5, 20), walk(6.7), climb(-1, 8), go('Cinder Run', -1),
    drop(42, 8), walk(37.5), hop(31.5, 8), walk(28.2), climb(-1, 2), walk(24.6), act('drop through the floor', (c) => steer(c, 22), inside('Slag Pit')),
    act('land', (c) => steer(c, 9), (c) => c.grounded && c.y > 9.9), drop(11.5, 13), walk(16), walk(10.5), hop(9, 10), hop(5.5, 7), hop(6.5, 3.5), up('Cinder Run', 6),
    // Back to Moss Corridor, and through the floor there to the Red Key.
    walk(18.5), walk(14.2), hop(8.5, 8), hop(4, 6), hop(2, 4), go('Ash Gate', -1),
    hop(17, 10.5), walk(15.6), hop(9, 10), hop(5.5, 7), hop(6.5, 3.5), up('Fern Shaft', 6),
    hop(3.5, 45), hop(8, 41.5), hop(3.5, 38.5), hop(7.5, 35.5), hop(2, 32), go('Moss Corridor', -1),
    drop(34, 8), walk(20.2), climb(-1, 2), walk(16.6), act('drop through the floor', (c) => steer(c, 14), inside('Root Cellar')),
    act('land', (c) => steer(c, 3), (c) => c.grounded), drop(5.5, 13), hop(13.5, 13), take('Red Key', 28),
    walk(12.8), fall('Smoke Spire', 10), act('land', {}, (c) => c.grounded), drop(10, 22), walk(20), walk(9),
    hop(6.5, 19), hop(2.5, 16), hop(6.5, 13), hop(2.5, 10), hop(6.5, 7), hop(2.5, 3.5), up('Root Cellar', 2),
    hop(6.5, 13), hop(2.5, 10), hop(6, 7), hop(6, 3.5), up('Moss Corridor', 6),
    // Up Fern Shaft, and through the door the key opens.
    walk(17.5), walk(34), hop(36, 6), hop(38.5, 4), go('Fern Shaft', 1),
    walk(3), climb(1, 20), hop(8, 17), hop(4, 14), hop(6, 11), hop(5, 7.5), hop(9, 4), go('Canopy Walk', 1),
    walk(9.2), hop(16, 6), walk(20.2), hop(27, 6), walk(31), hop(33, 4), go('Tide Hall', 1),
    walk(7), fall('Reliquary', 10), act('land', (c) => steer(c, 11), (c) => c.grounded), drop(12.7, 13), walk(15.4), fall('Drip Gallery', 17),
    act('land', (c) => steer(c, 6), (c) => c.grounded), drop(3, 14), walk(7), hop(9, 11), hop(16, 9), hop(9.5, 11), hop(6, 8), hop(9, 5), hop(6, 2.5), up('Reliquary', 6),
    hop(21, 13), walk(23.2), hop(26, 10.5), hop(30, 8), go('Bellows Stair', 1),
    // Down to the gate, which is still shut, and back up to the nave.
    act('fall to the bottom', (c) => ({ ...steer(c, 6), down: c.y < 47 }), (c) => c.grounded && c.y > 47.9),
    act('the gate holds', { down: true }, (c, s) => c.grounded && s.ticks % 60 === 0),
    hop(3.5, 45), hop(8.5, 41.5), hop(3.5, 38), hop(8.5, 34.5), hop(3.5, 31), hop(6, 27.5), hop(9.5, 24), go('Flooded Nave', 1),
    // Through the stacks to the Dash.
    act('down the shaft', (c) => ({ ...steer(c, 7.5), down: true }), inside('Archive Stacks')),
    act('land', (c) => steer(c, 5), (c) => c.grounded), drop(5, 6), drop(10, 9), drop(6, 12), drop(9, 15), walk(12.4), hop(17.5, 12), go('Sunken Vault', 1),
    walk(8), hop(12.25, 11), take('Dash', 12.25), drop(14.6, 12), act('dash through the cracked wall', { move: 1, dash: true }, (c) => c.x > 17.8), walk(15),
    // Up to the nave, across its pool and round again.
    hop(12.25, 11), hop(9.5, 9), hop(6, 6), hop(6, 3), up('Flooded Nave', 6),
    hop(33, 14), walk(36), walk(33), hop(26, 14), walk(24.8), hop(21.5, 10.5), hop(15.5, 11),
    act('into the pool', { down: true }, (c) => c.under), act('swim out', (c, s) => ({ move: -1, up: true, jump: c.x < 12.2 && s.ticks % 20 < 10 }), (c) => c.grounded && c.y < 14.1), walk(9.5), act('down the shaft', (c) => ({ ...steer(c, 7.5), down: true }), inside('Archive Stacks')),
    act('land', (c) => steer(c, 5), (c) => c.grounded), drop(5, 6), drop(10, 9), drop(6, 12), drop(9, 15), drop(5, 18), drop(6.8, 21), fall('Kiln', 10),
    // Out through the one-way door, and up through the gate the Dash opens.
    act('land', (c) => steer(c, 9), (c) => c.grounded), drop(7.5, 8), go('Forge Heart', -1),
    walk(12.8), hop(8.5, 20), walk(6.7), climb(-1, 8), hop(9.5, 5.5), hop(13.5, 2.5), up('Bellows Stair', 14),
    hop(3.5, 45),
  ];
}
