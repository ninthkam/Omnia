import { shapeRings } from '../geometry/curves';
import { areaContains } from '../geometry/polygon';
import { rectContains } from '../geometry/rect';
import { elementBounds, isBlock, isPlatform, isShape } from '../model/terrain';
import type { LevelElement, Rect, Vec } from '../model/types';
import type { Piece } from '../play/pieces';
import { worldToScreen } from '../view/camera';
import { mixColor } from './color';
import type { LevelScene } from './level';
import { drawTerrain, type TerrainScene } from './terrain';

/**
 * Special ground while a level is played: crumbling pieces shake before they
 * go, and what has just gone flies apart in small bits.
 */

/** How long the bits are seen, in seconds. */
const BITS_SHOWN = 0.7;
/** At most about this many of them for one piece. */
const MOST_BITS = 70;
/** How far it shakes, in tiles, and how fast. */
const SHAKE = 0.05;
const SHAKES = 14;
/** How the bits fly, in tiles a second. */
const FALL = 34;
const APART = 5;

export function drawPieces(ctx: CanvasRenderingContext2D, s: LevelScene & TerrainScene, visible: readonly LevelElement[], changed: ReadonlyMap<string, Piece>, inside: Path2D, color: string): void {
  for (const e of visible) {
    const piece = changed.get(e.id);
    if (!piece) continue;
    if (!piece.gone) {
      const x = Math.sin(piece.age * SHAKES * Math.PI * 2) * SHAKE * s.tile;
      drawTerrain(ctx, { ...s, changed: undefined, origin: { x: s.origin.x + x, y: s.origin.y } }, [e], NONE, inside, () => undefined, color);
    } else if (piece.age < BITS_SHOWN) drawBits(ctx, s, e, piece, inside);
  }
}

const NONE: ReadonlySet<LevelElement> = new Set();

function drawBits(ctx: CanvasRenderingContext2D, s: LevelScene, e: LevelElement, piece: Piece, inside: Path2D): void {
  const { bits, size, middle } = bitsOf(e, s.tile);
  const look = s.theme.level.surfaces[piece.kind];
  const t = piece.age;
  const left = 1 - t / BITS_SHOWN;
  ctx.save();
  ctx.clip(inside, 'evenodd');
  ctx.globalAlpha = 1;
  ctx.fillStyle = mixColor(s.theme.canvas.background, look.color, Math.max(look.mix, 0.6));
  // Broken ground bursts apart; crumbled ground mostly drops.
  const apart = piece.kind === 'breakable' ? APART : APART / 5;
  bits.forEach((b, i) => {
    // Scattered, but the same at every frame.
    const [p, q] = [scatter(i * 2), scatter(i * 2 + 1)];
    const away = Math.max(-1, Math.min(1, (b.x - middle.x) / (size * 3))) + p * 1.4 - 0.7;
    const x = b.x + away * apart * t * s.tile;
    const y = b.y + ((FALL * t * t) / 2 - q * apart * t) * s.tile;
    const at = worldToScreen(s.camera, { x: x + s.origin.x, y: y + s.origin.y });
    const px = size * (0.6 + 0.5 * p) * left * s.camera.zoom;
    ctx.fillRect(at.x - px / 2, at.y - px / 2, px, px);
  });
  ctx.restore();
}

/** A number from 0 to 1 that looks random. */
const scatter = (i: number) => (Math.sin(i * 127.1 + 3.7) * 43758.5453) % 1 / 2 + 0.5;

interface Bits {
  tile: number;
  /** Their middles, measured from the level's origin. */
  bits: Vec[];
  size: number;
  middle: Vec;
}

const cache = new WeakMap<LevelElement, Bits>();

/** Small squares that fill a piece. */
function bitsOf(e: LevelElement, tile: number): Bits {
  const was = cache.get(e);
  if (was?.tile === tile) return was;
  const box: Rect = elementBounds(e) ?? { x: 0, y: 0, width: 0, height: 0 };
  const rings = isShape(e) ? shapeRings(e) : null;
  const holds = (p: Vec) => (rings ? areaContains(rings, p) : isBlock(e) ? e.rects.some((r) => rectContains(r, p)) : true);
  const height = isPlatform(e) ? tile * 0.4 : box.height;
  const size = Math.max(isPlatform(e) ? height : tile / 2, Math.sqrt((box.width * height) / MOST_BITS));
  const [cols, rows] = [Math.max(1, Math.round(box.width / size)), Math.max(1, Math.round(height / size))];
  const bits: Vec[] = [];
  for (let i = 0; i < cols * rows; i++) {
    const p = { x: box.x + ((i % cols) + 0.5) * (box.width / cols), y: box.y + (Math.floor(i / cols) + 0.5) * (height / rows) };
    if (holds(p)) bits.push(p);
  }
  const out = { tile, bits, size, middle: { x: box.x + box.width / 2, y: box.y + height / 2 } };
  cache.set(e, out);
  return out;
}
