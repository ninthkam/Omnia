import type { SheetIndex } from '../editor/sheetIndex';
import { levelOrigin } from '../model/levels';
import type { Id, Sheet, Vec } from '../model/types';
import type { Attempt } from '../play/trail';
import type { Theme } from '../themes/theme';
import { worldToScreen, type Camera } from '../view/camera';
import { drawCrosses, lineOf, strokeTrail, trailAlpha } from './trails';

/** The trails of a go: the passes of each room, and the size of a tile they were made at. */
export interface RunTrails {
  tile: number;
  rooms: ReadonlyMap<Id, readonly Attempt[]>;
}

/** The passes of one age in every room, in map units. */
interface Layer {
  path: Path2D;
  crosses: Vec[];
}

/**
 * The trails of every room on the world map. They follow the rooms, and one
 * that is hidden or deleted shows none. All lines of an age are drawn as one,
 * and put together again only when a room changes.
 */
export class MapTrails {
  private made: { trails: RunTrails; rooms: Sheet['rooms']; layers: Sheet['layers']; ages: Layer[] } | null = null;

  draw(ctx: CanvasRenderingContext2D, s: { camera: Camera; theme: Theme; width: number; height: number }, trails: RunTrails, sheet: Sheet, index: SheetIndex): void {
    if (this.made?.trails !== trails || this.made.rooms !== sheet.rooms || this.made.layers !== sheet.layers) {
      this.made = { trails, rooms: sheet.rooms, layers: sheet.layers, ages: together(trails, index) };
    }
    const { ages } = this.made;
    const zero = worldToScreen(s.camera, { x: 0, y: 0 });
    ctx.save();
    for (let age = ages.length - 1; age >= 0; age--) {
      const { path, crosses } = ages[age]!;
      ctx.globalAlpha = trailAlpha(age);
      strokeTrail(ctx, s.theme, path, zero, s.camera.zoom);
      // Smaller where rooms are small, so they do not cover them.
      const size = Math.max(3, Math.min(6, trails.tile * s.camera.zoom));
      const seen = crosses.map((p) => worldToScreen(s.camera, p)).filter((p) => p.x > -size && p.y > -size && p.x < s.width + size && p.y < s.height + size);
      drawCrosses(ctx, s.theme, seen, size, trailAlpha(age));
    }
    ctx.restore();
  }

  clear(): void {
    this.made = null;
  }
}

function together({ tile, rooms }: RunTrails, index: SheetIndex): Layer[] {
  const ages: Layer[] = [];
  for (const [id, attempts] of rooms) {
    const room = index.room(id);
    if (!room || !index.isVisible(id)) continue;
    const { x, y } = levelOrigin(room);
    attempts.forEach((a, i) => {
      const { path, crosses } = (ages[attempts.length - 1 - i] ??= { path: new Path2D(), crosses: [] });
      path.addPath(lineOf(a), new DOMMatrix([tile, 0, 0, tile, x, y]));
      if (a.died) crosses.push({ x: x + a.points.at(-2)! * tile, y: y + a.points.at(-1)! * tile });
    });
  }
  // A place nothing was put in is left out.
  return Array.from(ages, (layer) => layer ?? { path: new Path2D(), crosses: [] });
}
