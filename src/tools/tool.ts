import type { Editor } from '../editor/editor';
import type { Probes } from '../geometry/smartSnap';
import type { DoorGhost } from '../render/doors';
import type { IconGhost } from '../render/items';
import type { Note, Rect, Vec } from '../model/types';

/** What a gesture must not snap to: the rooms or parts being moved. */
export interface SnapExclude {
  rooms?: ReadonlySet<string>;
  parts?: ReadonlySet<string>;
}

export type ToolId = 'select' | 'room' | 'door' | 'icon' | 'text';

/**
 * What shows resize handles: one single-part room (or one part while editing
 * parts), or one icon or sticky note. Icons stay square.
 */
export type HandleTarget =
  | { kind: 'room'; roomId: string; partId: string; bounds: Rect }
  | { kind: 'item'; id: string; bounds: Rect; square: boolean };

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
  handleTarget(): HandleTarget | null;
  setMeasure(m: { rect: Rect; text: string } | null): void;
  setBlocked(ids: Iterable<string>): void;
  sizeLabel(r: Rect): string;
  /**
   * Snapping to other rooms' edges, corners and alignments. Only acts when
   * grid snapping is not in charge (guide mode, or Mod held in snap mode);
   * returns the offset to add to `r`.
   */
  smartSnap(r: Rect, probes: Probes, mod: boolean, exclude: SnapExclude): { dx: number; dy: number };
  /** Shows smart guides (and distances, if `gaps`) for a rectangle being dragged. */
  showGuides(r: Rect, probes: Probes, exclude: SnapExclude, gaps?: boolean): void;
  clearGuides(): void;
  setMarquee(r: Rect | null): void;
  /** Map units per screen pixel at the current zoom. */
  worldPerPixel(): number;
  setDoorGhost(g: DoorGhost | null): void;
  setIconGhost(g: IconGhost | null): void;
  /** Opens the in-place text box on a note. A new note is only added when its text is committed. */
  editText(note: Note, isNew: boolean): void;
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
  /** The pointer left the canvas (clear any hover preview). */
  leave?(host: ToolHost): void;
  readonly active: boolean;
}
