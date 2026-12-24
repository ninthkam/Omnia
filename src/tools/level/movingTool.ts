import { newId } from '../../model/ids';
import type { LevelElement, Vec } from '../../model/types';
import type { LevelFrame, ToolHost, ToolPointer } from '../tool';
import { DrawTool } from './drawTool';
import { boxOf, drawsFree, localBounds, placeBy, tileAt, type Tile } from './tiles';

type Gesture = { id: string; tile: Tile; world: Vec };

/** Sizes to begin with, in tiles. */
const PLATFORM_WIDTH = 3;
const BLOCK = 2;
const BALL = 2;
const PAD_WIDTH = 2;
/** A click makes a launch pad that throws this far straight up. */
const LAUNCH = 4;

/**
 * Moving things tool. Press where it starts and drag to where it goes: a
 * mover or a rolling object to its first stop, a launch pad to where it
 * throws the player, a trap door from its hinge to its other end. A click
 * places one on its own.
 */
export class MovingTool extends DrawTool<Gesture> {
  readonly id = 'moving' as const;
  protected readonly label = 'Add moving thing';

  protected begin(p: ToolPointer, f: LevelFrame): Gesture {
    return { id: newId(), tile: tileAt(f, p.world), world: p.world };
  }

  protected shape(g: Gesture, p: ToolPointer, f: LevelFrame, host: ToolHost): LevelElement | null {
    const free = drawsFree(host, p.mod);
    const { tile } = f;
    const { id } = g;
    /** The places the middle of something this large starts and is dragged to. */
    const travel = (width: number, height: number): Vec[] => {
      const by = { x: width / 2, y: height / 2 };
      const [from, to] = [placeBy(f, g.world, by, free), placeBy(f, p.world, by, free)];
      return Math.hypot(to.x - from.x, to.y - from.y) < tile / 4 ? [from] : [from, to];
    };
    switch (host.editor.movingKind) {
      case 'mover': {
        const block = host.editor.moverBody === 'block';
        const [width, height] = block ? [BLOCK * tile, BLOCK * tile] : [PLATFORM_WIDTH * tile, 0];
        return { id, type: 'mover', width, height, path: travel(width, height) } as LevelElement;
      }
      case 'roller':
        return { id, type: 'roller', size: BALL * tile, path: travel(BALL * tile, BALL * tile) } as LevelElement;
      case 'trapDoor': {
        const b = localBounds(f);
        const y = placeBy(f, g.world, { x: 0, y: 0 }, free).y;
        let [from, to] = [0, 0];
        if (free) {
          const [a, c] = [placeBy(f, g.world, { x: 0, y: 0 }, true).x, placeBy(f, p.world, { x: 0, y: 0 }, true).x];
          [from, to] = [Math.min(a, c), Math.max(a, c)];
          if (to - from < tile / 4) to = Math.min(from + tile, b.x + b.width);
        } else {
          const r = boxOf(f, g.tile, tileAt(f, p.world));
          [from, to] = [Math.max(r.x, b.x), Math.min(r.x + r.width, b.x + b.width)];
        }
        return { id, type: 'trapDoor', x: from, y, width: to - from, hinge: p.world.x < g.world.x ? 'right' : 'left' } as LevelElement;
      }
      case 'launchPad': {
        const width = PAD_WIDTH * tile;
        const foot = placeBy(f, g.world, { x: width / 2, y: 0 }, free);
        const to = placeBy(f, p.world, { x: foot.x, y: foot.y }, free, false);
        const aim = { x: to.x - foot.x, y: to.y - foot.y };
        // It takes a drag of a tile to aim, so a click is a plain one.
        const aimed = Math.hypot(p.world.x - g.world.x, p.world.y - g.world.y) >= tile && Math.hypot(aim.x, aim.y) >= tile / 2;
        return { id, type: 'launchPad', x: foot.x - width / 2, y: foot.y, width, aim: aimed ? aim : { x: 0, y: -LAUNCH * tile } } as LevelElement;
      }
    }
  }
}
