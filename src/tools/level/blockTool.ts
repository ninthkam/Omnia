import { newId } from '../../model/ids';
import type { BlockElement } from '../../model/types';
import type { LevelFrame, ToolPointer } from '../tool';
import { DrawTool } from './drawTool';
import { boxOf, TileStroke, tileAt, trimToRoom, type Tile } from './tiles';

type Gesture = { id: string; start: Tile; stroke: TileStroke | null };

/** Block tool: drag to fill a box of tiles, Shift+drag to paint tile by tile, click for one tile. Trimmed to the room. */
export class BlockTool extends DrawTool<Gesture> {
  readonly id = 'block' as const;
  protected readonly label = 'Draw block';

  protected begin(p: ToolPointer, f: LevelFrame): Gesture {
    const start = tileAt(f, p.world);
    return { id: newId(), start, stroke: p.shift ? new TileStroke(start) : null };
  }

  protected shape(g: Gesture, p: ToolPointer, f: LevelFrame): BlockElement | null {
    const to = tileAt(f, p.world);
    g.stroke?.to(to);
    const rects = trimToRoom(f, g.stroke ? g.stroke.rects(f.tile) : [boxOf(f, g.start, to)]);
    return rects.length ? { id: g.id, type: 'block', rects } : null;
  }
}
