import { newId } from '../model/ids';
import { findSheet } from '../model/project';
import { mapLevelRequirements } from '../model/levelContents';
import type { Door, DoorType, Project, Requirement, Sheet } from '../model/types';
import type { Command, Lens } from './command';
import { withoutRequirement } from './characters';
import { patchCommand } from './patch';
import { sheetLens } from './settings';

/**
 * Door and requirement commands. Doors are kept in the sheet's door list; the
 * editor keeps each door's room and connection up to date after every edit
 * (see syncDoors), so these commands only say what the person changed.
 */

export const DOOR_TYPES: readonly DoorType[] = ['open', 'locked', 'breakable', 'oneWay', 'secret', 'gate'];

export const DOOR_TYPE_LABELS: Record<DoorType, string> = {
  open: 'Open',
  locked: 'Locked',
  breakable: 'Breakable',
  oneWay: 'One-way',
  secret: 'Secret',
  gate: 'Ability gate',
};

/** Breakable surfaces are named by the side they are on. */
export function doorLabel(door: Door): string {
  if (door.type === 'breakable') return door.side === 'n' ? 'Breakable ceiling' : door.side === 's' ? 'Breakable floor' : 'Breakable wall';
  return DOOR_TYPE_LABELS[door.type];
}

/** Whether a door type asks for a requirement. */
export function usesRequirement(type: DoorType): boolean {
  return type === 'locked' || type === 'gate';
}

export function createDoor(fields: Pick<Door, 'layerId' | 'roomId' | 'partId' | 'side' | 'offset' | 'width'> & Partial<Door>): Door {
  return { id: newId(), type: 'open', requirementId: null, direction: 'out', toRoomId: null, ...fields };
}

function doorsOf(doc: Project, sheetId: string): readonly Door[] {
  return findSheet(doc, sheetId).doors;
}

function setDoors(doc: Project, sheetId: string, doors: Door[], label: string): Command | null {
  return patchCommand(label, sheetLens(sheetId), doc, { doors } as Partial<Sheet>);
}

export function addDoors(doc: Project, sheetId: string, doors: Door[], label = doors.length === 1 ? 'Add door' : 'Add doors'): Command | null {
  if (doors.length === 0) return null;
  return setDoors(doc, sheetId, [...doorsOf(doc, sheetId), ...doors], label);
}

export function removeDoors(doc: Project, sheetId: string, ids: Iterable<string>, label = 'Delete door'): Command | null {
  const set = new Set(ids);
  const current = doorsOf(doc, sheetId);
  const next = current.filter((d) => !set.has(d.id));
  return next.length === current.length ? null : setDoors(doc, sheetId, next, label);
}

/** Sets the same fields on several doors (type, requirement, width, direction, layer, or where it is attached). */
export function updateDoors(
  doc: Project,
  sheetId: string,
  ids: Iterable<string>,
  patch: Partial<Omit<Door, 'id'>> | ((d: Door) => Partial<Omit<Door, 'id'>>),
  label: string,
): Command | null {
  const set = new Set(ids);
  let changed = false;
  const next = doorsOf(doc, sheetId).map((d) => {
    if (!set.has(d.id)) return d;
    const p = typeof patch === 'function' ? patch(d) : patch;
    const keys = Object.keys(p) as (keyof Door)[];
    if (keys.every((k) => d[k] === p[k as keyof typeof p])) return d;
    changed = true;
    return { ...d, ...p };
  });
  return changed ? setDoors(doc, sheetId, next, label) : null;
}

// ------------------------------------------------------------ requirements --

const requirementsLens: Lens<Project> = {
  get: (d) => d,
  set: (_d, next) => next,
};

export function createRequirement(name: string, color: string, kind: Requirement['kind']): Requirement {
  return { id: newId(), name, color, kind };
}

/** "Key 1", "Ability 1", ... skipping names already used. */
export function nextRequirementName(reqs: readonly Requirement[], kind: Requirement['kind']): string {
  const base = kind === 'key' ? 'Key' : 'Ability';
  const used = new Set(reqs.map((r) => r.name));
  for (let i = 1; ; i++) if (!used.has(`${base} ${i}`)) return `${base} ${i}`;
}

export function addRequirement(doc: Project, req: Requirement): Command | null {
  return patchCommand('Add requirement', requirementsLens, doc, { requirements: [...doc.requirements, req] });
}

export function updateRequirement(doc: Project, id: string, patch: Partial<Omit<Requirement, 'id'>>, label = 'Change requirement'): Command | null {
  const reqs = doc.requirements.map((r) => (r.id === id ? { ...r, ...patch } : r));
  return patchCommand(label, requirementsLens, doc, { requirements: reqs });
}

/** Deletes a requirement; doors, locks and moves that asked for it, and icons and items that gave it, are left without one. */
export function deleteRequirement(doc: Project, id: string): Command | null {
  if (!doc.requirements.some((r) => r.id === id)) return null;
  const sheets = doc.sheets.map((s) => {
    let next = s;
    if (s.doors.some((d) => d.requirementId === id)) {
      next = { ...next, doors: s.doors.map((d) => (d.requirementId === id ? { ...d, requirementId: null } : d)) };
    }
    if (s.icons.some((i) => i.givesRequirementId === id)) {
      next = { ...next, icons: s.icons.map((i) => (i.givesRequirementId === id ? { ...i, givesRequirementId: null } : i)) };
    }
    if (next.icons.some((i) => i.requirementId === id)) next = { ...next, icons: next.icons.map((i) => (i.requirementId === id ? { ...i, requirementId: null } : i)) };
    const rooms = s.rooms.map((r) => {
      const level = mapLevelRequirements(r.level, (req) => (req === id ? null : req));
      return level === r.level ? r : { ...r, level };
    });
    if (rooms.some((r, i) => r !== s.rooms[i])) next = { ...next, rooms };
    return next;
  });
  return patchCommand('Delete requirement', requirementsLens, doc, { requirements: doc.requirements.filter((r) => r.id !== id), sheets, ...withoutRequirement(doc, id) });
}
