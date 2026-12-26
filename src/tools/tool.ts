import type { Editor } from '../editor/editor';
import type { Probes } from '../geometry/smartSnap';
import type { DoorGhost } from '../render/doors';
import type { IconGhost } from '../render/items';
import type { TriggerGhost, WireDraft } from '../render/logic';
import type { HandleId } from '../geometry/handles';
import type { CalloutElement, Note, Rect, Room, Vec } from '../model/types';

/** What a gesture must not snap to: the rooms or parts being moved. */
export interface SnapExclude {
  rooms?: ReadonlySet<string>;
  parts?: ReadonlySet<string>;
}

/** Tools of the map, and tools of an open level. Select is in both. */
export type MapToolId = 'select' | 'room' | 'door' | 'icon' | 'text';
export type LevelToolId = 'select' | 'block' | 'slope' | 'platform' | 'eraser' | 'item' | 'figure' | 'moving' | 'obstacle' | 'arc' | 'route' | 'callout' | 'logic' | 'camera';
export type ToolId = MapToolId | LevelToolId;

/** The open level, as tools need it. */
export interface LevelFrame {
  room: Room;
  /** The map point the level is measured from; the tile grid starts here. */
  origin: Vec;
  /** Size of a tile, in map units. */
  tile: number;
}

/**
 * What shows resize handles: one single-part room (or one part while editing
 * parts), one icon or sticky note, or one piece of terrain in a level. Icons
 * stay square; `only` names the handles of a shape that has fewer.
 */
export type HandleTarget =
  | { kind: 'room'; roomId: string; partId: string; bounds: Rect }
  | { kind: 'item'; id: string; bounds: Rect; square: boolean }
  | { kind: 'element'; id: string; bounds: Rect; only?: readonly HandleId[] };

export interface ToolPointer {
  screen: Vec;
  world: Vec;
  /** Cmd on Mac, Ctrl elsewhere. */
  mod: boolean;
  shift: boolean;
  alt: boolean;
  /** Every map point passed since the last move, ending with `world`, for tools that draw by hand. */
  trail?: readonly Vec[];
}

/** What a tool may use. Tools change the document only through the editor's commands. */
export interface ToolHost {
  editor: Editor;
  snap(world: Vec, mod: boolean): Vec;
  /** The open level, or null on the map. */
  levelFrame(): LevelFrame | null;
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
  /** The line being drawn by hand, in map units: round some ground, or along a route. */
  setInk(points: readonly Vec[] | null, route?: boolean): void;
  /** Map units per screen pixel at the current zoom. */
  worldPerPixel(): number;
  setDoorGhost(g: DoorGhost | null): void;
  setIconGhost(g: IconGhost | null): void;
  /** Where the Player tool would place a figure: its feet, on the map. */
  setFigureGhost(at: Vec | null): void;
  /** What the Logic tool would place, and the wire it is drawing. */
  setTriggerGhost(g: TriggerGhost | null): void;
  setWireDraft(d: WireDraft | null): void;
  /** The zone a click with the Camera tool would place, measured from the level's origin. */
  setZoneGhost(box: Rect | null): void;
  /** In the neighbour view, the room next door at a map point, whose level can be opened from here. */
  neighbourAt(world: Vec): Room | null;
  /** Opens the in-place text box on a note. A new note is only added when its text is committed. */
  editText(note: Note, isNew: boolean): void;
  /** The same for a callout in the open level. */
  editCallout(callout: CalloutElement, isNew: boolean): void;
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
