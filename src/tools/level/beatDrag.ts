import { updateMarkup } from '../../commands/levels';
import { nearestAlong } from '../../geometry/lines';
import type { Beat, RouteElement, Vec } from '../../model/types';
import { beatRadius } from '../../render/markup';
import type { LevelFrame, ToolHost, ToolPointer } from '../tool';
import { toLocal } from './tiles';

const DRAG_THRESHOLD = 3;

/** The beat under the pointer. */
export function beatUnder(p: ToolPointer, f: LevelFrame, host: ToolHost): { route: RouteElement; beat: Beat } | null {
  return host.editor.levelIndex.beatAt(toLocal(f, p.world), beatRadius(f.tile / host.worldPerPixel()) * host.worldPerPixel());
}

/** A press on a beat, with the Select or the Route tool: it selects the beat, and dragging slides it along its route. */
export class BeatDrag {
  private dragged = false;

  constructor(
    private f: LevelFrame,
    private route: RouteElement,
    private beat: Beat,
    private screen: Vec,
    host: ToolHost,
  ) {
    host.editor.setElementSelection([route.id]);
    host.editor.selectBeat(beat.id);
  }

  move(p: ToolPointer, host: ToolHost): void {
    if (!this.dragged && Math.hypot(p.screen.x - this.screen.x, p.screen.y - this.screen.y) < DRAG_THRESHOLD) return;
    this.dragged = true;
    const { editor } = host;
    const { at } = nearestAlong(this.route.points, toLocal(this.f, p.world));
    const slide = (e: RouteElement): RouteElement => ({ ...e, beats: e.beats.map((b) => (b.id === this.beat.id ? { ...b, at } : b)) });
    editor.setPreview(updateMarkup(editor.doc, editor.activeSheetId, this.f.room.id, new Set([this.route.id]), (e) => (e.type === 'route' ? slide(e) : e), 'Move beat'));
  }

  up(host: ToolHost): void {
    if (host.editor.hasPreview) host.editor.commitPreview();
  }
}
