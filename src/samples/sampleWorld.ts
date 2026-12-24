import { createDoor } from '../commands/doors';
import { createIcon, createNote } from '../commands/items';
import { syncAttachments } from '../geometry/attachments';
import { syncDoors } from '../geometry/doors';
import { newId } from '../model/ids';
import { createProject, createSheet } from '../model/project';
import { roomContainsPoint } from '../model/rooms';
import type { DoorType, IconKind, Project, Region, Requirement, Room, Sheet, Side } from '../model/types';

/**
 * The sample world: a small, hand-made world to explore from the start menu
 * (not random generation). Two sheets, 27 rooms in four regions, every kind
 * of door, keys and abilities with the icons that give them, and a few
 * notes. Names are original. Sizes are in grid cells.
 */

type R = [number, number, number, number];

interface RoomSpec {
  name: string;
  parts: R[];
  region: string;
  tags?: string[];
  notes?: string;
}
interface DoorSpec {
  room: string;
  part?: number;
  side: Side;
  /** Cells from the start of the side. */
  at: number;
  type?: DoorType;
  needs?: string;
  direction?: 'out' | 'in';
}
interface IconSpec {
  kind: IconKind;
  at: [number, number];
  size?: number;
  label?: string;
  gives?: string;
}
interface NoteSpec {
  at: [number, number];
  text: string;
  sticky?: [number, number];
  size?: number;
}
interface SheetSpec {
  name: string;
  frame: [number, number];
  regions: { name: string; color: string; parent?: string }[];
  rooms: RoomSpec[];
  doors: DoorSpec[];
  icons: IconSpec[];
  notes: NoteSpec[];
}

const REQUIREMENTS: Omit<Requirement, 'id'>[] = [
  { name: 'Red Key', color: '#ff6b9e', kind: 'key' },
  { name: 'Bone Key', color: '#e8f27c', kind: 'key' },
  { name: 'Dash', color: '#5ef0e0', kind: 'ability' },
  { name: 'Wall Climb', color: '#ffd166', kind: 'ability' },
];

const SURFACE: SheetSpec = {
  name: 'Surface',
  frame: [0, 6],
  regions: [
    { name: 'Mossy Vale', color: '#7cf29c' },
    { name: 'Sunken Halls', color: '#5ad1ff' },
    { name: 'Drowned Archive', color: '#9fb7ff', parent: 'Sunken Halls' },
    { name: 'Ember Deep', color: '#ffa45c' },
  ],
  rooms: [
    { name: 'Lantern Gate', parts: [[0, 8, 8, 4]], region: 'Mossy Vale', tags: ['start'], notes: 'Where the player wakes. Teach jumping here.' },
    { name: 'Moss Corridor', parts: [[8, 9, 10, 2]], region: 'Mossy Vale' },
    { name: 'Fern Shaft', parts: [[18, 2, 3, 12]], region: 'Mossy Vale', tags: ['vertical'] },
    { name: 'Canopy Walk', parts: [[21, 2, 9, 2]], region: 'Mossy Vale' },
    { name: 'Root Cellar', parts: [[10, 11, 4, 4], [14, 13, 4, 2]], region: 'Mossy Vale' },
    { name: "Hermit's Nook", parts: [[3, 4, 5, 4]], region: 'Mossy Vale', tags: ['safe'] },
    { name: 'Tide Hall', parts: [[30, 0, 8, 6]], region: 'Sunken Halls' },
    { name: 'Bellows Stair', parts: [[38, 2, 3, 12]], region: 'Sunken Halls', tags: ['vertical'] },
    { name: 'Reliquary', parts: [[30, 6, 8, 4]], region: 'Sunken Halls' },
    { name: 'Drip Gallery', parts: [[33, 10, 5, 4]], region: 'Sunken Halls' },
    { name: 'Flooded Nave', parts: [[41, 6, 10, 5]], region: 'Sunken Halls', tags: ['arena'] },
    { name: 'Archive Stacks', parts: [[41, 11, 6, 6]], region: 'Drowned Archive' },
    { name: 'Sunken Vault', parts: [[47, 11, 5, 4]], region: 'Drowned Archive', tags: ['upgrade'] },
    { name: 'Ash Gate', parts: [[18, 14, 6, 4]], region: 'Ember Deep' },
    { name: 'Cinder Run', parts: [[24, 15, 12, 2]], region: 'Ember Deep' },
    { name: 'Forge Heart', parts: [[36, 14, 5, 6]], region: 'Ember Deep', tags: ['upgrade'] },
    { name: 'Slag Pit', parts: [[28, 17, 6, 4]], region: 'Ember Deep', tags: ['boss'], notes: 'Boss: the Slag Warden. Needs a long run-up.' },
    { name: 'Kiln', parts: [[41, 17, 5, 3]], region: 'Ember Deep' },
    { name: 'Smoke Spire', parts: [[12, 15, 3, 6], [15, 18, 3, 3]], region: 'Ember Deep', tags: ['secret'] },
  ],
  doors: [
    { room: 'Lantern Gate', side: 'w', at: 1 },
    { room: 'Lantern Gate', side: 'e', at: 1 },
    { room: 'Lantern Gate', side: 'n', at: 4 },
    { room: 'Moss Corridor', side: 'e', at: 0 },
    { room: 'Moss Corridor', side: 's', at: 3, type: 'breakable' },
    { room: 'Fern Shaft', side: 'e', at: 0, type: 'gate', needs: 'Wall Climb' },
    { room: 'Fern Shaft', side: 's', at: 1 },
    { room: 'Canopy Walk', side: 'e', at: 0, type: 'locked', needs: 'Red Key' },
    { room: 'Tide Hall', side: 'e', at: 2 },
    { room: 'Tide Hall', side: 's', at: 2 },
    { room: 'Reliquary', side: 'e', at: 1, type: 'oneWay', direction: 'out' },
    { room: 'Reliquary', side: 's', at: 4 },
    { room: 'Bellows Stair', side: 'e', at: 5 },
    { room: 'Bellows Stair', side: 's', at: 1, type: 'gate', needs: 'Dash' },
    { room: 'Flooded Nave', side: 's', at: 1 },
    { room: 'Flooded Nave', side: 's', at: 7 },
    { room: 'Archive Stacks', side: 'e', at: 2, type: 'secret' },
    { room: 'Ash Gate', side: 'e', at: 1 },
    { room: 'Cinder Run', side: 'e', at: 0 },
    { room: 'Cinder Run', side: 's', at: 5, type: 'breakable' },
    { room: 'Forge Heart', side: 'e', at: 4, type: 'oneWay', direction: 'in' },
    { room: 'Root Cellar', part: 0, side: 's', at: 2, type: 'secret' },
  ],
  icons: [
    { kind: 'save', at: [1.5, 10.5] },
    { kind: 'npc', at: [4.5, 5.5], label: 'Hermit' },
    { kind: 'shop', at: [6.5, 5.5] },
    { kind: 'enemy', at: [10.5, 10] },
    { kind: 'enemy', at: [15.5, 10] },
    { kind: 'key', at: [11.5, 14], gives: 'Red Key' },
    { kind: 'collectible', at: [19.5, 4.5] },
    { kind: 'hazard', at: [19.5, 11.5] },
    { kind: 'enemy', at: [27.5, 3] },
    { kind: 'fastTravel', at: [31.5, 1.5] },
    { kind: 'enemy', at: [31.5, 8.5] },
    { kind: 'currency', at: [34.5, 12.5] },
    { kind: 'miniBoss', at: [48.5, 8.5], size: 1.3 },
    { kind: 'token', at: [42.5, 15.5] },
    { kind: 'upgrade', at: [49.5, 13.5], label: 'Dash', gives: 'Dash' },
    { kind: 'hazard', at: [26.5, 16] },
    { kind: 'upgrade', at: [40.5, 18.5], label: 'Wall Climb', gives: 'Wall Climb' },
    { kind: 'boss', at: [31, 19.6], size: 1.5 },
    { kind: 'health', at: [44.5, 18.5] },
    { kind: 'collectible', at: [13.5, 19.5] },
  ],
  notes: [
    { at: [0, 6.4], text: 'Start here', size: 0.6 },
    {
      at: [52.5, 1],
      sticky: [6, 3.5],
      text: 'Idea: the Flooded Nave drains once the Dash is taken, opening a way down to the Kiln.',
    },
  ],
};

const UNDERCROFT: SheetSpec = {
  name: 'Undercroft',
  frame: [0, 0],
  regions: [{ name: 'The Undercroft', color: '#c39bff' }],
  rooms: [
    { name: 'Well Bottom', parts: [[0, 0, 6, 5]], region: 'The Undercroft' },
    { name: 'Echo Tunnel', parts: [[6, 1, 12, 3]], region: 'The Undercroft' },
    { name: 'Bone Garden', parts: [[18, 0, 8, 7]], region: 'The Undercroft' },
    { name: 'Silent Crypt', parts: [[10, 4, 8, 5]], region: 'The Undercroft' },
    { name: 'Ossuary', parts: [[26, 2, 6, 4]], region: 'The Undercroft' },
    { name: 'Hollow Throne', parts: [[18, 7, 10, 6]], region: 'The Undercroft', tags: ['boss'] },
    { name: 'Root Shrine', parts: [[4, 5, 6, 5]], region: 'The Undercroft' },
    { name: 'Lantern Lift', parts: [[28, 9, 4, 4]], region: 'The Undercroft' },
  ],
  doors: [
    { room: 'Well Bottom', side: 'e', at: 1 },
    { room: 'Well Bottom', side: 's', at: 4 },
    { room: 'Echo Tunnel', side: 'e', at: 0 },
    { room: 'Echo Tunnel', side: 's', at: 5 },
    { room: 'Bone Garden', side: 'e', at: 3, type: 'locked', needs: 'Bone Key' },
    { room: 'Bone Garden', side: 's', at: 2, type: 'breakable' },
    { room: 'Silent Crypt', side: 'e', at: 1 },
    { room: 'Root Shrine', side: 'e', at: 1 },
    { room: 'Hollow Throne', side: 'e', at: 3, type: 'oneWay', direction: 'out' },
  ],
  icons: [
    { kind: 'save', at: [1.5, 1.5] },
    { kind: 'enemy', at: [9, 2.5] },
    { kind: 'key', at: [6, 8.5], gives: 'Bone Key' },
    { kind: 'collectible', at: [30.5, 3.5] },
    { kind: 'boss', at: [23, 11], size: 1.5, label: 'Hollow King' },
    { kind: 'npc', at: [12, 7.5] },
    { kind: 'fastTravel', at: [30, 11] },
  ],
  notes: [{ at: [0, -1.6], text: 'Reached from the well in Lantern Gate', size: 0.5 }],
};

export const SAMPLE_WORLD_NAME = 'Lantern Hollow (sample)';

export function createSampleWorld(): Project {
  const project = createProject(SAMPLE_WORLD_NAME);
  const cell = project.settings.grid.cellSize;
  const requirements: Requirement[] = REQUIREMENTS.map((r) => ({ ...r, id: newId() }));
  const reqId = (name: string) => requirements.find((r) => r.name === name)!.id;
  const sheets = [SURFACE, UNDERCROFT].map((spec) => buildSheet(spec, cell, reqId));
  return { ...project, requirements, sheets };
}

function buildSheet(spec: SheetSpec, cell: number, reqId: (name: string) => string): Sheet {
  const base = createSheet(spec.name);
  const layer = (name: string) => base.layers.find((l) => l.name === name)!.id;
  const regions: Region[] = [];
  for (const r of spec.regions) {
    regions.push({ id: newId(), name: r.name, color: r.color, parentId: r.parent ? regions.find((p) => p.name === r.parent)!.id : null });
  }
  const regionId = (name: string) => regions.find((r) => r.name === name)!.id;
  const rooms: Room[] = spec.rooms.map((r) => ({
    id: newId(),
    name: r.name,
    layerId: layer('Rooms'),
    regionId: regionId(r.region),
    groupId: null,
    level: null,
    color: null,
    tags: r.tags ?? [],
    notes: r.notes ?? '',
    parts: r.parts.map(([x, y, w, h]) => ({ id: newId(), type: 'rect' as const, x: x * cell, y: y * cell, width: w * cell, height: h * cell })),
  }));
  const room = (name: string) => rooms.find((r) => r.name === name)!;
  const doors = spec.doors.map((d) =>
    createDoor({
      layerId: layer('Doors'),
      roomId: room(d.room).id,
      partId: room(d.room).parts[d.part ?? 0]!.id,
      side: d.side,
      offset: d.at * cell,
      width: cell,
      type: d.type ?? 'open',
      requirementId: d.needs ? reqId(d.needs) : null,
      direction: d.direction ?? 'out',
    }),
  );
  const icons = spec.icons.map((i) =>
    createIcon({
      layerId: layer('Icons'),
      kind: i.kind,
      x: i.at[0] * cell,
      y: i.at[1] * cell,
      size: (i.size ?? 1) * cell,
      label: i.label ?? '',
      givesRequirementId: i.gives ? reqId(i.gives) : null,
    }),
  );
  const notes = spec.notes.map((n) =>
    createNote({
      layerId: layer('Annotations'),
      kind: n.sticky ? 'sticky' : 'label',
      x: n.at[0] * cell,
      y: n.at[1] * cell,
      size: (n.size ?? (n.sticky ? 0.4 : 0.5)) * cell,
      width: n.sticky ? n.sticky[0] * cell : 0,
      height: n.sticky ? n.sticky[1] * cell : 0,
      text: n.text,
    }),
  );
  let sheet: Sheet = {
    ...base,
    screenFrame: { ...base.screenFrame, x: spec.frame[0] * cell, y: spec.frame[1] * cell },
    regions,
    rooms,
    doors,
    icons,
    notes,
  };
  // Work out what each door connects and which room each icon and note is in, as the editor does.
  const synced = syncDoors(null, sheet, 'stay');
  if (synced) sheet = { ...sheet, doors: synced };
  const roomAt = (x: number, y: number) => [...sheet.rooms].reverse().find((r) => roomContainsPoint(r, x, y)) ?? null;
  const attached = syncAttachments(null, sheet, roomAt);
  if (attached) sheet = { ...sheet, ...attached };
  return sheet;
}
