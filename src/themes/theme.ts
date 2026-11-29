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
  };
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
  /** The selection box (marquee). */
  marquee: { stroke: string; fill: string };
  /**
   * Icons: crisp glyphs inside rooms, with a dark halo so they read on any
   * fill. An icon's own colour, if set, replaces `color`. Below `minPx` on
   * screen an icon is drawn as a dot.
   */
  icon: { color: string; halo: string; haloWidth: number; minPx: number; labelFont: string; labelSize: number; labelColor: string };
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
