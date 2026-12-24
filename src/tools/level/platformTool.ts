import { EPS } from '../../geometry/rectRegion';
import { newId } from '../../model/ids';
import { PLATFORM_KINDS, surfaceFields } from '../../model/surfaces';
import type { PlatformElement, Vec } from '../../model/types';
import type { LevelFrame, ToolHost, ToolPointer } from '../tool';
import { DrawTool } from './drawTool';
import { boxOf, drawsFree, localBounds, placePoint, tileAt, type Tile } from './tiles';

type Gesture = { id: string; tile: Tile; point: Vec };

/** Platform tool: drag sideways for a thin platform along the nearest tile line, or by hand from point to point. */
export class PlatformTool extends DrawTool<Gesture> {
  readonly id = 'platform' as const;
  protected readonly label = 'Draw platform';

  protected begin(p: ToolPointer, f: LevelFrame, host: ToolHost): Gesture {
    return { id: newId(), tile: tileAt(f, p.world), point: placePoint(f, p.world, drawsFree(host, p.mod)) };
  }

  protected shape(g: Gesture, p: ToolPointer, f: LevelFrame, host: ToolHost): PlatformElement | null {
    const { ground } = host.editor;
    const b = localBounds(f);
    let [from, to] = [0, 0];
    if (drawsFree(host, p.mod)) {
      const at = placePoint(f, p.world, true);
      [from, to] = [Math.min(g.point.x, at.x), Math.max(g.point.x, at.x)];
    } else {
      const r = boxOf(f, g.tile, tileAt(f, p.world));
      [from, to] = [Math.max(r.x, b.x), Math.min(r.x + r.width, b.x + b.width)];
    }
    return to - from > EPS ? { id: g.id, type: 'platform', x: from, y: g.point.y, width: to - from, ...surfaceFields(PLATFORM_KINDS.includes(ground) ? ground : 'solid') } : null;
  }
}
