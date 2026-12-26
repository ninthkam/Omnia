/**
 * The document model: plain, serialisable data only. No drawing code, no DOM,
 * no methods. Everything here is treated as immutable; only commands produce
 * new versions of it (see src/commands).
 *
 * Geometry is stored in abstract "map units". At 100% zoom one map unit is
 * one CSS pixel. The grid cell size is a number of map units, so changing the
 * cell size re-grids the map without moving anything drawn on it.
 *
 * Unknown fields found in a loaded file are kept on these objects and carried
 * through every edit (commands always copy with object spread).
 */

export type Id = string;

export interface Vec {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

// ---------------------------------------------------------------- settings --

export type GridStyle = 'lines' | 'dots';
export type GridMode = 'guide' | 'snap';
/** Snap increment as a fraction of a cell: 1 = full, 2 = half, 4 = quarter. */
export type SnapDivision = 1 | 2 | 4;

export interface GridSettings {
  visible: boolean;
  /** Size of one grid cell, in map units. */
  cellSize: number;
  /** A major line every N cells. 1 means no separate major lines. */
  majorEvery: number;
  style: GridStyle;
  /** Line or dot colour as #rrggbb; null means "use the theme's grid colour". */
  color: string | null;
  /** 0..1; null means "use the theme's grid opacity". */
  opacity: number | null;
  mode: GridMode;
  snapDivision: SnapDivision;
}

export interface ScaleSettings {
  /** Optional mapping of one grid cell to game pixels; null when unset. */
  gamePixelsPerCell: number | null;
  /** Level tiles along one grid cell (a whole number, 1 to 16). Changing it re-grids levels; nothing drawn moves. */
  tilesPerCell: number;
  /** How tall the player figure is in levels, in tiles. */
  playerHeight: number;
  /** How much of a level one camera view shows, in tiles. The map's screen frame has a size of its own. */
  cameraWidth: number;
  cameraHeight: number;
}

export type OverlapPolicy = 'flag' | 'block';

/**
 * Where a door goes when its room is resized: 'stay' keeps it where it is on
 * the map (it moves only when the wall's end reaches it); 'scale' keeps it at
 * the same fraction along its wall.
 */
export type DoorResize = 'stay' | 'scale';

export interface ProjectSettings {
  themeId: string;
  grid: GridSettings;
  scale: ScaleSettings;
  overlapPolicy: OverlapPolicy;
  /** Draw room names inside rooms when they fit on screen. */
  showRoomNames: boolean;
  doorResize: DoorResize;
}

// ------------------------------------------------------------------- parts --

/**
 * One piece of a room's geometry. Tagged by `type` so new shapes (diagonal,
 * curved, jagged) can be added later as new union members without migrating
 * existing files. v1 has rectangles only.
 */
export interface RectPart {
  id: Id;
  type: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Part = RectPart;

// ------------------------------------------------------------------- items --
// Rooms and the item types below are defined minimally now so the file layout
// is fixed from the start; each build step fills in its own fields.

/**
 * Something drawn in a level. Tagged by `type`, like parts, so new kinds can
 * be added without migrating files; positions are in map units from the
 * level's `x`, `y`. Elements of a type a build does not know are kept as they
 * are.
 */
export interface LevelElement {
  id: Id;
  type: string;
}

/**
 * What ground is made of, when it is not plain solid: a kill floor (spikes,
 * lava), water, blocks that break or crumble, a bumper that throws the
 * player off, or ground that can be climbed.
 */
export type SurfaceKind = 'kill' | 'water' | 'breakable' | 'crumbling' | 'bumper' | 'climbable';

/** Ground and platforms can be a special surface; without `surface` they are solid. */
export interface Surfaced {
  surface?: SurfaceKind;
  /** Water only: the way its current runs. */
  flow?: Side;
  /** How fast it runs, in tiles a second. Without it the current is a gentle one. */
  flowSpeed?: number;
}

/** Ground made of rectangles that never overlap each other. One stroke is one block, whatever its shape. */
export interface BlockElement extends LevelElement, Surfaced {
  type: 'block';
  rects: Rect[];
}

/** A point of a shape. Edges run straight to a sharp point and curve through a rounded (`smooth`) one. */
export interface ShapePoint extends Vec {
  smooth?: boolean;
}

/**
 * Ground of any shape: a ring of points, in either direction, the last
 * joined to the first, and rings for the holes in it. Slopes are shapes with
 * three sharp points.
 */
export interface ShapeElement extends LevelElement, Surfaced {
  type: 'shape';
  points: ShapePoint[];
  holes?: ShapePoint[][];
}

/** A thin platform to jump up through. `y` is the surface you stand on. */
export interface PlatformElement extends LevelElement, Surfaced {
  type: 'platform';
  x: number;
  y: number;
  width: number;
}

export type TerrainElement = BlockElement | ShapeElement | PlatformElement;

/**
 * Something to find in a level (a pickup, an enemy, a lock, an exit). `x`,
 * `y` is its centre and `size` its width and height. It is only in the level;
 * one that shows on the map as well is an `Icon` instead.
 */
export interface ItemElement extends LevelElement {
  type: 'item';
  kind: IconKind;
  x: number;
  y: number;
  size: number;
  label: string;
  /** The key or ability the player gets here. */
  givesRequirementId: Id | null;
  /** For a lock: the key or ability it asks for. */
  requirementId: Id | null;
  /** Colour override as #rrggbb, for one that is or was a map icon. */
  color?: string | null;
}

/** The player, to show scale. `x`, `y` is where the feet stand; the height is one setting for the whole world. */
export interface FigureElement extends LevelElement {
  type: 'figure';
  x: number;
  y: number;
}

/**
 * A platform or block that travels. `path` holds the places its middle stops
 * at, starting where it rests; with one there is nowhere to go yet. A
 * `height` of 0 is a thin platform, whose path runs along its top.
 */
export interface MoverElement extends LevelElement {
  type: 'mover';
  width: number;
  height: number;
  path: Vec[];
  /** Goes round from the last stop to the first; without it, back and forth. */
  loop?: boolean;
  /** Tiles a second; without it, the usual speed (see `speedOf`). */
  speed?: number;
}

/** A ball, and the route its middle rolls along, one way. */
export interface RollerElement extends LevelElement {
  type: 'roller';
  size: number;
  path: Vec[];
  /** As for a mover. */
  speed?: number;
}

/** A thin door in a floor that swings down from its hinge. `x`, `y` is its left end, at floor level. */
export interface TrapDoorElement extends LevelElement {
  type: 'trapDoor';
  x: number;
  y: number;
  width: number;
  hinge: 'left' | 'right';
}

/** A pad that throws the player. `x`, `y` is its left end, on the ground; `aim` is where the arrow ends, from the middle of its foot. */
export interface LaunchPadElement extends LevelElement {
  type: 'launchPad';
  x: number;
  y: number;
  width: number;
  aim: Vec;
}

/** A drone that patrols a path, back and forth or in a loop. Touching it is deadly. */
export interface DroneElement extends LevelElement {
  type: 'drone';
  size: number;
  path: Vec[];
  /** As for a mover. */
  loop?: boolean;
  speed?: number;
}

export type MovingElement = MoverElement | RollerElement | TrapDoorElement | LaunchPadElement | DroneElement;

/** A mine, deadly to touch. `x`, `y` is its middle. */
export interface MineElement extends LevelElement {
  type: 'mine';
  x: number;
  y: number;
  size: number;
  /** Safe until it has been touched once. */
  toggle?: boolean;
}

/** What a crusher, a chase drone and a rocket turret share. `x`, `y` is the middle, and `size` the width and height. */
interface SeeingElement extends LevelElement {
  x: number;
  y: number;
  size: number;
  /** How far it sees, in tiles; without it, as usual for its kind (see `sightOf`). */
  range?: number;
  /** How fast it, or its rocket, goes, in tiles a second; without it, as usual for its kind. */
  speed?: number;
}

/** A heavy block that charges at whoever comes in front of its one deadly face, then goes back. */
export interface CrusherElement extends SeeingElement {
  type: 'crusher';
  /** Where its deadly face is, which is the way it charges. */
  way: Side;
}

/** A drone that follows whoever it sees. Touching it is deadly. */
export interface ChaserElement extends SeeingElement {
  type: 'chaser';
}

/** A turret that fires rockets at whoever it sees. Only the rockets are deadly. */
export interface TurretElement extends SeeingElement {
  type: 'turret';
}

export type SeerElement = CrusherElement | ChaserElement | TurretElement;

/** A box of wind that pushes the player. */
export interface WindElement extends LevelElement {
  type: 'wind';
  x: number;
  y: number;
  width: number;
  height: number;
  /** Which way it blows. */
  way: Side;
  /** Tiles a second; without it, the usual strength (see `windSpeed`). */
  speed?: number;
}

/**
 * Markup: what explains a level instead of being in it. It is not shown on
 * the world map.
 */

/** A jump, from take-off to landing. `top` is its highest point, which also sets how it leans. */
export interface ArcElement extends LevelElement {
  type: 'arc';
  from: Vec;
  top: Vec;
  to: Vec;
}

export type RouteKind = 'intended' | 'secret' | 'return';

/** Something that happens along a route. `at` is its place along it: 2.5 is half way from point 2 to point 3. */
export interface Beat {
  id: Id;
  at: number;
  text: string;
}

/** The way the player goes, as a line through `points`. Beats number themselves in the order they come. */
export interface RouteElement extends LevelElement {
  type: 'route';
  kind: RouteKind;
  name: string;
  points: ShapePoint[];
  beats: Beat[];
}

/** A comment about the spot at `x`, `y`. The leader line runs from there to `to`, where the text is. `size` is the text's. */
export interface CalloutElement extends LevelElement {
  type: 'callout';
  x: number;
  y: number;
  to: Vec;
  text: string;
  size: number;
  /** An alternative, not how the level is. */
  idea?: boolean;
}

export type MarkupElement = ArcElement | RouteElement | CalloutElement;

/** Logic: what the player sets off, and what happens then. */

export type TriggerKind = 'lever' | 'plate' | 'area';

/** Something the player sets off: a lever to hit, a plate to stand on, or an area to walk into. A lever and a plate stand on the bottom of their box. */
export interface TriggerElement extends LevelElement {
  type: 'trigger';
  kind: TriggerKind;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Joins a trigger (or an item, such as a boss) to what it sets off: something
 * that moves, another item, or a door in the room's wall. It holds only the
 * ids of its ends, so it follows them anywhere. `text` says when, or how.
 */
export interface WireElement extends LevelElement {
  type: 'wire';
  from: Id;
  to: Id;
  text: string;
}

export type ZoneKind = 'follow' | 'fixed';

/**
 * How the camera behaves while the player is in a box. Follow: it follows the
 * player, and never shows past the box. Fixed: it holds one still view, on
 * the middle of the box. A view is as large as the world's camera size.
 */
export interface ZoneElement extends LevelElement {
  type: 'zone';
  kind: ZoneKind;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * A photo of a sketch to draw over. Only for the person drawing: it is never
 * on the map or in an exported picture. The picture itself is in the world's
 * `pictures`, so copies of a room share it.
 */
export interface TraceElement extends LevelElement {
  type: 'trace';
  pictureId: Id;
  /** The box it fills, after turning. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Quarter turns to the right. */
  turns: number;
  opacity: number;
  /** Drawn over the ground instead of behind it. */
  front: boolean;
}

/**
 * The side-view level inside a room. The room's outline is its boundary and
 * the room's doors are its openings, so neither is stored here.
 *
 * `x`, `y` is the map point the level's contents are measured from. It moves
 * with the room, and stays where it is when the room is resized.
 */
export interface Level {
  x: number;
  y: number;
  elements: LevelElement[];
}

export interface Room {
  id: Id;
  name: string;
  layerId: Id;
  regionId: Id | null;
  groupId: Id | null;
  /** Colour override as #rrggbb; null inherits from the region. */
  color: string | null;
  /** Free-form labels for finding and filtering rooms (outliner, step 4). */
  tags: string[];
  /** Design notes about the room. */
  notes: string;
  parts: Part[];
  /** The level inside the room; null until something is drawn in it. */
  level: Level | null;
}

/** A named, coloured set of rooms. Regions nest to any depth through parentId. */
export interface Region {
  id: Id;
  name: string;
  parentId: Id | null;
  /** Colour override as #rrggbb; null inherits from the parent region. */
  color: string | null;
}

/** Rooms that move and copy together (editing only, no map meaning). One level: groups do not nest. */
export interface Group {
  id: Id;
  name: string;
}

/** A side of a rectangle part: north (top), east (right), south (bottom), west (left). */
export type Side = 'n' | 'e' | 's' | 'w';

export type DoorType = 'open' | 'locked' | 'breakable' | 'oneWay' | 'secret' | 'gate';

/**
 * A threshold set into a room's wall. It is attached by stable reference to
 * one side of one part (`partId` + `side`), so it follows the room through
 * moves, merges, detaches and copies. `offset` and `width` are measured
 * along that side in map units, from its start (the left end of a top or
 * bottom side, the top end of a left or right side).
 *
 * `roomId` (the room owning the part) and `toRoomId` (the room on the other
 * side of the wall, null for an exit) are kept up to date by every edit, so
 * the file records how the map connects.
 */
export interface Door {
  id: Id;
  layerId: Id;
  roomId: Id;
  partId: Id;
  side: Side;
  offset: number;
  width: number;
  type: DoorType;
  /** For locked doors and gates: the key or ability needed. */
  requirementId: Id | null;
  /** For one-way doors: 'out' passes from `roomId` out through the wall, 'in' passes into it. */
  direction: 'out' | 'in';
  toRoomId: Id | null;
}

/**
 * The built-in icon set. Stored by name, so a later custom icon set can add
 * names without changing files that use these; an unknown name is drawn as
 * a plain marker.
 */
export type IconKind =
  | 'enemy'
  | 'miniBoss'
  | 'boss'
  | 'upgrade'
  | 'health'
  | 'collectible'
  | 'key'
  | 'token'
  | 'currency'
  | 'save'
  | 'fastTravel'
  | 'shop'
  | 'npc'
  | 'hazard'
  | 'lock'
  | 'exit';

/** Where an icon is inside its room's level, on the map (it moves with the room), and how large. */
export interface IconPlace {
  x: number;
  y: number;
  size: number;
}

/**
 * A marker on the map (an enemy, an upgrade, a save point). `x`, `y` is its
 * centre and `size` its width and height, in map units.
 *
 * An icon dropped inside a room is attached to it (`roomId`) and moves with
 * it; the editor keeps this up to date after every edit. An icon can say
 * which key or ability the player gets there (`givesRequirementId`), which
 * is what requirement tethers are drawn to.
 */
export interface Icon {
  id: Id;
  layerId: Id;
  kind: IconKind;
  x: number;
  y: number;
  size: number;
  /** Colour override as #rrggbb; null uses the theme's icon colour. */
  color: string | null;
  label: string;
  roomId: Id | null;
  givesRequirementId: Id | null;
  /** For a lock: the key or ability it asks for. */
  requirementId?: Id | null;
  /** Its own place in the level; without one it is where it sits on the map. */
  inLevel?: IconPlace;
}

/** A free text label (an area name, a hint) or a sticky note (design reasoning). */
export type NoteKind = 'label' | 'sticky';

/**
 * Text on the map. `x`, `y` is the top-left corner. A label's box comes from
 * its text and font size; a sticky note is a card of `width` by `height`
 * (both 0 for labels). Like icons, a note dropped inside a room is attached
 * to it and moves with it.
 */
export interface Note {
  id: Id;
  layerId: Id;
  kind: NoteKind;
  x: number;
  y: number;
  text: string;
  /** Font size in map units. */
  size: number;
  width: number;
  height: number;
  /** Colour override as #rrggbb (label text, or the card); null uses the theme's. */
  color: string | null;
  roomId: Id | null;
}

/** A named ability (Double Jump) or key (Red Key) that a locked door or gate asks for. */
export interface Requirement {
  id: Id;
  name: string;
  color: string;
  kind: 'ability' | 'key';
}

/** Something the test character can do. Each later step of v3 adds its own. */
export type AbilityId = 'run' | 'jump' | 'wallSlide' | 'wallJump' | 'doubleJump' | 'dash' | 'glide' | 'climb' | 'swim' | 'swimDash' | 'waterBreath';

export interface AbilitySetting {
  on: boolean;
  /** The world's ability (or key) that gives it. Without that, the character cannot use it. */
  requirementId: Id | null;
}

/** How the test character of play mode moves (v3). Distances in level tiles, times in seconds; see model/characters.ts. */
export interface CharacterProfile {
  id: Id;
  name: string;
  walkSpeed: number;
  runSpeed: number;
  jumpHeight: number;
  jumpDistance: number;
  acceleration: number;
  friction: number;
  /** How fast it slides down a wall, and falls while gliding. */
  slideSpeed: number;
  glideSpeed: number;
  doubleJumpHeight: number;
  dashLength: number;
  climbSpeed: number;
  /** 1 is ordinary. It changes how it floats, bounces and crumbles floors, not how it jumps or falls. */
  weight: number;
  /** The fall after which landing on breakable ground breaks it. */
  breakHeight: number;
  swimSpeed: number;
  /** How fast it floats up when it lets go in water; below 0 it sinks. */
  buoyancy: number;
  swimDashLength: number;
  /** How high above the water a swim dash straight up through the surface goes. */
  leapHeight: number;
  /** The size of the stamina bar, and what running, climbing and rest do to it each second. */
  stamina: number;
  runDrain: number;
  climbDrain: number;
  /** What being under water takes from the bar, which is also its air. */
  airDrain: number;
  refill: number;
  /** Never tires, for testing. */
  infiniteStamina: boolean;
  /** Whether a long fall takes away health. */
  fallDamage: boolean;
  safeFall: number;
  deadlyFall: number;
  abilities: Record<AbilityId, AbilitySetting>;
}

/** What play mode starts with. A run itself is never saved. */
export interface PlaySettings {
  /** The profile in use. */
  characterId: Id;
  /** The requirements the player does not have yet, for testing a room as they would reach it. */
  lacks: Id[];
}

/**
 * A saved room or group, ready to place again: copies of the rooms (with
 * their parts), doors, icons and notes, the groups made only of them, and
 * the regions and requirements they refer to. Positions are moved so the
 * preset's top-left corner is at (0, 0), keeping its grid alignment.
 */
export interface Preset {
  id: Id;
  name: string;
  rooms: Room[];
  groups: Group[];
  doors: Door[];
  icons: Icon[];
  notes: Note[];
  /** The regions its rooms are in, with their parent regions. */
  regions: Region[];
  /** The keys and abilities its doors ask for and its icons give. */
  requirements: Requirement[];
}

/** Pieces of a level saved to place again in any level: a jump puzzle, a trap. */
export interface LevelPreset {
  id: Id;
  name: string;
  /** Measured from the preset's own first tile. */
  elements: LevelElement[];
  /** The keys and abilities its items give and ask for. */
  requirements: Requirement[];
}

// ------------------------------------------------------------------ sheets --

export interface Layer {
  id: Id;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
}

export interface ScreenFrame {
  visible: boolean;
  /** Top-left corner, in map units. */
  x: number;
  y: number;
  /** Size in grid cells, so it always represents one camera view. */
  widthCells: number;
  heightCells: number;
}

export interface Sheet {
  id: Id;
  name: string;
  /** Optional fixed map extent in map units; null means unbounded. */
  mapBounds: Rect | null;
  screenFrame: ScreenFrame;
  /** Bottom to top. Every item sits on exactly one layer. */
  layers: Layer[];
  groups: Group[];
  regions: Region[];
  rooms: Room[];
  doors: Door[];
  icons: Icon[];
  notes: Note[];
}

// ----------------------------------------------------------------- project --

/** A picture kept in the world, for trace photos. */
export interface Picture {
  id: Id;
  name: string;
  /** In pixels. */
  width: number;
  height: number;
  /** The picture as a `data:` address. */
  data: string;
}

export interface Project {
  /** Marks the file as an Omnia project. */
  format: 'omnia-project';
  schemaVersion: number;
  id: Id;
  name: string;
  settings: ProjectSettings;
  requirements: Requirement[];
  /** The test characters of play mode; there is always at least one. */
  characters: CharacterProfile[];
  play: PlaySettings;
  presets: Preset[];
  levelPresets: LevelPreset[];
  /** Pictures that trace photos in levels show. */
  pictures: Picture[];
  sheets: Sheet[];
}
