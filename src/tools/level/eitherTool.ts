import type { Tool, ToolHost, ToolId, ToolPointer } from '../tool';
import { drawsFree } from './tiles';

/**
 * One button, two ways of working: on tiles, or by hand. The Tiles /
 * Freehand toggle says which; Mod held at the start swaps them for one drag.
 */
export class EitherTool implements Tool {
  private now: Tool;

  constructor(
    readonly id: ToolId,
    private tiles: Tool,
    private free: Tool,
  ) {
    this.now = tiles;
  }

  get active(): boolean {
    return this.now.active;
  }

  down(p: ToolPointer, host: ToolHost): boolean {
    this.now = drawsFree(host, p.mod) ? this.free : this.tiles;
    return this.now.down(p, host);
  }

  move(p: ToolPointer, host: ToolHost): void {
    this.now.move(p, host);
  }

  up(p: ToolPointer, host: ToolHost): void {
    this.now.up(p, host);
  }

  cancel(host: ToolHost): void {
    this.now.cancel(host);
  }

  hoverCursor(): string {
    return 'crosshair';
  }
}
