import { newId } from '../../model/ids';
import { surfaceFields } from '../../model/surfaces';
import type { BlockElement } from '../../model/types';
import type { LevelFrame, ToolHost, ToolPointer } from '../tool';
import { DrawTool } from './drawTool';
import { boxOf, TileStroke, tileAt, trimToRoom, type Tile } from './tiles';

type Gesture = { id: string; start: Tile; stroke: TileStroke | null };

/** Ground tool on tiles: drag to fill a box of tiles, Shift+drag to paint tile by tile, click for one tile. Trimmed to the room. */
export class BlockTool extends DrawTool<Gesture> {
  readonly id = 'block' as const;
  protected readonly label = 'Draw block';

  protected begin(p: ToolPointer, f: LevelFrame): Gesture {
    const start = tileAt(f, p.world);
    return { id: newId(), start, stroke: p.shift ? new TileStroke(start) : null };
  }

  protected shape(g: Gesture, p: ToolPointer, f: LevelFrame, host: ToolHost): BlockElement | null {
    const to = tileAt(f, p.world);
    g.stroke?.to(to);
    const rects = trimToRoom(f, g.stroke ? g.stroke.rects(f.tile) : [boxOf(f, g.start, to)]);
    return rects.length ? { id: g.id, type: 'block', rects, ...surfaceFields(host.editor.ground) } : null;
  }
}
