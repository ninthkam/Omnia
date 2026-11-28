import type { Editor } from '../editor/editor';
import type { Vec } from '../model/types';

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
  hitScreenFrame(screen: Vec): boolean;
  setFrameHot(hot: boolean): void;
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
