import { isBlock, isPlatform, isShape, isTerrain } from './terrain';
import type { LevelElement, Side, SurfaceKind, Surfaced } from './types';

/** What ground can be made of. Solid is the plain kind, stored as no type at all. */
export type GroundKind = 'solid' | SurfaceKind;

/** In the order of the keys 1 to 7. */
export const GROUND_KINDS: readonly GroundKind[] = ['solid', 'kill', 'water', 'breakable', 'crumbling', 'bumper', 'climbable'];

/** What a thin platform can be. */
export const PLATFORM_KINDS: readonly GroundKind[] = ['solid', 'breakable', 'crumbling'];

export const GROUND_LABELS: Record<GroundKind, string> = {
  solid: 'Solid',
  kill: 'Kill',
  water: 'Water',
  breakable: 'Breakable',
  crumbling: 'Crumbling',
  bumper: 'Bumper',
  climbable: 'Climbable',
};

/** From back to front: where pieces of different types overlap, the later one is drawn over the other and picked first. */
export const SURFACE_ORDER: readonly GroundKind[] = ['water', 'solid', 'climbable', 'breakable', 'crumbling', 'bumper', 'kill'];

/** What an element is made of. A type this build does not know counts as solid (and is kept). */
export function groundKind(e: LevelElement): GroundKind {
  const { surface } = e as Surfaced;
  return surface && GROUND_KINDS.includes(surface) ? surface : 'solid';
}

/** The kinds an element can be, or none if it is not ground. */
export function kindsFor(e: LevelElement): readonly GroundKind[] {
  return isBlock(e) || isShape(e) ? GROUND_KINDS : isPlatform(e) ? PLATFORM_KINDS : [];
}

/** The fields that make new ground this kind. */
export function surfaceFields(kind: GroundKind): Surfaced {
  return kind === 'solid' ? {} : { surface: kind };
}

/** The same piece made of something else; one that cannot be that kind is returned as it is. */
export function withSurface<T extends LevelElement>(e: T, kind: GroundKind): T {
  if (!kindsFor(e).includes(kind) || (groundKind(e) === kind && (kind !== 'solid' || !('surface' in e)))) return e;
  const { surface: _s, flow: _f, flowSpeed: _v, ...rest } = e as T & Surfaced;
  return { ...rest, ...surfaceFields(kind) } as unknown as T;
}

/** Water with a current running one way, or still water. Anything else is returned as it is. */
export function withFlow<T extends LevelElement>(e: T, flow: Side | null): T {
  if (!isTerrain(e) || groundKind(e) !== 'water' || ((e as Surfaced).flow ?? null) === flow) return e;
  const { flow: _, flowSpeed, ...rest } = e as T & Surfaced;
  return { ...rest, ...(flow && { flow, ...(flowSpeed !== undefined && { flowSpeed }) }) } as unknown as T;
}

/** How strong a current can be, in tiles a second. One that does not say is as strong as `start`. */
export const FLOW_SPEED = { start: 3, min: 0.5, max: 30, step: 0.5 };

/** How fast the current of a piece runs; 0 in still water. */
export function flowSpeedOf(e: LevelElement): number {
  const { flow, flowSpeed } = e as Surfaced;
  if (!flow || groundKind(e) !== 'water') return 0;
  return typeof flowSpeed === 'number' && Number.isFinite(flowSpeed) ? Math.max(FLOW_SPEED.min, Math.min(FLOW_SPEED.max, flowSpeed)) : FLOW_SPEED.start;
}

/** The same water with a current this strong. Still water, and anything else, is returned as it is. */
export function withFlowSpeed<T extends LevelElement>(e: T, speed: number): T {
  const flowSpeed = Math.max(FLOW_SPEED.min, Math.min(FLOW_SPEED.max, speed));
  const was = flowSpeedOf(e);
  return was === 0 || was === flowSpeed || !Number.isFinite(speed) ? e : { ...e, flowSpeed };
}
