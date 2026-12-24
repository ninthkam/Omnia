import { addElements } from '../../commands/levels';
import { groundFromStroke } from '../../geometry/freehand';
import { surfaceFields } from '../../model/surfaces';
import type { Vec } from '../../model/types';
import type { LevelFrame, Tool, ToolHost, ToolPointer } from '../tool';
import { toLocal } from './tiles';

/** Travel (screen px) between the points kept of a stroke. */
const STEP_PX = 1.5;

/**
 * The ground tool by hand: draw round the ground like a pencil on paper.
 * Letting go joins the end to the start, fills it in, tidies the line and
 * trims it to the room.
 */
export class PencilTool implements Tool {
  readonly id = 'block' as const;
  private gesture: { frame: LevelFrame; world: Vec[] } | null = null;

  get active(): boolean {
    return this.gesture !== null;
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const frame = host.levelFrame();
    if (!frame) return false;
    this.gesture = { frame, world: [p.world] };
    host.setInk(this.gesture.world);
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    const g = this.gesture;
    if (!g) return;
    const step = STEP_PX * host.worldPerPixel();
    for (const q of p.trail ?? [p.world]) {
      const last = g.world.at(-1)!;
      if (Math.hypot(q.x - last.x, q.y - last.y) >= step) g.world.push(q);
    }
    host.setInk(g.world);
  }

  up(_p: ToolPointer, host: ToolHost): void {
    const g = this.gesture;
    if (!g) return;
    this.gesture = null;
    host.setInk(null);
    const { editor } = host;
    const f = g.frame;
    const made = groundFromStroke(f.room.parts, f.origin, g.world.map((q) => toLocal(f, q)), host.worldPerPixel());
    if (typeof made === 'string') {
      editor.say(made === 'small' ? 'Draw round the ground you want, then let go to fill it in' : 'That was outside the room');
      editor.dispatch(null);
      return;
    }
    const ground = made.map((e) => ({ ...e, ...surfaceFields(editor.ground) }));
    if (editor.dispatch(addElements(editor.doc, editor.activeSheetId, f.room.id, ground, 'Draw ground'))) editor.setElementSelection(made.map((e) => e.id));
  }

  cancel(host: ToolHost): void {
    this.gesture = null;
    host.setInk(null);
  }

  hoverCursor(): string {
    return 'crosshair';
  }
}
