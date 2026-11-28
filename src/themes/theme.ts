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
}
