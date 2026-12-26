import { newId } from '../../model/ids';
import { SEER_START } from '../../model/obstacles';
import type { LevelElement, Vec } from '../../model/types';
import type { LevelFrame, ToolHost, ToolPointer } from '../tool';
import { DrawTool } from './drawTool';
import { areaFrom, drawsFree, placeBy } from './tiles';

/** `dragged` is whether it has gone far enough to be more than a click. */
type Gesture = { id: string; world: Vec; screen: Vec; dragged: boolean };

/** Travel (screen px) before a press becomes a drag. */
const DRAG_THRESHOLD = 4;

/** Sizes to begin with, in tiles; see `SEER_START` for the others. */
const MINE = 1;
const DRONE = 1;

/**
 * Obstacles tool. A click places a mine, crusher, chase drone or turret (a drag moves it until it is let go),
 * a drag from where a patrol drone starts leads to its first stop, and a
 * dragged box is filled with wind.
 */
export class ObstacleTool extends DrawTool<Gesture> {
  readonly id = 'obstacle' as const;
  protected readonly label = 'Add obstacle';

  protected begin(p: ToolPointer): Gesture {
    return { id: newId(), world: p.world, screen: p.screen, dragged: false };
  }

  protected shape(g: Gesture, p: ToolPointer, f: LevelFrame, host: ToolHost): LevelElement | null {
    const { id, world } = g;
    g.dragged ||= Math.hypot(p.screen.x - g.screen.x, p.screen.y - g.screen.y) >= DRAG_THRESHOLD;
    const { editor } = host;
    const free = drawsFree(host, p.mod);
    const { tile } = f;
    /** The middle of something this large, in the tile under a point. */
    const middle = (at: Vec, size: number) => placeBy(f, at, { x: size / 2, y: size / 2 }, free);
    switch (editor.obstacleKind) {
      case 'mine': {
        const size = MINE * tile;
        return { id, type: 'mine', ...middle(p.world, size), size, ...(editor.mineToggle && { toggle: true }) } as LevelElement;
      }
      case 'crusher':
      case 'chaser':
      case 'turret': {
        const { obstacleKind: type } = editor;
        const size = SEER_START[type].size * tile;
        return { id, type, ...middle(p.world, size), size, ...(type === 'crusher' && { way: editor.crusherWay }) } as LevelElement;
      }
      case 'drone': {
        const size = DRONE * tile;
        const [from, to] = [middle(world, size), middle(p.world, size)];
        return { id, type: 'drone', size, path: Math.hypot(to.x - from.x, to.y - from.y) < tile / 4 ? [from] : [from, to] } as LevelElement;
      }
      case 'wind': {
        // A click is not a box.
        if (!g.dragged) return null;
        const r = areaFrom(f, world, p.world, free);
        return r.width < tile / 4 || r.height < tile / 4 ? null : ({ id, type: 'wind', ...r, way: editor.windWay } as LevelElement);
      }
    }
  }
}
