import type { Vec } from '../model/types';
import { isFlat, outward, type Exit } from './exits';
import { newPiece, type Piece } from './pieces';
import type { Edge } from './playWorld';

/**
 * The gaps that doors leave in the walls of a level being played. The wall
 * across a gap is a gate, which is solid until the door lets the character
 * through (rooms.ts decides that). Behind it is a short passage with nothing
 * in it but its sides, so the character walks, falls or climbs into it as it
 * does anywhere else, until its middle is through. Measured in tiles.
 */

/** The wall across a doorway, or the sides of the passage behind it. */
export interface Gate {
  readonly id: string;
  readonly kind: 'gate';
  /** It is not in the way. */
  gone: boolean;
}

export interface Doorway {
  readonly exit: Exit;
  /** For a breakable door this is ground that breaks, so whatever breaks that breaks the door. */
  readonly gate: Gate | Piece;
  readonly sides: Gate;
  /** The edges of the gate. */
  readonly edges: readonly Edge[];
}

/** How far the passage goes. The character never gets further than half its height. */
const DEEP = 6;
const EPS = 1e-6;
/** Points this far beside the passage count as part of it, so its sides are made of what the wall under them is. */
const BESIDE = 0.1;
const INSIDE = 0.01;

/** Cuts the walls of a room at its doors. Those that lead nowhere stay wall. */
export function cutDoorways(walls: readonly Edge[], exits: readonly Exit[]): { edges: Edge[]; doorways: Doorway[] } {
  let edges = [...walls];
  const doorways = exits
    .filter((e) => e.leads !== null)
    .map((exit): Doorway => {
      const gate = exit.type === 'breakable' ? newPiece(exit.id, 'breakable') : gateOf(exit.id, false);
      const sides = gateOf(exit.id, true);
      const cut: Edge[] = [];
      edges = edges.flatMap((e) => cutAt(e, exit, gate, cut));
      edges.push(...cut, ...sidesOf(exit, sides));
      return { exit, gate, sides, edges: cut };
    });
  return { edges, doorways };
}

const gateOf = (id: string, gone: boolean): Gate => ({ id, kind: 'gate', gone });

/** What is left of a stretch of wall beside a door. The part across it goes to `cut`. */
function cutAt(e: Edge, exit: Exit, gate: Gate | Piece, cut: Edge[]): Edge[] {
  const flat = isFlat(exit.side);
  const inward = flat ? e.ny : e.nx;
  if (e.piece !== null || inward * outward(exit.side) > -1 + EPS) return [e];
  const [line, a, b] = flat ? [e.ay, e.ax, e.bx] : [e.ax, e.ay, e.by];
  if (Math.abs(line - exit.line) > EPS) return [e];
  const [from, to] = [Math.max(Math.min(a, b), exit.from), Math.min(Math.max(a, b), exit.to)];
  if (to - from < EPS) return [e];
  const part = (p: number, q: number): Edge => (flat ? { ...e, ax: p, bx: q } : { ...e, ay: p, by: q });
  const [first, last] = a < b ? [from, to] : [to, from];
  cut.push({ ...part(first, last), piece: gate });
  return [part(a, first), part(last, b)].filter((p) => Math.abs(p.bx - p.ax) + Math.abs(p.by - p.ay) > EPS);
}

function sidesOf({ side, line, from, to }: Exit, piece: Gate): Edge[] {
  const end = line + outward(side) * DEEP;
  return isFlat(side)
    ? [{ ax: from, ay: line, bx: from, by: end, nx: 1, ny: 0, piece }, { ax: to, ay: line, bx: to, by: end, nx: -1, ny: 0, piece }]
    : [{ ax: line, ay: from, bx: end, by: from, nx: 0, ny: 1, piece }, { ax: line, ay: to, bx: end, by: to, nx: 0, ny: -1, piece }];
}

/** A point in a passage as the place in the room it opens from, so water, currents and climbable walls carry on into it. Any other point as it is. */
export function fromDoorway(doorways: readonly Doorway[], p: Vec): Vec {
  for (const { exit } of doorways) {
    const flat = isFlat(exit.side);
    const [across, along] = flat ? [p.y, p.x] : [p.x, p.y];
    const way = outward(exit.side);
    const beyond = (across - exit.line) * way;
    if (beyond <= 0 || beyond > DEEP || along < exit.from - BESIDE || along > exit.to + BESIDE) continue;
    const edge = exit.line - way * INSIDE;
    return flat ? { x: p.x, y: edge } : { x: edge, y: p.y };
  }
  return p;
}

/** Opens or shuts a door. A breakable one that is broken stays so in `changed`, whatever is done here. */
export function setOpen(d: Doorway, open: boolean): void {
  d.gate.gone = open;
  d.sides.gone = !open;
}
