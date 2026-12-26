import type { IconKind, SurfaceKind, RouteKind } from '../model/types';

/** A colour mixed part of the way toward another (e.g. muted fills, pale outlines). */
export interface ColorMix {
  color: string;
  /** 0 keeps the original colour, 1 is fully `color`. */
  amount: number;
}

/**
 * A theme is data: the look applied to the same map. Each build step adds the
 * fields it needs (rooms, doors, icons, labels...). Adding a theme never
 * changes the file format; a project only stores the theme id.
 */
export interface Theme {
  id: string;
  name: string;
  canvas: { background: string };
  grid: {
    color: string;
    opacity: number;
    /** Major lines are drawn this many times more opaque than minor lines. */
    majorBoost: number;
  };
  mapBounds: { outside: string; border: string };
  screenFrame: { color: string; labelColor: string; fill: string };
  cursor: { color: string };
  room: {
    /** Colour of rooms with no colour of their own (regions arrive in step 3). */
    color: string;
    fillOpacity: number;
    outlineWidth: number;
    cornerRadius: number;
    /**
     * Soft light around outlines, in screen pixels. Drawn as wide, faint
     * strokes under the outline (a real blur is far too slow for thousands
     * of rooms); null draws none.
     */
    glow: { width: number; opacity: number } | null;
    /** Fill colour mixed toward another colour (null fills in the room's own colour). */
    fillMix: ColorMix | null;
    /** Outline colour mixed toward another colour (null outlines in the room's own colour). */
    outlineMix: ColorMix | null;
  };
  /** Walls drawn where two rooms touch (null draws none). */
  wall: { color: string; width: number } | null;
  selection: { color: string; handleFill: string };
  overlap: { color: string; fillOpacity: number };
  measure: { background: string; text: string };
  /** Distinct colours offered for regions and rooms; new top-level regions take the next unused one. */
  regionPalette: string[];
  labels: {
    /** Region titles: bold capitals, sized by nesting depth (top level first). */
    regionFont: string;
    regionSizes: number[];
    regionHalo: string;
    /** Opacity of region titles (lower for quieter labels). */
    regionAlpha: number;
    roomFont: string;
    roomSize: number;
    roomColor: string;
  };
  /** Part edges while editing a room's parts. */
  partEdit: { color: string; dimOthers: number };
  /** Smart guides and distance labels while dragging. */
  guides: { color: string; text: string };
  /**
   * Doors: bars set into the wall. Each type also has its own shape (colour
   * is never the only difference): locked doors carry a padlock mark, gates a
   * diamond, one-way doors an arrow, breakable surfaces a jagged line, secret
   * passages a faint dotted line.
   */
  door: { color: string; thickness: number; glyph: number; secretOpacity: number };
  /**
   * An open level: thick walls round a clear surface, with the rooms around
   * it faded back. Sizes are in screen pixels.
   */
  level: {
    wallWidth: number;
    /** Strength of the room's colour behind the level. */
    fillOpacity: number;
    /** How far everything outside the room fades into the background (1 hides it). */
    outsideFade: number;
    /** The same for the levels next door, in the neighbour view. */
    neighbourFade: number;
    /** Door marks in the openings. */
    doorThickness: number;
    doorGlyph: number;
    labelSize: number;
    /** Solid ground: how much of the room's colour is in it, and the width of its edge. */
    solidMix: number;
    solidEdge: number;
    /** Thin platforms: thickness as a share of a tile, and the colour theirs leans toward. */
    platformThickness: number;
    platformTint: string;
    /** Special surfaces: each one's colour, how much of it is in the fill, and how solid the fill is. `mark` is the colour of cracks and waves, if not the same. */
    surfaces: Record<SurfaceKind, { color: string; mix: number; opacity: number; mark?: string }>;
    /** The player figure. */
    figure: string;
    /** Moving things and their paths, and how much of the colour is in the fill of the larger ones. */
    moving: string;
    movingMix: number;
    /** Wind. */
    wind: string;
    /** Triggers and wires. */
    logic: string;
    /** Camera zones. */
    camera: string;
    /** Markup: jumps, the three kinds of route, and callouts (`idea` is the line and tag of an alternative). */
    markup: { arc: string; routes: Record<RouteKind, string>; callout: { fill: string; line: string; text: string }; idea: string };
    /** Levels on the world map: ground is the room's colour moved toward another, and so are its edge and platforms. */
    mapGround: { toward: string; amount: number };
    mapEdge: { toward: string; amount: number };
    mapEdgeWidth: number;
    /** Special surfaces on the map: how far each one's colour moves toward `mapGround.toward`. */
    mapSurface: number;
  };
  /** The selection box (marquee). */
  marquee: { stroke: string; fill: string };
  /**
   * Icons: crisp glyphs inside rooms, with a dark halo so they read on any
   * fill. An icon's own colour, if set, replaces `color`. Below `minPx` on
   * screen an icon is drawn as a dot.
   */
  icon: {
    color: string;
    /** Each kind of icon in its own colour (null: all in `color`). An icon's own colour still wins. */
    kindColors: Partial<Record<IconKind, string>> | null;
    /** Glyphs are drawn at this share of the icon's size (smaller icons in busy themes). */
    scale: number;
    halo: string;
    haloWidth: number;
    minPx: number;
    labelFont: string;
    labelSize: number;
    labelColor: string;
  };
  /**
   * Text on the map. Labels are plain text (font sizes are in map units, so
   * they zoom with the map); sticky notes are cards. A sticky note smaller
   * than `pinPx` on screen is drawn as a pin; text smaller than `minTextPx`
   * is drawn as faint bars.
   */
  note: {
    font: string;
    labelColor: string;
    labelHalo: string;
    stickyColor: string;
    stickyText: string;
    stickyOpacity: number;
    pinPx: number;
    minTextPx: number;
  };
  /** Requirement tethers: dashed lines from locked doors and gates to the icons that give what they need. */
  tether: { width: number; dash: number[]; opacity: number; dot: number };
}
