import { addElements } from '../../commands/levels';
import { newId } from '../../model/ids';
import type { FigureElement, ItemElement, LevelElement, Vec } from '../../model/types';
import type { LevelFrame, Tool, ToolHost, ToolId, ToolPointer } from '../tool';
import { drawsFree, placePoint, tileAt } from './tiles';

/**
 * What the tools that place one thing on a click share: it shows faintly
 * under the pointer, and a click adds it as one undo step and selects it. The
 * tool stays active, so several can be placed in a row.
 */
abstract class PlaceTool implements Tool {
  abstract readonly id: ToolId;
  readonly active = false;
  protected abstract readonly label: string;
  protected abstract make(p: ToolPointer, f: LevelFrame, host: ToolHost): LevelElement;
  protected abstract ghost(p: ToolPointer | null, f: LevelFrame | null, host: ToolHost): void;

  down(p: ToolPointer, host: ToolHost): boolean {
    const f = host.levelFrame();
    if (!f) return false;
    const { editor } = host;
    const made = this.make(p, f, host);
    if (editor.dispatch(addElements(editor.doc, editor.activeSheetId, f.room.id, [made], this.label))) editor.setElementSelection([made.id]);
    return false;
  }

  move(): void {}
  up(): void {}

  cancel(host: ToolHost): void {
    this.ghost(null, null, host);
  }

  hoverCursor(p: ToolPointer, host: ToolHost): string {
    this.ghost(p, host.levelFrame(), host);
    return 'copy';
  }

  leave(host: ToolHost): void {
    this.ghost(null, null, host);
  }
}

/** Item tool: fills one tile, or goes anywhere with Freehand on. */
export class ItemTool extends PlaceTool {
  readonly id = 'item' as const;
  protected readonly label = 'Add item';

  private spot(p: ToolPointer, f: LevelFrame, host: ToolHost): Vec {
    if (drawsFree(host, p.mod)) return placePoint(f, p.world, true);
    const t = tileAt(f, p.world);
    return { x: (t.col + 0.5) * f.tile, y: (t.row + 0.5) * f.tile };
  }

  protected make(p: ToolPointer, f: LevelFrame, host: ToolHost): ItemElement {
    return { id: newId(), type: 'item', kind: host.editor.itemKind, ...this.spot(p, f, host), size: f.tile, label: '', givesRequirementId: null, requirementId: null };
  }

  protected ghost(p: ToolPointer | null, f: LevelFrame | null, host: ToolHost): void {
    if (!p || !f) return host.setIconGhost(null);
    const at = this.spot(p, f, host);
    host.setIconGhost({ kind: host.editor.itemKind, x: at.x + f.origin.x, y: at.y + f.origin.y, size: f.tile });
  }
}

/** Player tool: a figure standing on the bottom of the tile under the pointer, or anywhere with Freehand on. */
export class FigureTool extends PlaceTool {
  readonly id = 'figure' as const;
  protected readonly label = 'Add player figure';

  private spot(p: ToolPointer, f: LevelFrame, host: ToolHost): Vec {
    if (drawsFree(host, p.mod)) return placePoint(f, p.world, true);
    const t = tileAt(f, p.world);
    return { x: (t.col + 0.5) * f.tile, y: (t.row + 1) * f.tile };
  }

  protected make(p: ToolPointer, f: LevelFrame, host: ToolHost): FigureElement {
    return { id: newId(), type: 'figure', ...this.spot(p, f, host) };
  }

  protected ghost(p: ToolPointer | null, f: LevelFrame | null, host: ToolHost): void {
    if (!p || !f) return host.setFigureGhost(null);
    const at = this.spot(p, f, host);
    host.setFigureGhost({ x: at.x + f.origin.x, y: at.y + f.origin.y });
  }
}
