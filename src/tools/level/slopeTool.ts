import { EPS } from '../../geometry/rectRegion';
import { newId } from '../../model/ids';
import { elementBounds, slopeBetween } from '../../model/terrain';
import type { ShapeElement, Vec } from '../../model/types';
import type { LevelFrame, ToolHost, ToolPointer } from '../tool';
import { DrawTool } from './drawTool';
import { drawsFree, placePoint } from './tiles';

/**
 * Slope tool: drag from one end of the slope to the other, along the tiles or anywhere. Solid underneath, or above for a ceiling (F).
 * It makes a shape with three points, which the Select tool can then reshape.
 */
export class SlopeTool extends DrawTool<{ id: string; start: Vec }> {
  readonly id = 'slope' as const;
  protected readonly label = 'Draw slope';

  protected begin(p: ToolPointer, f: LevelFrame, host: ToolHost): { id: string; start: Vec } {
    return { id: newId(), start: placePoint(f, p.world, drawsFree(host, p.mod)) };
  }

  protected shape(g: { id: string; start: Vec }, p: ToolPointer, f: LevelFrame, host: ToolHost): ShapeElement | null {
    const slope = { id: g.id, ...slopeBetween(g.start, placePoint(f, p.world, drawsFree(host, p.mod)), host.editor.slopeCeiling) };
    const b = elementBounds(slope)!;
    return b.width > EPS && b.height > EPS ? slope : null;
  }
}
