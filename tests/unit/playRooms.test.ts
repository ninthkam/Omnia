import { describe, expect, it } from 'vitest';
import { setAbility, setCharacterNumber, setFallDamage, setPlayerHas } from '../../src/commands/characters';
import type { Command } from '../../src/commands/command';
import { addRequirement, createRequirement } from '../../src/commands/doors';
import { currentCharacter } from '../../src/model/characters';
import { createProject } from '../../src/model/project';
import type { AbilityId, IconKind, ItemElement, LevelElement, Project } from '../../src/model/types';
import { deepest } from '../../src/play/body';
import { TICK } from '../../src/play/character';
import { CROSSING } from '../../src/play/session';
import { openingNow } from '../../src/render/openings';
import { wordsNow } from '../../src/render/play';
import { serializeProject } from '../../src/storage/serialize';
import { BODY, box, chaser, drone, mine, mover, roller, shape, TILE, trapDoor, trigger, turret, wire } from './helpers/play';
import { Go, worldOf, type DoorSpec, type RoomSpec } from './helpers/rooms';

let n = 0;
const item = (kind: IconKind, x: number, y: number, more: Partial<ItemElement> = {}): ItemElement => ({ id: `i${++n}`, type: 'item', kind, x: x * TILE, y: y * TILE, size: TILE, label: '', givesRequirementId: null, requirementId: null, ...more });
const figure = (x: number, y: number): LevelElement => ({ id: `f${++n}`, type: 'figure', x: x * TILE, y: y * TILE }) as unknown as LevelElement;
const RIGHT = { move: 1, run: true };
const LEFT = { move: -1, run: true };

const red = createRequirement('Red Key', '#f00', 'key');
const boots = createRequirement('Jump Boots', '#0f0', 'ability');
const apply = (d: Project, ...make: ((d: Project) => unknown)[]) => make.reduce((d, m) => (m(d) as Command | null)?.apply(d) ?? d, d);
const base = apply(createProject(), (d) => addRequirement(d, red), (d) => addRequirement(d, boots));
const withMoves = (d: Project, ...ids: AbilityId[]) => apply(d, ...ids.map((id) => (p: Project) => setAbility(p, currentCharacter(p).id, id, { on: true, requirementId: null })));
const without = (d: Project, id: string) => apply(d, (p) => setPlayerHas(p, id, false));

/** A hall with a garden on its right, and a door between them at floor level. */
const beside = (hall: LevelElement[] = [], garden: LevelElement[] | undefined = [], door: Partial<DoorSpec> = {}, doc = base, more: Record<string, RoomSpec> = {}, doors: DoorSpec[] = []) =>
  worldOf({ hall: { at: [0, 0, 60, 20], has: [figure(50, 20), ...hall] }, garden: { at: [60, 0, 40, 20], ...(garden && { has: garden }) }, ...more }, [{ id: 'door', room: 'hall', side: 'e', from: 16, long: 4, ...door }, ...doors], doc);
/** A tower with a cellar under it and a loft over it. */
const above = (parts: { tower?: LevelElement[]; cellar?: LevelElement[]; loft?: LevelElement[] } = {}, doc = base, door: Partial<DoorSpec> = {}) =>
  worldOf(
    { tower: { at: [10, 20, 30, 20], has: [figure(5, 20), ...(parts.tower ?? [])] }, cellar: { at: [0, 40, 60, 16], has: parts.cellar ?? [] }, loft: { at: [20, 0, 40, 20], has: parts.loft ?? [] } },
    [{ id: 'floor', room: 'tower', side: 's', from: 14, long: 4, ...door }, { id: 'ceiling', room: 'tower', side: 'n', from: 14, long: 4 }],
    doc,
  );

const names = { requirement: () => 'Red Key', room: (id: string) => id, moves: () => [] };
/** What is said now, given how its doors are on the map. */
const said = (go: Go) => {
  const f = go.s.frame();
  const exit = f.exit;
  const door = go.doc.sheets[0]!.doors.find((d) => d.id === exit?.id);
  const openings = door ? [{ door, onWall: true, side: exit!.side, direction: exit!.inOnly ? 'in' : 'out', toRoomId: exit!.leads, seg: {} }] : [];
  return wordsNow({ frame: f, openings: openings as never, names }).at(-1) ?? null;
};
const state = (go: Go, id = 'door') => go.s.frame().doors.get(id)!;

describe('going through a door', () => {
  it('in a wall comes out at the same place on the map, as fast as before, after a third of a second', () => {
    const go = new Go(beside(), 'hall');
    expect(go.hold(RIGHT, 5, () => go.s.frame().fade > 0)).toBe(true);
    const at = go.onMap;
    const { vx } = go.c;
    const { ticks } = go.s;
    expect(at.x).toBeCloseTo(60, 0);
    expect(go.in).toBe('hall');
    expect(go.into('garden', RIGHT)).toBe(true);
    expect((go.s.ticks - ticks) * TICK).toBeCloseTo(CROSSING * TICK, 1);
    expect(CROSSING * TICK).toBeCloseTo(1 / 3, 5);
    expect(go.c.vx).toBeCloseTo(vx, 0);
    expect(go.c.y).toBeCloseTo(20, 2);
    expect(go.onMap.x - at.x).toBeLessThan(1);
    expect(go.c.grounded).toBe(true);
    expect(go.loaded).toEqual(['garden']);
  });

  it('works both ways, as often as wanted, and works out each room once', () => {
    const go = new Go(beside(), 'hall');
    for (let i = 0; i < 3; i++) {
      expect(go.into('garden', RIGHT)).toBe(true);
      go.hold(RIGHT, 0.2);
      expect(go.in).toBe('garden');
      expect(go.into('hall', LEFT)).toBe(true);
      go.hold(LEFT, 0.2);
      expect(go.in).toBe('hall');
    }
    expect(go.loaded).toEqual(['garden']);
    expect(go.s.deaths).toBe(0);
  });

  it('walking, running, jumping and dashing all get through', () => {
    const doc = withMoves(base, 'dash');
    for (const how of [{ move: 1 }, RIGHT, { ...RIGHT, jump: true }, { ...RIGHT, dash: true }]) {
      const go = new Go(beside([], [], { from: 10, long: 10 }, doc), 'hall');
      go.hold(RIGHT, 0.3);
      expect(go.into('garden', how), JSON.stringify(how)).toBe(true);
    }
  });

  it('holds still while it is dark, and a key pressed meanwhile still counts', () => {
    const go = new Go(beside([], [drone([[20, 10], [30, 10]])]), 'hall');
    go.hold(RIGHT, 5, () => go.s.frame().fade > 0);
    const { x, y } = go.c;
    go.hold({ ...RIGHT, jump: true }, 0.1);
    expect([go.c.x, go.c.y]).toEqual([x, y]);
    let most = 0;
    go.hold({ ...RIGHT, jump: true }, 1, () => {
      const { fade } = go.s.frame();
      most = Math.max(most, fade);
      return go.in === 'garden' && fade === 0;
    });
    expect(most).toBeGreaterThan(0.9);
    expect(go.s.room.world.travel.rollers[0]!.x).toBeLessThan(20.1);
    go.hold({ ...RIGHT, jump: true }, 0.1);
    expect(go.c.vy).toBeLessThan(0);
  });

  it('in a floor falls through, with the height of the fall and its harm', () => {
    const hurt = apply(base, (d) => setFallDamage(d, currentCharacter(d).id, true), (d) => setCharacterNumber(d, currentCharacter(d).id, 'safeFall', 10), (d) => setCharacterNumber(d, currentCharacter(d).id, 'deadlyFall', 40));
    const go = new Go(above({}, hurt), 'tower');
    expect(go.into('cellar', { move: 0.6 })).toBe(true);
    // All of it is inside, under the ceiling.
    expect(go.c.y).toBeGreaterThan(BODY.height - 1e-6);
    expect(go.c.vy).toBeGreaterThan(1);
    expect(go.hold({}, 2, () => go.c.grounded)).toBe(true);
    // 16 tiles down, less the tile that the change of rooms gives it.
    expect(go.c.health).toBeGreaterThan(0.75);
    expect(go.c.health).toBeLessThan(0.87);
  });

  it('in a ceiling is jumped through, and the opening then holds until it is left', () => {
    const go = new Go(above({ tower: [box(12, 4, 6, 16)] }), 'tower');
    go.s.place({ x: 16, y: 4 });
    go.hold({}, 0.2);
    expect(go.c.y).toBeCloseTo(4, 1);
    expect(go.into('loft', { jump: true })).toBe(true);
    expect(go.hold({}, 2, () => go.c.grounded)).toBe(true);
    expect(go.c.y).toBeCloseTo(20, 1);
    go.hold({ jump: true }, 0.1);
    go.hold({}, 1.5);
    expect(go.in).toBe('loft');
    expect(state(go, 'ceiling').why).toBe('held');
    expect(said(go)).toBe('To tower: press down to drop through');
    // Off it and back on, it is a hole like any other.
    go.hold({ move: 1 }, 2, () => go.c.x > 9);
    go.hold({}, 0.3);
    expect(go.c.grounded).toBe(true);
    expect(go.into('tower', { move: -0.6 })).toBe(true);
  });

  it('down drops back through the opening it came up by', () => {
    const go = new Go(above({ tower: [box(12, 4, 6, 16)] }), 'tower');
    go.s.place({ x: 16, y: 4 });
    go.hold({}, 0.2);
    go.into('loft', { jump: true });
    go.hold({}, 1);
    expect(go.in).toBe('loft');
    expect(go.into('tower', { down: true })).toBe(true);
  });

  it('swims through walls, floors and ceilings, whether or not there is water behind them', () => {
    const doc = withMoves(base, 'swim');
    const water = (w: number, h: number) => box(0, 0, w, h, 'water');
    for (const wet of [true, false]) {
      const side = new Go(beside([water(60, 20)], wet ? [water(40, 20)] : [], { from: 6, long: 4 }, doc), 'hall');
      side.s.place({ x: 57, y: 9 });
      expect(side.into('garden', { move: 1 }), `side, ${wet}`).toBe(true);
      const parts = { tower: [water(30, 20)], cellar: wet ? [water(60, 16)] : [], loft: wet ? [water(40, 20)] : [] };
      const up = new Go(above(parts, doc), 'tower');
      up.s.place({ x: 16, y: 10 });
      expect(up.into('loft', { up: true }), `up, ${wet}`).toBe(true);
      const down = new Go(above(parts, doc), 'tower');
      down.s.place({ x: 16, y: 10 });
      expect(down.into('cellar', { down: true }), `down, ${wet}`).toBe(true);
    }
  });

  it('climbs up through a ceiling along a wall that goes on beside it', () => {
    const doc = withMoves(base, 'climb');
    const go = new Go(above({ tower: [box(10, 0, 4, 20, 'climbable')] }, doc), 'tower');
    go.s.place({ x: 14.5, y: 20 });
    expect(go.into('loft', { move: -0.2, grab: true, up: true }, 8)).toBe(true);
  });

  it('goes between levels that are measured from different places, and into a room without a level', () => {
    const doc = worldOf(
      { hall: { at: [-40, 7, 60, 20], has: [figure(50, 20)] }, attic: { at: [20, -20, 30, 47] } },
      [{ id: 'door', room: 'hall', side: 'e', from: 16, long: 4 }],
      base,
    );
    const go = new Go(doc, 'hall');
    expect(go.into('attic', RIGHT)).toBe(true);
    expect(go.onMap.y).toBeCloseTo(27, 2);
    expect(go.c.y).toBeCloseTo(47, 2);
    go.hold(RIGHT, 1);
    expect(go.c.grounded).toBe(true);
    expect(go.into('hall', LEFT)).toBe(true);
  });

  it('goes up a little where the ground is higher behind the door, and falls where it is lower', () => {
    const up = new Go(beside([], [box(0, 18, 40, 2)]), 'hall');
    expect(up.into('garden', RIGHT)).toBe(true);
    expect(up.c.y).toBeCloseTo(18, 1);
    const down = new Go(beside([box(40, 10, 20, 10), figure(45, 10)], [], { from: 6, long: 4 }), 'hall');
    down.s.place({ x: 50, y: 10 });
    expect(down.into('garden', RIGHT)).toBe(true);
    expect(down.c.y).toBeCloseTo(10, 1);
    down.hold({}, 1.5);
    expect(down.c.y).toBeCloseTo(20, 1);
  });

  it('through a doorway up in a wall takes a jump, and what is beside it stays wall', () => {
    const go = new Go(beside([], [], { from: 13, long: 4 }), 'hall');
    expect(go.into('garden', RIGHT, 1.5)).toBe(false);
    expect(go.c.x).toBeCloseTo(60 - BODY.radius, 2);
    go.hold({ move: -1 }, 0.4);
    expect(go.into('garden', { ...RIGHT, jump: true }, 2)).toBe(true);
  });
});

describe('a door stays shut', () => {
  const stays = (go: Go) => {
    expect(go.into('garden', RIGHT, 2)).toBe(false);
    expect(go.in).toBe('hall');
    expect(go.c.x).toBeCloseTo(60 - BODY.radius, 1);
    return said(go);
  };

  it('when it leads to no room', () => {
    const doc = worldOf({ hall: { at: [0, 0, 60, 20], has: [figure(50, 20)] } }, [{ id: 'door', room: 'hall', side: 'e', from: 16, long: 4 }], base);
    expect(stays(new Go(doc, 'hall'))).toBe('Exit: leads to no room');
  });

  it('when there is ground behind it, however often it is tried', () => {
    const go = new Go(beside([], [box(0, 10, 5, 10)]), 'hall');
    expect(stays(go)).toBe('To garden: blocked on the other side');
    go.hold(LEFT, 0.5);
    expect(state(go).why).toBeNull();
    expect(stays(go)).toBe('To garden: blocked on the other side');
    expect(go.s.deaths).toBe(0);
    expect(go.loaded).toEqual(['garden']);
  });

  it('when a floor has no space under it: it can be walked over', () => {
    const go = new Go(above({ cellar: [box(0, 0, 60, 6)] }), 'tower');
    go.hold({ move: 0.6 }, 5, () => go.c.x > 15);
    go.hold({}, 1);
    expect(go.in).toBe('tower');
    expect(go.c.grounded).toBe(true);
    expect(go.c.y).toBeCloseTo(20, 1);
    go.hold({ move: 1 }, 2, () => go.c.x > 22);
    expect(go.c.x).toBeGreaterThan(22);
  });

  it('when it is smaller than the character', () => {
    expect(stays(new Go(beside([], [], { from: 18.5, long: 1.5 }), 'hall'))).toBe('To garden: too small to get through');
  });

  it('until the player has its key or ability', () => {
    const doc = beside([item('key', 40, 19, { givesRequirementId: red.id })], [], { type: 'locked', requirementId: red.id });
    const go = new Go(doc, 'hall');
    expect(stays(go)).toBe('To garden: needs Red Key');
    go.hold(LEFT, 3, () => go.c.x < 40);
    expect(go.into('garden', RIGHT)).toBe(true);
    const gate = (d: Project) => beside([], [], { type: 'gate', requirementId: boots.id }, d);
    expect(new Go(gate(base), 'hall').into('garden', RIGHT)).toBe(true);
    stays(new Go(gate(without(base, boots.id)), 'hall'));
    stays(new Go(beside([], [], { type: 'locked' }), 'hall'));
  });

  it('the wrong way through a one-way door', () => {
    const out = new Go(beside([], [], { type: 'oneWay', direction: 'out' }), 'hall');
    expect(out.into('garden', RIGHT)).toBe(true);
    expect(out.into('hall', LEFT, 2)).toBe(false);
    expect(said(out)).toBe('From hall: no way out here');
    stays(new Go(beside([], [], { type: 'oneWay', direction: 'in' }), 'hall'));
  });

  it('until its trigger is on, from either side, but always lets back whoever came in by it', () => {
    const plate = trigger('plate', 40, 19.75);
    const doc = beside([plate, wire(plate, { id: 'door' })]);
    const go = new Go(doc, 'hall');
    expect(stays(go)).toBe('To garden: shut');
    expect(state(go).state).toBe('shut');

    const lever = trigger('lever', 50, 19);
    const open = new Go(beside([lever, wire(lever, { id: 'door' })]), 'hall');
    open.hold({ use: true }, 0.05);
    expect(open.into('garden', RIGHT)).toBe(true);
    // From the garden it is known to be open now.
    expect(state(open)).toMatchObject({ state: 'open', passes: true });

    // From the other side it is shut too, before the hall was ever seen.
    const other = new Go({ ...doc }, 'garden');
    other.s.place({ x: 5, y: 20 });
    expect(other.into('hall', LEFT, 2)).toBe(false);
    expect(state(other).state).toBe('shut');
  });

  it('opened by a plate behind it, it shuts again, and still lets back', () => {
    const plate = trigger('plate', 50, 19.75, 9.9);
    const go = new Go(beside([plate, wire(plate, { id: 'door' })]), 'hall');
    // It runs off the plate through the door while that is on.
    expect(go.into('garden', RIGHT)).toBe(true);
    go.hold(RIGHT, 0.5);
    expect(go.into('hall', LEFT)).toBe(true);
  });

  it('secret doors let through at once', () => {
    expect(new Go(beside([], [], { type: 'secret' }), 'hall').into('garden', RIGHT)).toBe(true);
  });
});

describe('breakable doors', () => {
  const dash = withMoves(base, 'dash');

  it('need a dash, and stay broken from both sides', () => {
    const go = new Go(beside([], [], { type: 'breakable' }, dash), 'hall');
    expect(go.into('garden', RIGHT, 2)).toBe(false);
    expect(said(go)).toBe('To garden: breakable wall');
    go.hold(LEFT, 0.4);
    go.hold(RIGHT, 0.2);
    expect(go.into('garden', { ...RIGHT, dash: true }, 3)).toBe(true);
    expect(state(go)).toMatchObject({ state: 'open', passes: true });
    expect(go.into('hall', LEFT)).toBe(true);
    go.hold(LEFT, 0.3);
    expect(state(go)).toMatchObject({ state: 'open', passes: true });
    // Dying in the hall now is after it was broken, so it stays so.
    go.s.respawn();
    expect(state(go).state).toBe('open');
  });

  it('are whole again after dying in the room they were broken in, unless a save point came since', () => {
    for (const saves of [false, true]) {
      const go = new Go(beside(saves ? [item('save', 52, 19)] : [], [box(0, 10, 5, 10)], { type: 'breakable' }, dash), 'hall');
      go.hold(RIGHT, 2, () => go.c.x > 55);
      // It breaks, but what is behind it is in the way.
      go.hold({ ...RIGHT, dash: true }, 1);
      expect(state(go)).toMatchObject({ state: 'open', why: 'blocked' });
      if (saves) {
        go.hold(LEFT, 3, () => go.c.x < 45);
        go.hold(RIGHT, 3, () => go.c.x > 52);
      }
      go.s.respawn();
      expect(state(go).state).toBe(saves ? 'open' : null);
    }
  });

  it('in a floor break under a hard landing, and the character falls on through', () => {
    const go = new Go(above({ tower: [box(14, 2, 4, 1)] }, base, { type: 'breakable' }), 'tower');
    go.s.place({ x: 16, y: 19.9 });
    go.hold({}, 0.5);
    expect(go.in).toBe('tower');
    expect(go.c.grounded).toBe(true);
    go.s.place({ x: 18.6, y: 5 });
    expect(go.into('cellar', { move: -0.35 }, 3)).toBe(true);
    expect(state(go, 'floor').state).toBe('open');
  });

  it('that lead nowhere do not break', () => {
    const doc = worldOf({ hall: { at: [0, 0, 60, 20], has: [figure(50, 20)] } }, [{ id: 'door', room: 'hall', side: 'e', from: 16, long: 4, type: 'breakable' }], dash);
    const go = new Go(doc, 'hall');
    go.hold(RIGHT, 0.25);
    go.hold({ ...RIGHT, dash: true }, 1);
    expect(go.c.x).toBeCloseTo(60 - BODY.radius, 1);
    expect(state(go).state).toBeNull();
  });
});

describe('what rooms remember', () => {
  it('collected items, broken walls, levers and movers stay; crumbled ground, rolling objects and obstacles start again', () => {
    const coin = item('currency', 45, 19);
    const lever = trigger('lever', 47, 19);
    const lift = mover(3, 0, [[10, 15], [30, 15]], { speed: 4 });
    const ball = roller(1, [[5, 5], [35, 5]], 4);
    const wall = box(38, 16, 1, 4, 'breakable');
    const crumbling = box(41, 14, 3, 1, 'crumbling');
    const toggle = mine(55, 17.6, 1, true);
    const spy = chaser(20, 3, { range: 40 });
    const go = new Go(beside([coin, lever, wire(lever, lift), lift, ball, wall, crumbling, toggle, spy], [], {}, withMoves(base, 'dash')), 'hall');
    const w = go.s.room.world;
    go.s.place({ x: 42.5, y: 14 });
    go.hold({}, 1.2);
    const gone = () => [...w.changed].map((p) => p.id);
    expect(gone()).toEqual([crumbling.id]);
    go.hold(RIGHT, 2, () => go.c.x > 47);
    go.hold({}, 0.2);
    go.hold({ use: true }, 0.1);
    go.hold(LEFT, 2, () => go.c.x < 44);
    go.hold({ ...LEFT, dash: true }, 1);
    expect(gone().sort()).toEqual([crumbling.id, wall.id].sort());
    const x = () => w.travel.movers[0]!.x;
    expect(x()).toBeGreaterThan(11);
    expect(go.into('garden', RIGHT)).toBe(true);
    const was = x();
    go.hold(RIGHT, 1);
    expect(x()).toBe(was);
    expect(go.into('hall', LEFT)).toBe(true);
    expect(go.s.room.world).toBe(w);
    expect(gone()).toEqual([wall.id]);
    expect(w.items.byId.get(coin.id)!.on).toBe(true);
    expect(w.signals.byId.get(lever.id)!.on).toBe(true);
    expect(Math.abs(x() - was)).toBeLessThan(0.2);
    expect(w.travel.rollers.find((r) => r.id === ball.id)!.x).toBeLessThan(5.3);
    expect(w.hazards.mines[0]).toMatchObject({ touched: false, armed: false });
    expect(w.hunters.chasers[0]!.x).toBeCloseTo(20, 0);
  });

  it('nothing goes on in a room the character is not in', () => {
    const go = new Go(beside([], [drone([[20, 3], [30, 3]]), turret(30, 5, { range: 60 })]), 'hall');
    go.into('garden', RIGHT);
    go.hold({}, 1);
    const { travel } = go.s.room.world;
    expect(travel.rollers[0]!.x).toBeGreaterThan(20.5);
    go.into('hall', LEFT);
    const was = travel.rollers[0]!.x;
    go.hold({}, 1);
    expect(travel.rollers[0]!.x).toBe(was);
  });

  it('obstacles stay in their room: a chase drone and rockets stop at an open door', () => {
    const go = new Go(beside([chaser(52, 18, { range: 60, speed: 6 }), turret(40, 17, { range: 60, speed: 9 })], [box(0, 10, 5, 10)]), 'hall');
    let far = 0;
    go.hold(RIGHT, 4, () => {
      const h = go.s.room.world.hunters;
      far = Math.max(far, h.chasers[0]!.x, ...h.turrets.map((t) => t.rocket?.x ?? 0));
      return false;
    });
    expect(far).toBeLessThanOrEqual(60);
  });
});

describe('dying in another room', () => {
  const pit = box(20, 19, 6, 1, 'kill');

  it('comes back to the door it came in by, with that room as it was then and the first one as it was left', () => {
    const [coin, gem] = [item('currency', 55, 19), item('collectible', 10, 19)];
    const go = new Go(beside([coin], [gem, pit]), 'hall');
    go.into('garden', RIGHT);
    const garden = go.s.room.world;
    const spawn = { ...go.s.spawn };
    go.hold(RIGHT, 3, () => go.s.deaths > 0);
    expect(go.s.deaths).toBe(1);
    expect(go.in).toBe('garden');
    expect([go.c.x, go.c.y]).toEqual([spawn.x, spawn.y]);
    expect(spawn.x).toBeLessThan(1);
    expect(garden.items.byId.get(gem.id)!.on).toBe(false);
    go.into('hall', LEFT);
    expect(go.s.room.world.items.byId.get(coin.id)!.on).toBe(true);
    // Now this door is where it comes back to.
    go.hold(LEFT, 1);
    go.s.respawn();
    expect(go.in).toBe('hall');
    expect(go.c.x).toBeGreaterThan(59);
  });

  it('comes back to a save point touched since, until it goes through another door', () => {
    const save = item('save', 12, 19);
    const go = new Go(beside([], [save, pit]), 'hall');
    go.into('garden', RIGHT);
    go.hold(RIGHT, 3, () => go.s.deaths > 0);
    expect(go.c.x).toBeCloseTo(12, 0);
    expect(go.s.frame().savedAt).toBe(save.id);
    go.into('hall', LEFT);
    expect(go.s.frame().savedAt).toBeNull();
    go.s.respawn();
    expect(go.in).toBe('hall');
  });

  it('loses only the keys found since the door, and keeps those from before', () => {
    const [key, other] = [item('key', 55, 19, { givesRequirementId: red.id }), item('upgrade', 10, 19, { givesRequirementId: boots.id })];
    const go = new Go(beside([key], [other, pit], {}, without(base, boots.id)), 'hall');
    expect([go.s.has(red.id), go.s.has(boots.id)]).toEqual([false, false]);
    go.into('garden', RIGHT);
    expect(go.s.has(red.id)).toBe(true);
    go.hold(RIGHT, 2, () => go.c.x > 12);
    expect(go.s.has(boots.id)).toBe(true);
    go.hold(RIGHT, 2, () => go.s.deaths > 0);
    expect([go.s.has(red.id), go.s.has(boots.id)]).toEqual([true, false]);
  });

  it('comes back on to the opening it came up through', () => {
    const go = new Go(above({ tower: [box(12, 4, 6, 16)] }), 'tower');
    go.s.place({ x: 16, y: 4 });
    go.hold({}, 0.2);
    go.into('loft', { jump: true });
    go.hold({ move: 1 }, 2);
    go.s.respawn();
    go.hold({}, 0.5);
    expect(go.in).toBe('loft');
    expect(go.c.y).toBeCloseTo(20, 1);
    expect(state(go, 'ceiling').why).toBe('held');
  });

  it('R on the way through a door calls it off, or comes back behind it once it is dark', () => {
    const go = new Go(beside(), 'hall');
    go.hold(RIGHT, 5, () => go.s.frame().fade > 0);
    go.s.respawn();
    go.hold({}, 0.5);
    expect(go.in).toBe('hall');
    expect(go.c.x).toBeCloseTo(50, 0);
    go.hold(RIGHT, 5, () => go.in === 'garden');
    go.s.respawn();
    expect(go.s.frame().fade).toBe(0);
    go.hold({}, 0.5);
    expect(go.in).toBe('garden');
  });

  it('a click starts afresh in the room it is in, with every room as at first', () => {
    const [coin, key] = [item('currency', 55, 19), item('key', 30, 19, { givesRequirementId: red.id })];
    const go = new Go(beside([coin], [key], { type: 'locked', requirementId: red.id }), 'hall');
    // The key lies in the garden, and the go did not start there, so the player has it.
    expect(go.into('garden', RIGHT)).toBe(true);
    go.s.place({ x: 20, y: 20 });
    expect(go.in).toBe('garden');
    expect(go.c.x).toBeCloseTo(20, 1);
    // Now it did, so it has to be found.
    expect(go.s.has(red.id)).toBe(false);
    expect(go.into('hall', LEFT, 3)).toBe(false);
    go.hold(RIGHT, 3, () => go.c.x > 30);
    expect(go.into('hall', LEFT)).toBe(true);
    expect(go.loaded).toEqual(['garden', 'hall']);
    expect(go.s.room.world.items.byId.get(coin.id)!.on).toBe(false);
  });
});

describe('a go through several rooms', () => {
  const doc = withMoves(
    beside(
      [trapDoor(20, 10, 4), item('currency', 55, 19), shape([[30, 20], [36, 17], [40, 20]])],
      [box(10, 17, 4, 3), item('save', 18, 19)],
      {},
      base,
      { cave: { at: [60, 20, 40, 20], has: [box(0, 14, 40, 6), box(4, 6, 6, 6, 'water')] } },
      [{ id: 'hole', room: 'garden', side: 's', from: 24, long: 4 }],
    ),
    'dash',
  );
  const tour = (frame: number) => {
    const go = new Go(doc, 'hall', frame);
    const path: number[] = [];
    // By ticks, not frames, so it asks for the same whatever the frame rate.
    const steps: [number, Partial<typeof RIGHT & { jump: boolean; dash: boolean }>][] = [[200, RIGHT], [120, { ...RIGHT, jump: true }], [400, RIGHT], [200, { move: -1 }], [60, { move: -1, run: true }]];
    let from = 0;
    for (const [ticks, controls] of steps) {
      go.s.control(from * TICK * 1000 + 0.01, { move: 0, run: false, jump: false, down: false, dash: false, grab: false, up: false, upJumps: false, use: false, tilt: 0, ...controls });
      from += ticks;
    }
    for (let now = 0; go.s.ticks < from; now += frame) {
      go.s.advance(now);
      if (go.s.ticks >= from) break;
    }
    path.push(go.c.x, go.c.y, go.c.vx, go.c.vy, go.s.deaths);
    return { room: go.in, path, ticks: go.s.ticks, go };
  };

  it('leaves the world as it was', () => {
    const before = serializeProject(doc);
    const { go } = tour(8);
    expect(go.loaded.length).toBeGreaterThan(1);
    expect(serializeProject(doc)).toBe(before);
  });

  it('is the same every time, however often the screen is drawn', () => {
    const [a, b, c] = [tour(TICK * 1000), tour(TICK * 1000), tour(TICK * 1000 * 2)];
    expect(b.path).toEqual(a.path);
    expect(c.room).toBe(a.room);
    expect(c.path).toEqual(a.path);
  });

  it('draws the doors as they are: open once unlocked, and as they were otherwise', () => {
    const go = new Go(beside([], [], { type: 'locked', requirementId: red.id }), 'hall');
    const door = go.doc.sheets[0]!.doors[0]!;
    expect(openingNow({ door } as never, go.s.frame().doors)).toMatchObject([{ door: { type: 'open' } }, 'open']);
    expect(openingNow({ door } as never, undefined)).toMatchObject([{ door: { type: 'locked' } }, null]);
  });
});

describe('random play in a block of rooms', () => {
  /** The same numbers every time. */
  const random = (seed: number) => () => ((seed = (seed * 48271) % 2147483647) / 2147483647);

  it('never leaves the rooms, gets into the ground or is stuck in a doorway', () => {
    const doc0 = withMoves(base, 'dash', 'doubleJump', 'climb', 'swim');
    const types = ['open', 'open', 'secret', 'breakable', 'oneWay'] as const;
    let crossings = 0;
    const sides = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const r = random(seed * 7919);
      const pick = <T,>(list: readonly T[]) => list[Math.floor(r() * list.length)]!;
      const rooms: Record<string, RoomSpec> = {};
      const doors: DoorSpec[] = [];
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          const has: LevelElement[] = [];
          for (let k = 0; k < 4; k++) has.push(box(Math.floor(r() * 22), Math.floor(r() * 18), 2 + Math.floor(r() * 5), 1 + Math.floor(r() * 3), pick([undefined, undefined, 'crumbling', 'breakable', 'climbable', 'bumper', 'water'] as const)));
          has.push(shape([[r() * 20, 18], [r() * 20 + 4, 8 + r() * 6], [r() * 8 + 20, 18]]));
          if (r() < 0.4) {
            // Plates that open and shut doors, and a block on the move that may be in the way.
            const plate = trigger('plate', Math.floor(r() * 20), 17.75, 4);
            has.push(plate, wire(plate, { id: `${i},${j}${pick(['e', 's'])}` }), mover(2, 1, [[2, r() * 14 + 2], [22, r() * 14 + 2]], { speed: 5 }));
          }
          rooms[`${i},${j}`] = { at: [i * 24, j * 18, 24, 18], has };
          const door = (side: 'e' | 's', long: number, size: number) => doors.push({ id: `${i},${j}${side}`, room: `${i},${j}`, side, from: Math.round(r() * (size - long) * 4) / 4, long, type: pick(types), direction: pick(['out', 'in'] as const) });
          if (i < 2) door('e', 2 + Math.floor(r() * 5), 18);
          if (j < 2) door('s', 1 + Math.floor(r() * 5), 24);
        }
      const go = new Go(worldOf(rooms, doors, doc0), '1,0');
      let was = go.in;
      for (let k = 0; k < 160; k++) {
        const move = pick([-1, 1, -0.5, 0.5, 0]);
        go.hold({ move, run: r() < 0.7, jump: r() < 0.5, down: r() < 0.15, dash: r() < 0.3, grab: r() < 0.3, up: r() < 0.3 }, 0.05 + r() * 0.5, () => {
          const { world, exits } = go.s.room;
          const { x, y } = go.c;
          const at = `seed ${seed}, ${go.in}: ${x.toFixed(2)}, ${y.toFixed(2)}`;
          const { bounds: b } = world;
          const middle = y - BODY.height / 2;
          const out = Math.max(b.x0 - x, x - b.x1, b.y0 - middle, middle - b.y1);
          // On the way through, its middle may be a tick past the wall.
          const crossing = go.s['crossing'] !== null;
          if (out > (crossing ? 0.6 : 1e-6)) throw new Error(`outside at ${at}`);
          const deep = deepest(world, BODY, x, y, 0)?.depth ?? 0;
          // A moving block may press it that far into something before it is crushed.
          if (!crossing && deep > (world.travel.movers.length > 0 ? 0.16 : 0.05)) throw new Error(`${deep} in the ground at ${at}`);
          if (go.in !== was) {
            crossings++;
            sides.add(exits.find((e) => go.s.frame().doors.get(e.id)?.state === 'open' || e.leads === was)?.side ?? '');
            was = go.in;
          }
          return false;
        });
        if (r() < 0.02) go.s.respawn();
        if (Number.isNaN(go.c.x + go.c.y + go.c.vx + go.c.vy)) throw new Error(`lost, seed ${seed}`);
      }
    }
    expect(crossings).toBeGreaterThan(100);
    expect(sides.size).toBe(4);
  }, 20_000);
});
