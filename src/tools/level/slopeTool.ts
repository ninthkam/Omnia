import { EPS } from '../../geometry/rectRegion';
import { newId } from '../../model/ids';
import { slopeBetween } from '../../model/terrain';
import type { SlopeElement, Vec } from '../../model/types';
import type { LevelFrame, ToolHost, ToolPointer } from '../tool';
import { DrawTool } from './drawTool';
import { snapCorner } from './tiles';

/** Slope tool: drag from one end of the slope to the other. Solid underneath, or above for a ceiling (F). */
export class SlopeTool extends DrawTool<{ id: string; start: Vec }> {
  readonly id = 'slope' as const;
  protected readonly label = 'Draw slope';

  protected begin(p: ToolPointer, f: LevelFrame): { id: string; start: Vec } {
    return { id: newId(), start: snapCorner(f, p.world) };
  }

  protected shape(g: { id: string; start: Vec }, p: ToolPointer, f: LevelFrame, host: ToolHost): SlopeElement | null {
    const s = slopeBetween(g.start, snapCorner(f, p.world), host.editor.slopeCeiling);
    return s.width > EPS && s.height > EPS ? { id: g.id, ...s } : null;
  }
}
