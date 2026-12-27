import { createDoor } from '../commands/doors';
import { syncDoors } from '../geometry/doors';
import { ABILITIES } from '../model/characters';
import { newId } from '../model/ids';
import { tileSize } from '../model/levels';
import { createProject, createSheet } from '../model/project';
import type { AbilityId, ArcElement, BlockElement, CalloutElement, ChaserElement, CrusherElement, DroneElement, FigureElement, IconKind, ItemElement, LaunchPadElement, LevelElement, MineElement, MoverElement, Picture, PlatformElement, Project, Requirement, RollerElement, Room, RouteElement, RouteKind, ShapeElement, ShapePoint, Sheet, Side, SurfaceKind, Surfaced, TraceElement, TrapDoorElement, TriggerElement, TriggerKind, TurretElement, Vec, WindElement, WireElement, ZoneElement, ZoneKind } from '../model/types';
import { SAMPLE_SKETCH } from './sampleSketch';

/**
 * The sample level: one large room to play from the start menu, with every
 * kind of piece in it. It is a course on three floors, from easy to hard:
 * right along the top, left through the middle, and right along the bottom to
 * the door, which leads to a second room. Everything here is in level tiles, measured from the room's
 * top-left corner. `tests/support/sampleRun.ts` plays it from start to finish,
 * so change that along with it.
 */

export const SAMPLE_LEVEL_NAME = 'Proving Grounds (sample)';
export const SAMPLE_LEVEL_ROOM = 'The Course';

/** The size of the course, in tiles. */
const WIDTH = 120;
const HEIGHT = 60;

type At = readonly [number, number];
type Box = readonly [x: number, y: number, width: number, height: number];

/** Makes the pieces of a level from sizes in tiles. */
function builder(tile: number) {
  const at = ([x, y]: At): Vec => ({ x: x * tile, y: y * tile });
  const rect = ([x, y, width, height]: Box) => ({ x: x * tile, y: y * tile, width: width * tile, height: height * tile });
  /** A point as [x, y], or [x, y, 1] for a rounded one. */
  const point = ([x, y, smooth]: readonly number[]): ShapePoint => ({ ...at([x!, y!]), ...(smooth ? { smooth: true } : {}) });
  const id = newId;
  return {
    ground: (...boxes: Box[]): BlockElement => ({ id: id(), type: 'block', rects: boxes.map(rect) }),
    special: (surface: SurfaceKind, box: Box, more: Pick<Surfaced, 'flow' | 'flowSpeed'> = {}): BlockElement => ({ id: id(), type: 'block', rects: [rect(box)], surface, ...more }),
    shape: (points: readonly (readonly number[])[], surface?: SurfaceKind): ShapeElement => ({ id: id(), type: 'shape', points: points.map(point), ...(surface && { surface }) }),
    platform: (x: number, y: number, width: number): PlatformElement => ({ id: id(), type: 'platform', x: x * tile, y: y * tile, width: width * tile }),
    figure: (x: number, y: number): FigureElement => ({ id: id(), type: 'figure', ...at([x, y]) }),
    item: (kind: IconKind, x: number, y: number, label = '', more: Partial<Pick<ItemElement, 'givesRequirementId' | 'requirementId'>> & { size?: number } = {}): ItemElement => {
      const { size = 1.5, ...rest } = more;
      return { id: id(), type: 'item', kind, ...at([x, y]), size: size * tile, label, givesRequirementId: null, requirementId: null, ...rest };
    },
    mover: (width: number, height: number, path: readonly At[], more: Pick<MoverElement, 'loop' | 'speed'> = {}): MoverElement => ({ id: id(), type: 'mover', width: width * tile, height: height * tile, path: path.map(at), ...more }),
    roller: (size: number, path: readonly At[], speed?: number): RollerElement => ({ id: id(), type: 'roller', size: size * tile, path: path.map(at), ...(speed && { speed }) }),
    trapDoor: (x: number, y: number, width: number, hinge: 'left' | 'right'): TrapDoorElement => ({ id: id(), type: 'trapDoor', ...at([x, y]), width: width * tile, hinge }),
    launchPad: (x: number, y: number, width: number, aim: At): LaunchPadElement => ({ id: id(), type: 'launchPad', ...at([x, y]), width: width * tile, aim: at(aim) }),
    drone: (path: readonly At[], more: Pick<DroneElement, 'loop' | 'speed'> = {}): DroneElement => ({ id: id(), type: 'drone', size: tile, path: path.map(at), ...more }),
    mine: (x: number, y: number, toggle = false): MineElement => ({ id: id(), type: 'mine', ...at([x, y]), size: tile, ...(toggle && { toggle }) }),
    crusher: (x: number, y: number, size: number, way: Side, range: number): CrusherElement => ({ id: id(), type: 'crusher', ...at([x, y]), size: size * tile, way, range }),
    chaser: (x: number, y: number, range: number): ChaserElement => ({ id: id(), type: 'chaser', ...at([x, y]), size: tile, range }),
    turret: (x: number, y: number, range: number, speed: number): TurretElement => ({ id: id(), type: 'turret', ...at([x, y]), size: tile, range, speed }),
    wind: (box: Box, way: Side, speed: number): WindElement => ({ id: id(), type: 'wind', ...rect(box), way, speed }),
    trigger: (kind: TriggerKind, box: Box): TriggerElement => ({ id: id(), type: 'trigger', kind, ...rect(box) }),
    wire: (from: LevelElement, to: { id: string }, text = ''): WireElement => ({ id: id(), type: 'wire', from: from.id, to: to.id, text }),
    zone: (kind: ZoneKind, name: string, box: Box): ZoneElement => ({ id: id(), type: 'zone', kind, name, ...rect(box) }),
    arc: (from: At, top: At, to: At): ArcElement => ({ id: id(), type: 'arc', from: at(from), top: at(top), to: at(to) }),
    route: (kind: RouteKind, name: string, points: readonly (readonly number[])[], beats: readonly (readonly [number, string])[] = []): RouteElement => ({ id: id(), type: 'route', kind, name, points: points.map(point), beats: beats.map(([where, text]) => ({ id: id(), at: where, text })) }),
    note: (spot: At, to: At, text: string, idea = false): CalloutElement => ({ id: id(), type: 'callout', ...at(spot), to: at(to), text, size: tile * 0.7, ...(idea && { idea }) }),
    photo: (picture: Picture, box: Box): TraceElement => ({ id: id(), type: 'trace', pictureId: picture.id, ...rect(box), turns: 0, opacity: 0.5, front: false }),
  };
}

type Builder = ReturnType<typeof builder>;

/** The walls, floors and what holds the three floors apart. */
function frame(b: Builder): LevelElement[] {
  return [
    // Between the top and the middle, with a pit, a crumbling bridge, a wide pit and the way down cut out.
    b.ground([0, 16, 32, 4], [32, 19, 6, 1], [38, 16, 12, 4], [50, 19, 9, 1], [59, 16, 33, 4], [92, 19, 16, 1], [108, 16, 5, 4], [118, 16, 2, 4]),
    // Between the middle and the bottom, with the way down at its far left.
    b.ground([0, 38, 2, 4], [7, 38, 37, 4], [44, 40, 16, 2], [60, 38, 60, 4]),
  ];
}

/** Right along the top: moving about, and ground that does something. */
function top(b: Builder): LevelElement[] {
  return [
    b.figure(4, 16),
    b.item('npc', 7.5, 15.25, 'Guide'),
    b.note([4, 13.6], [7.5, 7], 'Press Return to play. Arrows or A and D move, Space jumps, Shift runs. Every note here goes away with H.'),
    b.shape([[8.5, 17], [12, 15.4, 1], [15, 14.6, 1], [18, 15.4, 1], [21, 17]]),
    b.shape([[21, 16], [28, 13], [28, 16]]),
    b.ground([28, 13, 4, 3]),
    b.special('kill', [32, 18, 6, 1]),
    b.arc([31.5, 13], [36, 9], [40.5, 16]),
    b.note([36, 9], [28, 7], 'Omnia tries each jump arc with your character. This one works.'),
    // A way up over thin platforms, off the main route.
    b.platform(41, 12.5, 3),
    b.platform(45, 9, 3),
    b.platform(41, 5.5, 3),
    b.item('collectible', 42.5, 4.5, 'Old coin'),
    b.route('secret', 'Coin', [[40, 15], [42.5, 11.5, 1], [46.5, 8, 1], [42.5, 4.5]]),
    b.special('kill', [50, 18, 9, 1]),
    ...[50, 53, 56].map((x) => b.special('crumbling', [x, 16, 3, 1])),
    b.note([54.5, 16], [54.5, 11.5], 'Crumbling ground falls soon after you step on it. Keep going.'),
    // A bumper, and a wall too high to jump.
    b.special('bumper', [62, 15, 3, 1]),
    b.ground([67, 10, 5, 6]),
    b.note([63.5, 15], [60, 7], 'A bumper throws you higher than a jump does.'),
    // A wall that only a dash gets through.
    b.ground([78, 0, 2, 12]),
    b.special('breakable', [78, 12, 2, 4]),
    b.note([78, 13.5], [72, 5.5], 'Dash into cracked ground (X) to break it.'),
    b.item('save', 82.5, 15.25),
    // Two facing walls.
    b.ground([86, 0, 2, 12]),
    b.ground([92, 5, 3, 14]),
    b.item('hazard', 85, 1.2, 'Falling stones'),
    b.note([95, 10], [101.5, 12.5], 'Jump from wall to wall to get up here. Then jump, and hold a second jump to glide over the spikes.'),
    b.arc([94.5, 5], [98.5, 1.2], [109, 16]),
    b.special('kill', [95, 18, 13, 1]),
    b.trapDoor(113, 16, 5, 'right'),
    b.note([115.5, 16], [114, 9], 'A trap door. The course goes on below.'),
  ];
}

/** Left through the middle: water, climbing, and things that move or are set off. */
function middle(b: Builder, deepBreath: Requirement): LevelElement[] {
  const lever = b.trigger('lever', [62, 28, 1, 1]);
  const ferry = b.mover(4, 0, [[58, 29], [46, 29]], { speed: 5 });
  const area = b.trigger('area', [27, 25, 3, 13]);
  const boulder = b.roller(2, [[42.5, 23], [38.5, 23], [36, 28], [21, 37], [9, 37]], 9);
  const plate = b.trigger('plate', [12, 37.75, 3, 0.25]);
  const hatch = b.trapDoor(2, 38, 5, 'left');
  return [
    // The pool, and the flooded tunnel out of it.
    b.special('water', [106, 30, 14, 8]),
    b.special('water', [98, 34.5, 8, 3.5], { flow: 'w', flowSpeed: 3 }),
    b.special('water', [92, 32, 6, 6], { flow: 'n', flowSpeed: 2 }),
    b.ground([98, 20, 8, 14.5]),
    b.item('upgrade', 116, 36.5, 'Deep Breath', { givesRequirementId: deepBreath.id }),
    b.note([116, 36], [112.7, 25], 'Swim down for the Deep Breath, and your air no longer runs out.'),
    b.item('health', 95, 36.8),
    b.note([102, 36], [102, 30], 'The current carries you.'),
    // The bank, and a climbable wall up from it.
    b.ground([84, 32, 8, 6]),
    b.special('climbable', [82, 23, 2, 15]),
    b.ground([76, 23, 6, 15]),
    b.note([84, 27], [91, 24.5], 'Hold C beside climbable ground, then go up.'),
    // A launch pad up to the ferry.
    b.launchPad(70, 38, 2, [-6, -11]),
    b.ground([60, 29, 6, 9]),
    b.note([71, 37.6], [71, 32], 'A launch pad throws you to the tip of its arrow.'),
    lever,
    ferry,
    b.wire(lever, ferry, 'starts'),
    b.note([62.5, 28], [56.5, 23.5], 'Pull the lever with E. A wire shows what it sets off.'),
    b.special('kill', [44, 39, 16, 1]),
    // A boulder rolls down behind you.
    b.ground([36, 29, 8, 9]),
    b.ground([37.5, 24, 6.5, 0.5]),
    b.shape([[20, 38], [36, 29], [36, 38]]),
    area,
    boulder,
    b.wire(area, boulder, 'rolls'),
    b.note([28.5, 30], [29, 22.5], 'Stepping in here lets the boulder go. Run!'),
    // The plate holds the way down open.
    plate,
    hatch,
    b.wire(plate, hatch, 'opens'),
    b.note([13.5, 37.75], [12.6, 33.3], 'The plate opens the trap door while something is on it. Wait on the door, and the boulder does it for you.'),
  ];
}

/** Right along the bottom: everything that is out to get you, then the way out. */
function bottom(b: Builder, redKey: Requirement, exit: { id: string }): LevelElement[] {
  const lock = b.item('lock', 99, 58.8, 'Red lock', { requirementId: redKey.id, size: 2 });
  const lift = b.mover(3, 0, [[102.5, 47], [102.5, 60]], { speed: 7 });
  const boss = b.item('boss', 113, 58, 'Warden', { size: 3 });
  return [
    b.item('save', 5, 59.25),
    b.mine(12, 59.5),
    b.mine(16, 58.6, true),
    b.note([16, 58], [12, 53.5], 'The second mine is safe until you have touched it once.'),
    b.drone([[24, 48], [24, 59]], { speed: 5 }),
    b.note([24, 49], [22, 45], 'A patrol drone never stops. Wait for it to pass.'),
    b.crusher(33, 45, 3, 's', 13),
    b.ground([31, 42, 4, 1.5]),
    b.note([34.5, 46], [41, 45], 'A crusher charges once it sees you. Run under it.'),
    // Two blocks going round over the spikes.
    b.special('kill', [40, 59, 14, 1]),
    b.mover(4, 1, [[42.5, 57.5], [51.5, 57.5], [47, 52.5]], { loop: true, speed: 4 }),
    b.note([47, 52], [51, 48], 'This one goes round and round. Ride it across.'),
    // A turret, and something to hide behind.
    b.turret(68, 44.5, 15, 7),
    b.ground([60, 57, 2, 3]),
    b.ground([72, 57, 2, 3]),
    b.item('enemy', 66, 59.25),
    b.note([68, 45], [69.5, 48], 'Its rockets follow you. Lead them into a wall.'),
    // The key, up in the wind, with a chase drone near it.
    b.ground([76, 42, 2, 14]),
    b.wind([79, 46, 5, 14], 'n', 10),
    b.ground([84, 50, 6, 1.5]),
    b.item('key', 87.5, 49, 'Red Key', { givesRequirementId: redKey.id }),
    b.chaser(94, 44, 9),
    b.note([81.5, 54], [70, 53.5], 'Glide in the wind and it lifts you up.'),
    b.note([93.5, 44], [85.5, 44.5], 'A chase drone. It cannot see through ground.'),
    b.route('return', 'Back down', [[88.8, 48.6], [90.7, 50, 1], [90.7, 58]]),
    // The lock starts the lift over the last wall.
    lock,
    lift,
    b.wire(lock, lift, 'calls'),
    b.ground([104, 48, 3, 12]),
    b.arc([100.5, 60], [103, 46], [105.5, 48]),
    b.note([99, 58], [97, 54], 'Too high to jump. The key opens the lock, and the lock calls the lift.'),
    b.item('miniBoss', 105.5, 47, 'Watcher', { size: 2 }),
    boss,
    b.item('currency', 109, 59.25),
    b.item('token', 116.5, 59.25),
    b.wire(boss, exit, 'opens the way out'),
    b.item('exit', 118.6, 55, 'Way out'),
    b.note([113, 56.5], [114, 51], 'There is no fighting yet: touching a boss beats it. That opens the door, so walk on through.'),
    b.note([107.8, 58.5], [108, 41.8], 'Flood this hall once the Warden is beaten.', true),
  ];
}

/** What explains the course as a whole. */
function overall(b: Builder, sketch: Picture): LevelElement[] {
  return [
    b.zone('follow', 'Top', [0, 0, WIDTH, 20]),
    b.zone('follow', 'Middle', [0, 20, WIDTH, 20]),
    b.zone('follow', 'Bottom', [0, 41, 86, 19]),
    b.zone('fixed', 'Last hall', [88, 42, 32, 18]),
    b.photo(sketch, [7, 21, 16, 8]),
    b.route(
      'intended',
      '',
      [[9, 13.5], [30, 11.5, 1], [64, 13], [70, 8.5, 1], [90, 13], [93.5, 3.5, 1], [115.5, 14.5], [115.5, 31], [113, 35.5, 1], [95, 36, 1], [80, 21.8, 1], [63, 27.5, 1], [40, 27.5, 1], [22, 36, 1], [4.5, 36.5], [4.5, 58], [36, 58], [47, 55.5, 1], [63, 55.5, 1], [73, 55.5, 1], [80.5, 58], [86, 48.5, 1], [96, 58], [102.5, 57], [105.5, 46.5, 1], [118, 58]],
      [[0, 'Move and jump'], [4, 'Wall jump and glide'], [8, 'Swim'], [10, 'Climb'], [12, 'Outrun the boulder'], [15.4, 'Dodge'], [24.25, 'Beat the Warden']],
    ),
  ];
}

/** The room beyond the way out. */
function lookout(b: Builder): LevelElement[] {
  return [b.ground([0, 12, 32, 4]), b.item('fastTravel', 10, 11.25), b.item('shop', 18, 11.25, 'Lamp seller'), b.note([18, 10.4], [14, 4], 'The end of the course. Now change it: move a ledge, try a slower character, and play it again.')];
}

/** A character with every ability. The last one is found on the way. */
function withEverything(project: Project, linked: Partial<Record<AbilityId, string>>): Project['characters'] {
  const [first] = project.characters;
  const abilities = Object.fromEntries(ABILITIES.map(({ id }) => [id, { on: true, requirementId: linked[id] ?? null }])) as (typeof first & object)['abilities'];
  return [{ ...first!, name: 'All-rounder', abilities }];
}

export function createSampleLevel(): Project {
  const project = createProject(SAMPLE_LEVEL_NAME);
  const cell = project.settings.grid.cellSize;
  const tile = tileSize(project.settings);
  const b = builder(tile);
  const deepBreath: Requirement = { id: newId(), name: 'Deep Breath', color: '#5ad1ff', kind: 'ability' };
  const redKey: Requirement = { id: newId(), name: 'Red Key', color: '#ff5c5c', kind: 'key' };
  const sketch: Picture = { id: newId(), ...SAMPLE_SKETCH };

  const base = createSheet('Proving Grounds');
  const layer = (name: string) => base.layers.find((l) => l.name === name)!.id;
  const room = (name: string, x: number, y: number, width: number, height: number, color: string, notes: string): Room => ({
    id: newId(), name, layerId: layer('Rooms'), regionId: null, groupId: null, level: null, color, tags: [], notes,
    parts: [{ id: newId(), type: 'rect', x: x * tile, y: y * tile, width: width * tile, height: height * tile }],
  });
  const course = room(SAMPLE_LEVEL_ROOM, 0, 0, WIDTH, HEIGHT, '#5ad1ff', 'Every kind of level piece, from easy to hard. Double-click the room and press Return to play.');
  const end = room('The Lookout', WIDTH, 48, 32, 16, '#ffc857', '');
  const door = (from: Room, side: Side, offset: number) => createDoor({ layerId: layer('Doors'), roomId: from.id, partId: from.parts[0]!.id, side, offset, width: cell });
  const exit = door(course, 'e', 14 * cell);
  const at = (r: Room, elements: LevelElement[]): Room => ({ ...r, level: { x: r.parts[0]!.x, y: r.parts[0]!.y, elements } });

  const sheet: Sheet = {
    ...base,
    rooms: [at(course, [...frame(b), ...top(b), ...middle(b, deepBreath), ...bottom(b, redKey, exit), ...overall(b, sketch)]), at(end, lookout(b))],
    doors: [exit, door(course, 'w', 3 * cell)],
  };
  return {
    ...project,
    requirements: [deepBreath, redKey],
    characters: withEverything(project, { waterBreath: deepBreath.id }),
    play: { ...project.play, lacks: [deepBreath.id] },
    pictures: [sketch],
    sheets: [{ ...sheet, doors: syncDoors(null, sheet, 'stay') ?? sheet.doors }],
  };
}
