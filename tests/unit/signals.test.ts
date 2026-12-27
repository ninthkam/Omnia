import { describe, expect, it } from 'vitest';
import type { LevelElement } from '../../src/model/types';
import { inPlay, setUpPlay } from '../../src/play/setup';
import { PlaySession } from '../../src/play/session';
import { leverAt, stateOf } from '../../src/play/signals';
import { buildWorld } from '../../src/play/playWorld';
import { DOOR_OPEN } from '../../src/play/travel';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import { BODY, box, launchPad, mover, MOVES, roller, Run, TILE, trapDoor, trigger, wire, world, kitWith } from './helpers/play';

const floor = () => box(0, 40, 100, 10);
const item = (x: number, y: number): LevelElement => ({ id: `item-${x}`, type: 'item', kind: 'key', x: x * TILE, y: y * TILE, size: TILE, label: '', color: null, notes: '', givesRequirementId: null, requirementId: null, onMap: false }) as unknown as LevelElement;
const pull = (r: Run) => {
  r.hold({ use: true }, 0.05);
  r.hold({}, 0.05);
};

describe('levers', () => {
  it('are pulled by the Use button beside them, once for each press, and switch on and off', () => {
    const lift = mover(4, 0, [[50, 30], [60, 30]]);
    const lever = trigger('lever', 20, 39);
    const w = world(100, 50, [floor(), lever, lift, wire(lever, lift)]);
    const r = new Run(w, 24, 40);
    r.hold({}, 1);
    const [m] = w.travel.movers;
    expect(m!.x).toBe(50);
    pull(r);
    expect(w.signals.triggers[0]!.on).toBe(false);
    r.hold({ move: -1 }, 2, (c) => c.x < 21.2);
    r.hold({}, 0.3);
    expect(leverAt(w.signals, r.c, BODY)?.id).toBe(lever.id);
    r.hold({ use: true }, 1);
    expect(w.signals.triggers[0]!.on).toBe(true);
    expect(m!.x).toBeCloseTo(54, 0);
    r.hold({}, 0.1);
    pull(r);
    const at = m!.x;
    r.hold({}, 1);
    // It stops where it is, and carries on from there.
    expect(m!.x).toBe(at);
    expect(at).toBeGreaterThan(54);
    pull(r);
    r.hold({}, 0.5);
    expect(m!.x).toBeGreaterThan(at + 1.5);
  });

  it('the nearest one is meant, and none from a floor above', () => {
    const levers = [trigger('lever', 20, 39), trigger('lever', 21.5, 39), trigger('lever', 20, 34)];
    const w = world(100, 50, [floor(), ...levers]);
    expect(leverAt(w.signals, { x: 20.4, y: 40 }, BODY)?.id).toBe(levers[0]!.id);
    expect(leverAt(w.signals, { x: 22.2, y: 40 }, BODY)?.id).toBe(levers[1]!.id);
    expect(leverAt(w.signals, { x: 26, y: 40 }, BODY)).toBeNull();
    // A step away is near enough, two are not.
    expect(leverAt(w.signals, { x: 19, y: 40 }, BODY)?.id).toBe(levers[0]!.id);
    expect(leverAt(w.signals, { x: 18, y: 40 }, BODY)).toBeNull();
  });
});

describe('pressure plates', () => {
  it('work while the character stands on them, and not while it is above them', () => {
    const plate = trigger('plate', 20, 39.75);
    const door = trapDoor(60, 30, 4);
    const w = world(100, 50, [floor(), plate, door, wire(plate, door)]);
    const r = new Run(w, 21, 40);
    const [t] = w.signals.triggers;
    r.hold({}, 0.2);
    expect(t!.on).toBe(true);
    // It is held open for longer than a trap door is by itself.
    r.hold({}, DOOR_OPEN * 2);
    expect(w.travel.doors[0]!.open).toBe(true);
    r.hold({ jump: true }, 0.2);
    expect(t!.on).toBe(false);
    r.hold({}, 1.5);
    expect(t!.on).toBe(true);
    r.hold({ move: 1 }, 1);
    expect(t!.on).toBe(false);
    expect(w.travel.doors[0]!.open).toBe(false);
  });

  it('are held down by blocks and balls too', () => {
    const plates = [trigger('plate', 20, 39.75), trigger('plate', 60, 39.75)];
    const w = world(100, 50, [floor(), ...plates, mover(2, 2, [[10, 39], [21, 39]]), roller(2, [[50, 39], [70, 39]]), mover(3, 0, [[60, 39.9]])]);
    const r = new Run(w, 90, 40);
    const seen = [false, false];
    for (let i = 0; i < 100; i++) {
      r.hold({}, 0.05);
      w.signals.triggers.forEach((t, k) => (seen[k] ||= t.on));
      const m = w.travel.movers[0]!;
      expect(w.signals.triggers[0]!.on).toBe(m.x + 1 > 20);
    }
    expect(seen).toEqual([true, true]);
  });
});

describe('areas', () => {
  it('work once, as soon as the character is in them, and stay on', () => {
    const area = trigger('area', 20, 36, 4, 4);
    const ball = roller(2, [[60, 20], [90, 20]]);
    const w = world(100, 50, [floor(), area, ball, wire(area, ball)]);
    const r = new Run(w, 15, 40);
    r.hold({}, 1);
    expect(w.travel.rollers[0]!.x).toBe(60);
    r.hold({ move: 1 }, 3, (c) => c.x > 27);
    const at = w.travel.rollers[0]!.x;
    expect(at).toBeGreaterThan(61);
    r.hold({}, 0.5);
    expect(w.travel.rollers[0]!.x).toBeGreaterThan(at + 3);
  });
});

describe('what wires lead to', () => {
  it('a wired trap door holds whoever stands on it until it is set off', () => {
    const lever = trigger('lever', 21, 19);
    const door = trapDoor(20, 20, 4);
    const w = world(100, 50, [box(0, 20, 20, 30), box(24, 20, 76, 30), lever, door, wire(lever, door)]);
    const r = new Run(w, 22, 20);
    r.hold({}, 3);
    expect(r.c.y).toBeCloseTo(20, 1);
    pull(r);
    r.hold({}, 0.5);
    expect(r.c.y).toBeGreaterThan(21);
  });

  it('a wired launch pad does nothing until it is set off', () => {
    const lever = trigger('lever', 20, 39);
    const pad = launchPad(19, 40, 3, 10, -10);
    const w = world(100, 50, [floor(), lever, pad, wire(lever, pad)]);
    const r = new Run(w, 20, 40);
    r.hold({}, 1);
    expect(r.c.grounded).toBe(true);
    pull(r);
    expect(r.c.thrown).toBeGreaterThan(0);
  });

  it('any one of several triggers is enough', () => {
    const levers = [trigger('lever', 20, 39), trigger('lever', 30, 39)];
    const m = mover(3, 0, [[50, 20], [60, 20]]);
    const w = world(100, 50, [floor(), ...levers, m, ...levers.map((l) => wire(l, m))]);
    const r = new Run(w, 20.5, 40);
    const [a, b] = w.signals.triggers;
    const goes = () => {
      const x = w.travel.movers[0]!.x;
      r.hold({}, 0.1);
      return w.travel.movers[0]!.x !== x;
    };
    expect(goes()).toBe(false);
    b!.on = true;
    expect(goes()).toBe(true);
    a!.on = true;
    b!.on = false;
    expect(goes()).toBe(true);
    a!.on = false;
    r.hold({}, 0.05);
    expect(goes()).toBe(false);
  });

  it('items appear and stay, while doors go by the trigger', () => {
    const plate = trigger('plate', 20, 39.75);
    const key = item(70, 39);
    const w = buildWorld(createRoom({ x: 0, y: 0, width: 100 * TILE, height: 50 * TILE }, 'layer', 'Room'), [floor(), plate, key, wire(plate, key), wire(plate, { id: 'door' }), wire(plate, { id: 'elsewhere' })], TILE, { x: 0, y: 0 }, [{ id: 'door', side: 'e', line: 100, from: 36, to: 40, type: 'open', inOnly: false, leads: null, needs: null }]);
    const r = new Run(w, 30, 40);
    const states = () => [key.id, 'door', 'elsewhere', plate.id].map((id) => stateOf(w.signals, id));
    r.hold({}, 0.1);
    expect(states()).toEqual(['waits', 'waits', null, null]);
    r.hold({ move: -1 }, 3, (c) => c.x < 21);
    r.hold({}, 0.1);
    expect(states()).toEqual(['on', 'on', null, null]);
    r.hold({ move: -1 }, 1);
    expect(states()).toEqual(['on', 'waits', null, null]);
  });

  it('what is wired from an item waits for it, and what is wired from nothing goes by itself', () => {
    const key = item(70, 39);
    const [m, n] = [mover(3, 0, [[50, 20], [60, 20]]), mover(3, 0, [[50, 10], [60, 10]])];
    const w = world(100, 50, [floor(), key, m, n, wire(key, m), wire({ id: 'gone' }, n)]);
    new Run(w, 20, 40).hold({}, 0.5);
    expect(w.travel.movers.map((t) => t.x)).toEqual([50, expect.closeTo(52, 5)]);
  });
});

describe('a whole run', () => {
  const doc = createProject();
  const room = createRoom({ x: 0, y: 0, width: 100 * TILE, height: 50 * TILE }, 'layer', 'Room');

  it('starts afresh on respawn, whatever was pulled, and a held button does not pull again', () => {
    const lever = trigger('lever', 20, 39);
    const [m, door] = [mover(3, 0, [[50, 20], [60, 20]]), trapDoor(60, 30, 4)];
    const w = world(100, 50, [floor(), lever, m, door, wire(lever, m), wire(lever, door)]);
    const s = new PlaySession({ world: w, kit: kitWith(MOVES), exits: [], height: 2, screen: { width: 32, height: 18 }, zones: [], start: { x: 20, y: 40 } });
    expect(s.uses.use).toBe(true);
    const use = { ...s['controls'], use: true };
    s.advance(0);
    s.control(100, use);
    for (let t = 0; t <= 1000; t += 10) s.advance(t);
    expect(w.travel.movers[0]!.x).toBeGreaterThan(52);
    expect(w.travel.doors[0]!.open).toBe(true);
    s.respawn();
    expect([w.travel.movers[0]!.x, w.travel.movers[0]!.on, w.travel.doors[0]!.open, w.travel.doors[0]!.held, w.signals.triggers[0]!.on]).toEqual([50, false, false, false, false]);
    for (let t = 1000; t <= 2000; t += 10) s.advance(t);
    expect(w.signals.triggers[0]!.on).toBe(false);
    expect(w.travel.movers[0]!.x).toBe(50);
  });

  it('leaves out what is not in the room, so nothing is there that is not drawn', () => {
    const away = mover(4, 0, [[20, 30], [140, 30]]);
    const lever = trigger('lever', 120, 39);
    const m = mover(4, 0, [[40, 30], [50, 30]]);
    const all = [floor(), away, lever, m, wire(lever, m)];
    expect(inPlay(room, all, 2 * TILE)).not.toContain(away);
    const setup = setUpPlay(room, all, doc, []);
    expect(setup!.world.travel.movers.map((t) => t.id)).toEqual([m.id]);
    expect(setup!.world.travel.movers[0]!.on).toBe(true);
  });
});
