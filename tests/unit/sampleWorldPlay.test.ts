import { describe, expect, it } from 'vitest';
import type { BlockElement, ItemElement, PlatformElement } from '../../src/model/types';
import { createSampleWorld } from '../../src/samples/sampleWorld';
import { serializeProject } from '../../src/storage/serialize';
import { CourseRunner, steer } from '../support/sampleRun';
import { worldRun } from '../support/worldRun';
import { Go } from './helpers/rooms';

const doc = createSampleWorld();
const { rooms } = doc.sheets[0]!;
const idOf = (name: string) => rooms.find((r) => r.name === name)!.id;
const nameOf = (id: string) => rooms.find((r) => r.id === id)!.name;

describe('walking through the sample world', () => {
  it('goes through all 19 rooms without dying, and changes nothing in the world', () => {
    const before = serializeProject(doc);
    const go = new Go(doc, idOf('Lantern Gate'));
    const runner = steer(go.s, new CourseRunner(worldRun(doc)));
    for (let i = 0; i < 6000 && !runner.done && !runner.failed; i++) go.hold({}, 0.1);
    expect(runner.failed && `${nameOf(go.in)}: ${runner.failed}`, runner.failed ?? '').toBeNull();
    expect(runner.done).toBe(true);
    expect(go.in).toBe(idOf('Bellows Stair'));
    expect(go.s.deaths).toBe(0);
    expect([...go.s.trails.finish().keys()].map(nameOf).sort()).toEqual(rooms.map((r) => r.name).sort());
    expect(serializeProject(doc)).toBe(before);
  });

  const climb = doc.requirements.find((r) => r.name === 'Wall Climb')!.id;
  const dash = doc.requirements.find((r) => r.name === 'Dash')!.id;
  const key = doc.requirements.find((r) => r.name === 'Red Key')!.id;
  /** The same world for a player who has some of it already. */
  const having = (...ids: string[]) => ({ ...doc, play: { ...doc.play, lacks: doc.play.lacks.filter((id) => !ids.includes(id)) } });
  const doorOf = (from: string, to: string) => doc.sheets[0]!.doors.find((d) => d.roomId === idOf(from) && d.toRoomId === idOf(to))!.id;
  const passes = (world: typeof doc, from: string, to: string) => new Go(world, idOf(from)).s.frame().doors.get(doorOf(from, to))!.passes;

  it('a new player has none of the keys and abilities, and each opens its own door', () => {
    expect([...doc.play.lacks].sort()).toEqual([climb, dash, key].sort());
    for (const [from, to, id] of [['Fern Shaft', 'Canopy Walk', climb], ['Canopy Walk', 'Tide Hall', key], ['Bellows Stair', 'Forge Heart', dash]] as const) {
      expect(passes(doc, from, to), `${to} without`).toBe(false);
      expect(passes(having(...[climb, dash, key].filter((k) => k !== id)), from, to), `${to} with the others`).toBe(false);
      expect(passes(having(id), from, to), `${to} with it`).toBe(true);
    }
    const { can } = new Go(doc, idOf('Lantern Gate')).s;
    expect([can.canClimb, can.canWallJump, can.canDash]).toEqual([false, false, false]);
  });

  /** Whether a floor breaks under a player who runs and jumps about above it, from everywhere and each way. */
  const breaks = (world: typeof doc, room: string, below: string): boolean => {
    const door = doorOf(room, below);
    const long = rooms.find((r) => r.name === room)!.parts[0]!.width / 8;
    for (let x = 0.5; x < long; x += 0.5) {
      for (const move of [-1, 1]) {
        for (const wait of [0.01, 0.15, 0.3]) {
          const go = new Go(world, idOf(room));
          go.s.place({ x, y: 4 });
          go.hold({ move, run: true }, wait);
          for (let n = 0; n < 3; n++) {
            go.hold({ move, run: true, jump: true }, 0.7);
            go.hold({ move, run: true }, 0.05);
          }
          if (go.in === idOf(below) || (go.in === idOf(room) && go.s.frame().doors.get(door)!.passes)) return true;
        }
      }
    }
    return false;
  };

  it('no jump breaks the cracked floors without Wall Climb', () => {
    const [character] = doc.characters;
    for (const [room, below] of [['Moss Corridor', 'Root Cellar'], ['Cinder Run', 'Slag Pit']] as const) {
      expect(breaks(doc, room, below), room).toBe(false);
      // Ground that breaks a little sooner would let them through, so this does look everywhere it should.
      expect(breaks({ ...doc, characters: [{ ...character!, breakHeight: 4 }] }, room, below), room).toBe(true);
    }
  });

  it('wandering about without anything never leads past a locked way', () => {
    const open = ['Lantern Gate', "Hermit's Nook", 'Moss Corridor', 'Fern Shaft', 'Ash Gate', 'Cinder Run', 'Forge Heart'].map(idOf);
    let moves = 0;
    for (let seed = 1; seed <= 40; seed++) {
      let state = seed * 7919;
      const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
      const go = new Go(doc, open[seed % open.length]!, 25);
      for (let i = 0; i < 120; i++) {
        const was = go.in;
        go.hold({ move: Math.round(random() * 2 - 1), run: random() < 0.6, jump: random() < 0.6, down: random() < 0.2, grab: random() < 0.3, up: random() < 0.3, dash: random() < 0.2 }, 0.1 + random() * 0.6);
        if (go.s.has(climb)) break;
        expect(open, `seed ${seed}: ${nameOf(go.in)}`).toContain(go.in);
        if (go.in !== was) moves++;
      }
    }
    expect(moves).toBeGreaterThan(20);
  });

  it('every room can be played by itself, and nothing in it is outside', () => {
    for (const room of rooms) {
      const go = new Go(doc, room.id);
      go.hold({}, 2);
      expect(go.s.deaths, room.name).toBe(0);
      const width = Math.max(...room.parts.map((p) => p.x + p.width)) - room.level!.x;
      const height = Math.max(...room.parts.map((p) => p.y + p.height)) - room.level!.y;
      for (const e of room.level!.elements as (BlockElement | PlatformElement | ItemElement)[]) {
        const boxes = e.type === 'block' ? e.rects : e.type === 'platform' ? [{ x: e.x, y: e.y, width: e.width, height: 0 }] : e.type === 'item' ? [{ x: e.x, y: e.y, width: 0, height: 0 }] : [];
        for (const b of boxes) expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height, `${room.name}: at ${b.x / 8}, ${b.y / 8}`).toBe(true);
      }
    }
  });
});
