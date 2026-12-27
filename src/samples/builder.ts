import { newId } from '../model/ids';
import type { ArcElement, BlockElement, CalloutElement, ChaserElement, CrusherElement, DroneElement, FigureElement, IconKind, ItemElement, LaunchPadElement, LevelElement, MineElement, MoverElement, Picture, PlatformElement, RollerElement, RouteElement, RouteKind, ShapeElement, ShapePoint, Side, SurfaceKind, Surfaced, TraceElement, TrapDoorElement, TriggerElement, TriggerKind, TurretElement, Vec, WindElement, WireElement, ZoneElement, ZoneKind } from '../model/types';

/** A place, and a box, in tiles. */
export type At = readonly [number, number];
export type Box = readonly [x: number, y: number, width: number, height: number];

/** Makes the pieces of the sample levels from sizes in tiles, measured from the top-left corner of the room. */
export function builder(tile: number) {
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

export type Builder = ReturnType<typeof builder>;
