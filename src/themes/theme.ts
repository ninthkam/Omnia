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
}
