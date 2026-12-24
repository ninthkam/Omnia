import { addElements } from '../../commands/levels';
import { newId } from '../../model/ids';
import { cameraSize } from '../../model/levels';
import type { Rect, Vec, ZoneElement } from '../../model/types';
import type { LevelFrame, Tool, ToolHost, ToolPointer } from '../tool';
import { areaFrom, drawsFree, localBounds, placePoint, tileAt, toLocal, toWorldRect } from './tiles';

/** Travel (screen px) before a press becomes a drag. */
const DRAG_THRESHOLD = 4;
const REACH_PX = 6;

type State = { f: LevelFrame; id: string; world: Vec; screen: Vec; dragged: boolean; over: string | null } | null;

/**
 * Camera tool. A drag makes a zone of that size, and a click makes one that
 * is exactly one screen. A click on the edge or tag of a zone selects it.
 */
export class CameraTool implements Tool {
  readonly id = 'camera' as const;
  private state: State = null;

  get active(): boolean {
    return this.state !== null;
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    const f = host.levelFrame();
    if (!f) return false;
    host.setZoneGhost(null);
    this.state = { f, id: newId(), world: p.world, screen: p.screen, dragged: false, over: zoneUnder(p, f, host) };
    return true;
  }

  move(p: ToolPointer, host: ToolHost): void {
    const s = this.state;
    if (!s) return;
    const { editor } = host;
    s.dragged ||= Math.hypot(p.screen.x - s.screen.x, p.screen.y - s.screen.y) >= DRAG_THRESHOLD;
    if (!s.dragged) return;
    const r = areaFrom(s.f, s.world, p.world, drawsFree(host, p.mod));
    if (r.width < s.f.tile / 4 || r.height < s.f.tile / 4) {
      editor.cancelPreview();
      host.setMeasure(null);
      return;
    }
    editor.setPreview(add(host, s.f, s.id, r));
    const rect = toWorldRect(s.f, r);
    host.setMeasure({ rect, text: host.sizeLabel(rect) });
  }

  up(p: ToolPointer, host: ToolHost): void {
    const s = this.state;
    const { editor } = host;
    this.state = null;
    host.setMeasure(null);
    if (!s) return;
    if (s.dragged) {
      if (editor.hasPreview && editor.commitPreview()) editor.setElementSelection([s.id]);
    } else if (s.over) editor.setElementSelection([s.over]);
    else if (editor.dispatch(add(host, s.f, s.id, screenAt(p, s.f, host)))) editor.setElementSelection([s.id]);
  }

  cancel(host: ToolHost): void {
    this.state = null;
    host.setMeasure(null);
    host.setZoneGhost(null);
    host.editor.cancelPreview();
  }

  leave(host: ToolHost): void {
    host.setZoneGhost(null);
  }

  hoverCursor(p: ToolPointer, host: ToolHost): string {
    const f = host.levelFrame();
    const over = f && zoneUnder(p, f, host);
    host.setZoneGhost(f && !over ? screenAt(p, f, host) : null);
    return !f ? 'default' : over ? 'pointer' : 'crosshair';
  }
}

function zoneUnder(p: ToolPointer, f: LevelFrame, host: ToolHost): string | null {
  const px = host.worldPerPixel();
  return host.editor.levelIndex.zoneAt(toLocal(f, p.world), REACH_PX * px, px)?.id ?? null;
}

function add(host: ToolHost, f: LevelFrame, id: string, box: Rect) {
  const { editor } = host;
  const zone: ZoneElement = { id, type: 'zone', kind: editor.zoneKind, name: '', ...box };
  return addElements(editor.doc, editor.activeSheetId, f.room.id, [zone], 'Add camera zone');
}

/** One screen round the pointer. It is kept inside the room where it fits, and is in the middle of the room where it does not. */
function screenAt(p: ToolPointer, f: LevelFrame, host: ToolHost): Rect {
  const { width, height } = cameraSize(host.editor.displayDoc.settings);
  const room = localBounds(f);
  const free = drawsFree(host, p.mod);
  const t = tileAt(f, p.world);
  const at = free ? placePoint(f, p.world, true) : { x: (t.col + 0.5) * f.tile, y: (t.row + 0.5) * f.tile };
  const along = (middle: number, size: number, from: number, length: number) => {
    const wanted = size >= length ? from + (length - size) / 2 : Math.max(from, Math.min(from + length - size, middle - size / 2));
    return free ? wanted : Math.floor(wanted / f.tile + 1e-6) * f.tile;
  };
  return { x: along(at.x, width, room.x, room.width), y: along(at.y, height, room.y, room.height), width, height };
}
