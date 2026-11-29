import type { Editor } from '../editor/editor';
import type { Rect, Vec } from '../model/types';

export type ToolId = 'select' | 'room' | 'door' | 'icon' | 'text';

export interface ToolPointer {
  screen: Vec;
  world: Vec;
  /** Cmd on Mac, Ctrl elsewhere. */
  mod: boolean;
  shift: boolean;
  alt: boolean;
}

/** What a tool may use. Tools change the document only through the editor's commands. */
export interface ToolHost {
  editor: Editor;
  snap(world: Vec, mod: boolean): Vec;
  /** Current snap step in map units (also the smallest room size). */
  snapStep(): number;
  /** Which part of the screen frame is under a screen point. */
  hitFrame(screen: Vec): 'tab' | 'border' | null;
  setFrameHot(hot: boolean): void;
  /** Map rectangle to screen rectangle. */
  toScreenRect(r: Rect): Rect;
  /** What shows resize handles: one single-part room, or one part while editing parts. */
  handleTarget(): { roomId: string; partId: string; bounds: Rect } | null;
  setMeasure(m: { rect: Rect; text: string } | null): void;
  setBlocked(ids: Iterable<string>): void;
  sizeLabel(r: Rect): string;
}

/**
 * A tool is a small state machine driven by pointer events. A gesture shows a
 * live preview and commits exactly one command when it ends.
 */
export interface Tool {
  readonly id: ToolId;
  /** Returns true if the tool started a gesture and wants the pointer captured. */
  down(p: ToolPointer, host: ToolHost): boolean;
  move(p: ToolPointer, host: ToolHost): void;
  up(p: ToolPointer, host: ToolHost): void;
  cancel(host: ToolHost): void;
  /** CSS cursor while hovering (no gesture in progress). */
  hoverCursor(p: ToolPointer, host: ToolHost): string;
  readonly active: boolean;
}
