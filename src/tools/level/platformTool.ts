import { EPS } from '../../geometry/rectRegion';
import { newId } from '../../model/ids';
import type { PlatformElement } from '../../model/types';
import type { LevelFrame, ToolPointer } from '../tool';
import { DrawTool } from './drawTool';
import { boxOf, localBounds, snapCorner, tileAt, type Tile } from './tiles';

type Gesture = { id: string; start: Tile; y: number };

/** Platform tool: drag sideways for a thin platform along the nearest tile line. */
export class PlatformTool extends DrawTool<Gesture> {
  readonly id = 'platform' as const;
  protected readonly label = 'Draw platform';

  protected begin(p: ToolPointer, f: LevelFrame): Gesture {
    return { id: newId(), start: tileAt(f, p.world), y: snapCorner(f, p.world).y };
  }

  protected shape(g: Gesture, p: ToolPointer, f: LevelFrame): PlatformElement | null {
    const r = boxOf(f, g.start, tileAt(f, p.world));
    const b = localBounds(f);
    const x = Math.max(r.x, b.x);
    const width = Math.min(r.x + r.width, b.x + b.width) - x;
    return width > EPS ? { id: g.id, type: 'platform', x, y: g.y, width } : null;
  }
}
