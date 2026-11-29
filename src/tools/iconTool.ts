import { addIcons, createIcon } from '../commands/items';
import { layerFor } from '../model/project';
import type { Vec } from '../model/types';
import type { Tool, ToolHost, ToolPointer } from './tool';

/**
 * Icon tool: shows the picked icon under the pointer and places it on click.
 * New icons are one cell wide, sit in the middle of a cell when snapping is
 * on, go on the Icons layer, and attach to the room they are dropped in. The
 * tool stays on, so several can be placed in a row.
 */
export class IconTool implements Tool {
  readonly id = 'icon' as const;
  readonly active = false;

  private spot(p: ToolPointer, host: ToolHost): { centre: Vec; size: number } {
    const size = host.editor.displayDoc.settings.grid.cellSize;
    const corner = host.snap({ x: p.world.x - size / 2, y: p.world.y - size / 2 }, p.mod);
    return { centre: { x: corner.x + size / 2, y: corner.y + size / 2 }, size };
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const { editor } = host;
    const { centre, size } = this.spot(p, host);
    const sheet = editor.activeSheet;
    const icon = createIcon({ layerId: layerFor(sheet, 'Icons', editor.activeLayerId), kind: editor.iconKind, x: centre.x, y: centre.y, size });
    editor.dispatch(addIcons(editor.doc, editor.activeSheetId, [icon]), { select: [icon.id] });
    return false;
  }

  move(): void {}
  up(): void {}
  cancel(host: ToolHost): void {
    host.setIconGhost(null);
  }

  hoverCursor(p: ToolPointer, host: ToolHost): string {
    const { centre, size } = this.spot(p, host);
    host.setIconGhost({ kind: host.editor.iconKind, x: centre.x, y: centre.y, size });
    return 'copy';
  }

  leave(host: ToolHost): void {
    host.setIconGhost(null);
  }
}
