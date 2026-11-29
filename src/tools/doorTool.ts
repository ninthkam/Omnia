import { addDoors, createDoor } from '../commands/doors';
import { getTheme } from '../themes';
import { placementAt } from './doorPlacement';
import type { Tool, ToolHost, ToolPointer } from './tool';

/**
 * Door tool: hover near a room's wall to see where the door would go, click
 * to place it. Its direction comes from the wall. A door on a wall shared by
 * two rooms connects them; on any other wall it is an exit. New doors use the
 * type picked for the tool, are one cell wide, and go on the Doors layer.
 */
export class DoorTool implements Tool {
  readonly id = 'door' as const;
  readonly active = false;

  down(p: ToolPointer, host: ToolHost): boolean {
    const { editor } = host;
    const width = editor.displayDoc.settings.grid.cellSize;
    const place = placementAt(host, p.world, width, p.mod);
    if (!place) {
      editor.say("Click a room's wall to put a door on it");
      editor.dispatch(null);
      return false;
    }
    if (!place.ok) {
      editor.say('Doors on the same wall cannot overlap');
      editor.dispatch(null);
      return false;
    }
    const sheet = editor.activeSheet;
    const layer = sheet.layers.find((l) => l.name === 'Doors') ?? sheet.layers.find((l) => l.id === editor.activeLayerId)!;
    const door = createDoor({ layerId: layer.id, ...place.attach, type: editor.doorType });
    editor.dispatch(addDoors(editor.doc, editor.activeSheetId, [door]), { select: [door.id] });
    host.setDoorGhost(null);
    return false;
  }

  move(): void {}
  up(): void {}
  cancel(host: ToolHost): void {
    host.setDoorGhost(null);
  }

  hoverCursor(p: ToolPointer, host: ToolHost): string {
    const { editor } = host;
    const width = editor.displayDoc.settings.grid.cellSize;
    const place = placementAt(host, p.world, width, p.mod);
    if (!place) {
      host.setDoorGhost(null);
      return 'crosshair';
    }
    const theme = getTheme(editor.displayDoc.settings.themeId);
    host.setDoorGhost({ seg: place.seg, type: editor.doorType, direction: 'out', color: theme.door.color, ok: place.ok });
    return place.ok ? 'copy' : 'not-allowed';
  }

  leave(host: ToolHost): void {
    host.setDoorGhost(null);
  }
}
