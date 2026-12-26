import { describe, expect, it } from 'vitest';
import { addRequirement, createRequirement } from '../../src/commands/doors';
import { setAbility, setPlayerHas } from '../../src/commands/characters';
import type { Command } from '../../src/commands/command';
import type { Opening } from '../../src/geometry/openings';
import { currentCharacter } from '../../src/model/characters';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import type { Door, IconKind, ItemElement, LevelElement, Project, Side } from '../../src/model/types';
import { exitAt, exitsOf } from '../../src/play/exits';
import { kitOf } from '../../src/play/profile';
import { PlaySession } from '../../src/play/session';
import { setUpPlay } from '../../src/play/setup';
import { stateOf } from '../../src/play/signals';
import { openingNow } from '../../src/render/openings';
import { exitWords, touchWords, type Names } from '../../src/render/playWords';
import { wordsNow } from '../../src/render/play';
import { BODY, box, mover, platform, roller, TILE, trapDoor, trigger, wire } from './helpers/play';

let n = 0;
const item = (kind: IconKind, x: number, y: number, more: Partial<ItemElement> = {}): ItemElement => ({ id: `i${++n}`, type: 'item', kind, x: x * TILE, y: y * TILE, size: TILE, label: '', givesRequirementId: null, requirementId: null, ...more });
const figure = (x: number, y: number): LevelElement => ({ id: `f${++n}`, type: 'figure', x: x * TILE, y: y * TILE }) as unknown as LevelElement;
const floor = () => box(0, 40, 100, 10);
const room = createRoom({ x: 0, y: 0, width: 100 * TILE, height: 50 * TILE }, 'layer', 'Hall');

const red = createRequirement('Red Key', '#f00', 'key');
const boots = createRequirement('Jump Boots', '#0f0', 'ability');
const doc = [
  (d: Project) => addRequirement(d, red),
  (d: Project) => addRequirement(d, boots),
  (d: Project) => setAbility(d, currentCharacter(d).id, 'doubleJump', { on: true, requirementId: boots.id }),
].reduce((d, make) => (make(d) as Command).apply(d), createProject());
const without = (id: string) => setPlayerHas(doc, id, false)!.apply(doc);

/** A door in a wall, from one tile to another. */
const opening = (side: Side, line: number, from: number, to: number, door: Partial<Door> = {}, more: Partial<Opening> = {}): Opening => {
  const flat = side === 'n' || side === 's';
  const at = (v: number) => (flat ? { x: v * TILE, y: line * TILE } : { x: line * TILE, y: v * TILE });
  return { door: { id: `d${++n}`, type: 'open', side, requirementId: null, direction: 'out', ...door } as Door, seg: { line: line * TILE, from: from * TILE, to: to * TILE, a: at(from), b: at(to) } as Opening['seg'], side, direction: 'out', toRoomId: 'garden', onWall: true, ...more };
};

const play = (elements: LevelElement[], d = doc, openings: Opening[] = [], at = 10) => {
  const s = new PlaySession(setUpPlay(room, [floor(), figure(at, 40), ...elements], d, openings)!);
  s.advance(0);
  let now = 0;
  const run = (seconds: number, controls: Partial<{ move: number; jump: boolean; dash: boolean }> = {}) => {
    s.control(now, { ...s['controls'], move: 0, jump: false, dash: false, ...controls } as never);
    for (const end = now + seconds * 1000; now < end; ) s.advance((now += 10));
  };
  /** Walks to about there. */
  const to = (x: number) => {
    const way = Math.sign(x - s.character.x);
    for (let i = 0; i < 2000 && (x - s.character.x) * way > 0; i++) run(0.01, { move: way });
    run(0.3);
  };
  const isOn = (e: { id: string }) => s.setup.world.items.byId.get(e.id)!.on;
  return { s, run, to, isOn, travel: s.setup.world.travel };
};

const names: Names = { requirement: (id) => ({ [red.id]: 'Red Key', [boots.id]: 'Jump Boots' })[id] ?? null, room: () => 'Garden', moves: (id) => (id === boots.id ? ['Double jump'] : []) };

describe('pickups', () => {
  it('are collected once by touching them, for this run only', () => {
    const [coin, high] = [item('currency', 15, 39), item('currency', 20, 30)];
    const p = play([coin, high]);
    p.to(25);
    expect([p.isOn(coin), p.isOn(high)]).toEqual([true, false]);
    p.s.respawn();
    expect(p.isOn(coin)).toBe(false);
  });

  it('a key that lies in the level has to be found there, and is lost on respawn', () => {
    const key = item('key', 15, 39, { givesRequirementId: red.id });
    const p = play([key]);
    expect(p.s.has(red.id)).toBe(false);
    p.to(16);
    expect(p.s.has(red.id)).toBe(true);
    p.s.respawn();
    expect(p.s.has(red.id)).toBe(false);
    // One from elsewhere goes by the Player has list.
    expect(play([]).s.has(red.id)).toBe(true);
    expect(play([], without(red.id)).s.has(red.id)).toBe(false);
  });

  it('an ability switches on the moves linked to it, and changing a setting keeps that', () => {
    const d = without(boots.id);
    const p = play([item('upgrade', 15, 39, { givesRequirementId: boots.id })], d);
    expect(p.s.can.canDoubleJump).toBe(false);
    p.to(16);
    expect(p.s.can.canDoubleJump).toBe(true);
    p.s.setKit(kitOf(d));
    expect(p.s.can.canDoubleJump).toBe(true);
    p.s.respawn();
    expect(p.s.can.canDoubleJump).toBe(false);
  });

  it('what waits for a trigger cannot be collected until it appears', () => {
    const [coin, lever] = [item('currency', 15, 39), trigger('lever', 40, 39)];
    const p = play([coin, lever, wire(lever, coin)]);
    p.to(20);
    expect(p.isOn(coin)).toBe(false);
    p.s.setup.world.signals.triggers[0]!.on = true;
    p.to(14);
    expect(p.isOn(coin)).toBe(true);
  });

  it('the world is never changed', () => {
    const before = JSON.stringify(doc);
    const p = play([item('key', 15, 39, { givesRequirementId: red.id }), item('save', 18, 39)]);
    p.to(20);
    expect(JSON.stringify(doc)).toBe(before);
  });
});

describe('wires from items', () => {
  const lift = () => mover(3, 0, [[60, 20], [70, 20]]);

  it('a pickup sets things off when it is collected', () => {
    const [coin, m] = [item('collectible', 15, 39), lift()];
    const p = play([coin, m, wire(coin, m)]);
    p.run(0.5);
    expect(p.travel.movers[0]!.x).toBe(60);
    p.to(16);
    expect(p.travel.movers[0]!.x).toBeGreaterThan(60);
  });

  it('a lock does when touched by whoever has its key', () => {
    const [lock, key, m] = [item('lock', 15, 39, { requirementId: red.id }), item('key', 25, 39, { givesRequirementId: red.id }), lift()];
    const p = play([lock, key, m, wire(lock, m)]);
    p.to(15);
    expect(p.isOn(lock)).toBe(false);
    expect(p.s.frame().lock?.id).toBe(lock.id);
    p.to(26);
    expect(p.s.frame().lock).toBeNull();
    expect(p.isOn(lock)).toBe(false);
    p.to(15);
    expect(p.isOn(lock)).toBe(true);
    expect(p.travel.movers[0]!.on).toBe(true);
  });

  it('a lock that asks for nothing stays shut', () => {
    const lock = item('lock', 15, 39);
    const p = play([lock]);
    p.to(15);
    expect(p.isOn(lock)).toBe(false);
    expect(p.s.frame().lock?.id).toBe(lock.id);
  });

  it('a boss does when it is touched, and hands over what it has; an enemy with neither is left alone', () => {
    const [boss, enemy, m] = [item('boss', 15, 39, { givesRequirementId: boots.id }), item('enemy', 17, 39), lift()];
    const p = play([boss, enemy, m, wire(boss, m)], without(boots.id));
    p.to(20);
    expect([p.isOn(boss), p.isOn(enemy), p.travel.movers[0]!.on, p.s.has(boots.id), p.s.deaths]).toEqual([true, false, true, true, 0]);
  });
});

describe('save points', () => {
  it('move the respawn spot and keep what was done up to then', () => {
    const [before, save, after] = [item('currency', 15, 39), item('save', 20, 39), item('currency', 25, 39)];
    const key = item('key', 13, 39, { givesRequirementId: red.id });
    const p = play([before, key, save, after]);
    p.to(28);
    expect([before, save, after].map(p.isOn)).toEqual([true, true, true]);
    p.s.respawn();
    expect(p.s.character).toMatchObject({ x: 20, y: 40 });
    expect([before, after].map(p.isOn)).toEqual([true, false]);
    expect(p.s.has(red.id)).toBe(true);
    expect(p.s.frame()).toMatchObject({ savedAt: save.id, touched: null });
    // As often as it takes, and coming back later saves again.
    p.to(28);
    p.to(20);
    p.s.respawn();
    expect(p.isOn(after)).toBe(true);
  });

  it('keep levers, moving things and broken ground, and start shaking ground afresh', () => {
    const [lever, save, m, ball] = [trigger('lever', 12, 39), item('save', 20, 39), mover(3, 0, [[60, 20], [80, 20]]), roller(2, [[60, 10], [90, 10]])];
    const [wall, crumbling] = [box(90, 30, 2, 2, 'breakable'), platform(80, 30, 3, 'crumbling')];
    const p = play([lever, save, m, ball, wall, crumbling, wire(lever, m)]);
    const { world } = p.s.setup;
    world.signals.triggers[0]!.on = true;
    p.run(1);
    for (const id of [wall.id, crumbling.id]) {
      const piece = [...world.solid.edges.map((e) => e.piece), ...world.ledges.map((l) => l.piece)].find((q) => q && 'gone' in q && q.id === id)!;
      if (!('left' in piece)) throw new Error('not a piece');
      if (id === wall.id) piece.gone = true;
      else piece.left = 5;
      world.changed.add(piece);
    }
    p.to(20);
    const { x } = p.travel.movers[0]!;
    const rolled = p.travel.rollers[0]!.x;
    p.run(1);
    p.s.respawn();
    // Saved a moment before it came to a stop.
    expect(p.travel.movers[0]!.x).toBeLessThan(x);
    expect(p.travel.movers[0]!.x).toBeGreaterThan(x - 4);
    expect(p.travel.rollers[0]!.x).toBeLessThan(rolled);
    expect(p.travel.rollers[0]!.x).toBeGreaterThan(61);
    expect(p.travel.movers[0]!.on).toBe(true);
    expect([...world.changed].map((q) => q.id)).toEqual([wall.id]);
    p.run(0.2);
    expect(p.travel.movers[0]!.x).toBeGreaterThan(61);
  });

  it('a held trap door is open again, and one that was only stood on is shut', () => {
    const [lever, save, held, loose] = [trigger('lever', 12, 39), item('save', 20, 39), trapDoor(60, 20, 3), trapDoor(70, 20, 3)];
    const p = play([lever, save, held, loose, wire(lever, held)]);
    p.s.setup.world.signals.triggers[0]!.on = true;
    p.to(20);
    p.s.respawn();
    p.run(0.3);
    expect(p.travel.doors.map((d) => d.open)).toEqual([true, false]);
  });

  it('a click starts afresh, and so does playing again', () => {
    const [coin, save] = [item('currency', 15, 39), item('save', 20, 39)];
    const p = play([coin, save]);
    p.to(22);
    p.s.place({ x: 40, y: 40 });
    expect([p.isOn(coin), p.isOn(save), p.s.frame().savedAt]).toEqual([false, false, null]);
    p.s.respawn();
    expect(p.s.character.x).toBe(40);
  });

  it('one over a pit puts the character on safe ground or on itself, never in a kill floor', () => {
    const save = item('save', 20, 36);
    const p = play([save, box(18, 39, 4, 1, 'kill')], doc, [], 10);
    p.s.character.x = 20;
    p.s.character.y = 36.4;
    p.run(0.01);
    p.s.respawn();
    expect(p.s.character.y).toBeLessThan(38);
    expect(p.s.setup.world.isOpen({ x: p.s.character.x, y: p.s.character.y - 0.1 })).toBe(true);
  });
});

describe('doors', () => {
  it('are reached at the wall, and only along their opening', () => {
    const exits = exitsOf([opening('e', 100, 36, 40), opening('w', 0, 36, 40), opening('s', 50, 60, 64), opening('n', 0, 60, 64), opening('e', 100, 10, 14, {}, { onWall: false })], TILE, { x: 0, y: 0 });
    expect(exits).toHaveLength(4);
    const at = (x: number, y: number) => exitAt(exits, { x, y }, BODY)?.side ?? null;
    const r = BODY.radius;
    expect([at(100 - r, 40), at(r, 40), at(62, 50), at(62, BODY.height)]).toEqual(['e', 'w', 's', 'n']);
    expect([at(98, 40), at(100 - r, 30), at(59.5, 50), at(62, 45)]).toEqual([null, null, null, null]);
  });

  it('open for whoever has their key, and wires count for more', () => {
    const [locked, gate, empty] = [opening('e', 100, 36, 40, { type: 'locked', requirementId: red.id }), opening('w', 0, 36, 40, { type: 'gate', requirementId: boots.id }), opening('n', 0, 5, 9, { type: 'locked' })];
    const key = item('key', 15, 39, { givesRequirementId: red.id });
    const lever = trigger('lever', 60, 39);
    const p = play([key, lever, wire(lever, { id: gate.door.id })], doc, [locked, gate, empty]);
    const now = () => [locked, gate, empty].map((o) => openingNow(o, p.s.setup.world)[1]);
    expect(now()).toEqual([null, 'shut', null]);
    p.to(16);
    expect(now()).toEqual(['open', 'shut', null]);
    p.s.setup.world.signals.triggers[0]!.on = true;
    p.run(0.05);
    expect(now()).toEqual(['open', 'open', null]);
    expect(stateOf(p.s.setup.world.signals, locked.door.id)).toBeNull();
  });

  it('say where they lead and what they need', () => {
    const say = (door: Partial<Door>, more: Partial<Opening> = {}) => {
      const o = opening('e', 100, 36, 40, door, more);
      return exitWords(o, null, names);
    };
    expect(say({})).toBe('To Garden');
    expect(say({}, { toRoomId: null })).toBe('Exit');
    expect(say({ type: 'locked', requirementId: red.id })).toBe('To Garden: needs Red Key');
    expect(say({ type: 'gate' })).toBe('To Garden: locked, with nothing set to open it');
    expect(say({ type: 'breakable' })).toBe('To Garden: breakable wall');
    expect(say({ type: 'oneWay' })).toBe('To Garden');
    expect(say({ type: 'oneWay' }, { direction: 'in' })).toBe('From Garden: no way out here');
    expect(exitWords(opening('e', 100, 36, 40), 'shut', names)).toBe('To Garden: shut');
  });
});

describe('what is said', () => {
  it('names what was found and the moves it gives', () => {
    const p = play([item('upgrade', 15, 39, { givesRequirementId: boots.id })], without(boots.id));
    p.to(16);
    const say = () => wordsNow({ frame: p.s.frame(), openings: [], names, level: p.s.setup.world });
    expect(say()).toEqual(['Got Jump Boots. You can now use: Double jump']);
    p.run(3);
    expect(say()).toEqual([]);
  });

  it('for every kind of item', () => {
    const p = play([]);
    const say = (e: ItemElement, fresh = true) => {
      const w = play([e, wire(e, { id: 'x' })]).s.setup.world.items.list[0]!;
      return touchWords({ item: w, fresh }, names);
    };
    expect(p.s.frame().touched).toBeNull();
    expect(say(item('currency', 50, 39))).toBe('Got Currency');
    expect(say(item('collectible', 50, 39, { label: 'Blue Gem' }))).toBe('Got Blue Gem');
    expect(say(item('upgrade', 50, 39, { givesRequirementId: boots.id }), false)).toBe('Got Jump Boots, which you already had');
    expect(say(item('save', 50, 39))).toBe('Saved here');
    expect(say(item('lock', 50, 39, { requirementId: red.id }))).toBe('Opened with Red Key');
    expect(say(item('boss', 50, 39, { label: 'The Warden' }))).toBe('The Warden counts as beaten');
    expect(say(item('npc', 50, 39))).toBeNull();
  });
});
