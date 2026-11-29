import { onOuterWall, sideLine } from '../geometry/doors';
import { newId } from '../model/ids';
import { createProject } from '../model/project';
import { partBounds } from '../model/rooms';
import type { Door, DoorType, Part, Project, Region, Requirement, Room, Side } from '../model/types';
import { rng } from './rng';

/**
 * Development and test fixture only (not the parked random-map feature):
 * a seeded, Hollow-Knight-plus-sized map for performance tests.
 *
 * Rooms sit in a grid of slots so they rarely touch; each room is a main
 * rectangle plus extra rectangles attached to it (drawn as separate parts
 * Rooms come in 5 top-level regions (one per band of rows), each split into
 * 5 coloured subregions, and a few rooms are pushed into a neighbour to
 * create overlaps. Each room gets one door (mixed types; locked doors and
 * gates need one of six keys and abilities) on an outer wall.
 */
export interface StressOptions {
  seed?: number;
  cols?: number;
  rows?: number;
  partsPerRoom?: number;
  overlaps?: number;
  doorsPerRoom?: number;
}

const PALETTE = ['#5ad1ff', '#7cf29c', '#ffd166', '#ff8fab', '#c39bff', '#5ef0e0', '#ffa45c', '#9fb7ff', '#e8f27c', '#ff6b9e'];

export function generateStressMap(opts: StressOptions = {}): Project {
  const { seed = 1, cols = 50, rows = 40, partsPerRoom = 4, overlaps = 20, doorsPerRoom = 1 } = opts;
  const r = rng(seed);
  const project = createProject('Stress test map');
  const sheet = project.sheets[0]!;
  const layerId = sheet.layers.find((l) => l.name === 'Rooms')!.id;
  const cell = project.settings.grid.cellSize;
  const slotW = 24;
  const slotH = 16;
  const rooms: Room[] = [];
  const regions: Region[] = [];
  const top: string[] = [];
  for (let band = 0; band < 5; band++) {
    const id = newId();
    top.push(id);
    regions.push({ id, name: `Area ${band + 1}`, parentId: null, color: PALETTE[band % PALETTE.length]! });
  }
  const sub = new Map<number, string>();

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const sx = col * slotW;
      const sy = row * slotH;
      const w = r.int(6, 14);
      const h = r.int(4, 9);
      const x = sx + r.int(1, slotW - w - 5) ;
      const y = sy + r.int(1, slotH - h - 3);
      const parts: Part[] = [rect(x, y, w, h, cell)];
      for (let k = 1; k < partsPerRoom; k++) {
        const pw = r.int(2, 5);
        const ph = r.int(2, 4);
        const side = r.int(0, 3);
        const px = side === 0 ? x + w - 1 : side === 1 ? x - pw + 1 : x + r.int(0, w - pw);
        const py = side === 2 ? y + h - 1 : side === 3 ? y - ph + 1 : y + r.int(0, h - ph);
        parts.push(rect(clamp(px, sx, sx + slotW - pw - 1), clamp(py, sy, sy + slotH - ph - 1), pw, ph, cell));
      }
      const band = Math.min(4, Math.floor((row * 5) / rows));
      const block = band * 5 + Math.min(4, Math.floor((col * 5) / cols));
      if (!sub.has(block)) {
        const id = newId();
        sub.set(block, id);
        regions.push({ id, name: `Zone ${block + 1}`, parentId: top[band]!, color: PALETTE[(block + 3) % PALETTE.length]! });
      }
      rooms.push({
        id: newId(),
        name: `Room ${rooms.length + 1}`,
        layerId,
        regionId: sub.get(block)!,
        groupId: null,
        color: null,
        tags: [],
        notes: '',
        parts,
      });
    }
  }

  // A few deliberate overlaps: push some rooms half a slot to the right.
  for (let i = 0; i < overlaps; i++) {
    const idx = r.int(0, rooms.length - 1);
    const room = rooms[idx]!;
    const shift = (slotW / 2) * cell;
    rooms[idx] = { ...room, parts: room.parts.map((p) => ({ ...p, x: p.x + shift })) };
  }

  const requirements: Requirement[] = [
    ...['Red Key', 'Blue Key', 'City Crest'].map((name, i) => ({ id: newId(), name, color: PALETTE[(i * 3) % PALETTE.length]!, kind: 'key' as const })),
    ...['Dash', 'Double Jump', 'Wall Climb'].map((name, i) => ({ id: newId(), name, color: PALETTE[(i * 3 + 1) % PALETTE.length]!, kind: 'ability' as const })),
  ];
  const doorsLayer = sheet.layers.find((l) => l.name === 'Doors')!.id;
  const types: DoorType[] = ['open', 'open', 'open', 'locked', 'breakable', 'oneWay', 'secret', 'gate'];
  const sides: Side[] = ['n', 'e', 's', 'w'];
  const doors: Door[] = [];
  for (const room of rooms) {
    const part = room.parts[0]!;
    for (let k = 0; k < doorsPerRoom; k++) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const side = sides[r.int(0, 3)]!;
        const line = sideLine(partBounds(part)!, side);
        const cells = Math.floor(line.length / cell);
        if (cells < 1) continue;
        const offset = r.int(0, cells - 1) * cell;
        if (!onOuterWall(room, part.id, side, line.start + offset, line.start + offset + cell)) continue;
        const type = types[r.int(0, types.length - 1)]!;
        const req = type === 'locked' ? requirements[r.int(0, 2)]! : type === 'gate' ? requirements[r.int(3, 5)]! : null;
        doors.push({
          id: newId(),
          layerId: doorsLayer,
          roomId: room.id,
          partId: part.id,
          side,
          offset,
          width: cell,
          type,
          requirementId: req?.id ?? null,
          direction: r.bool() ? 'out' : 'in',
          toRoomId: null,
        });
        break;
      }
    }
  }

  return { ...project, requirements, sheets: [{ ...sheet, rooms, regions, doors }] };
}

function rect(x: number, y: number, w: number, h: number, cell: number): Part {
  return { id: newId(), type: 'rect', x: x * cell, y: y * cell, width: w * cell, height: h * cell };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
