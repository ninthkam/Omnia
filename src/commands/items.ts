import { newId } from '../model/ids';
import { findSheet } from '../model/project';
import type { Icon, IconKind, Note, Project, Sheet } from '../model/types';
import { compound, type Command } from './command';
import { patchCommand } from './patch';
import { sheetLens } from './settings';

/**
 * Icon and note commands. Both are free items on the map: they have a
 * position of their own and may be attached to a room (the editor keeps the
 * attachment up to date after every edit, see syncAttachments), so these
 * commands only say what the person changed.
 */

export const ICON_KINDS: readonly IconKind[] = [
  'enemy',
  'miniBoss',
  'boss',
  'upgrade',
  'health',
  'collectible',
  'key',
  'token',
  'currency',
  'save',
  'fastTravel',
  'shop',
  'npc',
  'hazard',
];

export const ICON_LABELS: Record<IconKind, string> = {
  enemy: 'Enemy',
  miniBoss: 'Mini-boss',
  boss: 'Boss',
  upgrade: 'Upgrade',
  health: 'Health',
  collectible: 'Collectible',
  key: 'Key',
  token: 'Token',
  currency: 'Currency',
  save: 'Save point',
  fastTravel: 'Fast travel',
  shop: 'Shop',
  npc: 'NPC',
  hazard: 'Hazard',
  lock: 'Lock',
  exit: 'Exit',
};

/** What the Item tool places in a level: every map icon, and two that only make sense there (doors do their job on the map). */
export const ITEM_KINDS: readonly IconKind[] = [...ICON_KINDS, 'lock', 'exit'];

/** The name shown for an icon kind (an unknown kind from a newer file is shown as is). */
export function iconKindLabel(kind: string): string {
  return ICON_LABELS[kind as IconKind] ?? kind;
}

/** What an icon is called in lists: its label, else its kind. */
export function iconName(icon: Icon): string {
  return icon.label.trim() || iconKindLabel(icon.kind);
}

/** What a note is called in lists: its first line, shortened. */
export function noteName(note: Note): string {
  const first = note.text.split('\n')[0]!.trim();
  const base = first || (note.kind === 'sticky' ? 'Sticky note' : 'Label');
  return base.length > 40 ? `${base.slice(0, 39)}…` : base;
}

export function createIcon(fields: Pick<Icon, 'layerId' | 'kind' | 'x' | 'y' | 'size'> & Partial<Icon>): Icon {
  return { id: newId(), color: null, label: '', roomId: null, givesRequirementId: null, ...fields };
}

export function createNote(fields: Pick<Note, 'layerId' | 'kind' | 'x' | 'y' | 'size'> & Partial<Note>): Note {
  return { id: newId(), text: '', width: 0, height: 0, color: null, roomId: null, ...fields };
}

function setList(doc: Project, sheetId: string, patch: Partial<Pick<Sheet, 'icons' | 'notes'>>, label: string): Command | null {
  return patchCommand(label, sheetLens(sheetId), doc, patch);
}

export function addIcons(doc: Project, sheetId: string, icons: Icon[], label = icons.length === 1 ? 'Add icon' : 'Add icons'): Command | null {
  if (icons.length === 0) return null;
  return setList(doc, sheetId, { icons: [...findSheet(doc, sheetId).icons, ...icons] }, label);
}

export function addNotes(doc: Project, sheetId: string, notes: Note[], label = notes.length === 1 ? 'Add text' : 'Add notes'): Command | null {
  if (notes.length === 0) return null;
  return setList(doc, sheetId, { notes: [...findSheet(doc, sheetId).notes, ...notes] }, label);
}

/** Removes icons and notes by id (ids of anything else are ignored). */
export function removeItems(doc: Project, sheetId: string, ids: Iterable<string>, label = 'Delete'): Command | null {
  const set = new Set(ids);
  const sheet = findSheet(doc, sheetId);
  const icons = sheet.icons.filter((i) => !set.has(i.id));
  const notes = sheet.notes.filter((n) => !set.has(n.id));
  const patch: Partial<Sheet> = {};
  if (icons.length !== sheet.icons.length) patch.icons = icons;
  if (notes.length !== sheet.notes.length) patch.notes = notes;
  return Object.keys(patch).length ? setList(doc, sheetId, patch, label) : null;
}

type Patch<T> = Partial<Omit<T, 'id'>> | ((item: T) => Partial<Omit<T, 'id'>>);

function updateList<T extends { id: string }>(list: readonly T[], ids: Iterable<string>, patch: Patch<T>): T[] | null {
  const set = new Set(ids);
  let changed = false;
  const next = list.map((item) => {
    if (!set.has(item.id)) return item;
    const p = typeof patch === 'function' ? patch(item) : patch;
    const keys = Object.keys(p) as (keyof T)[];
    if (keys.every((k) => item[k] === (p as Partial<T>)[k])) return item;
    changed = true;
    return { ...item, ...p };
  });
  return changed ? next : null;
}

/** Sets the same fields on several icons (kind, colour, label, size, gives, layer, position). */
export function updateIcons(doc: Project, sheetId: string, ids: Iterable<string>, patch: Patch<Icon>, label: string): Command | null {
  const icons = updateList(findSheet(doc, sheetId).icons, ids, patch);
  return icons ? setList(doc, sheetId, { icons }, label) : null;
}

/** Sets the same fields on several notes (text, kind, size, colour, layer, position). */
export function updateNotes(doc: Project, sheetId: string, ids: Iterable<string>, patch: Patch<Note>, label: string): Command | null {
  const notes = updateList(findSheet(doc, sheetId).notes, ids, patch);
  return notes ? setList(doc, sheetId, { notes }, label) : null;
}

/** Moves icons and notes by (dx, dy). The editor then attaches each to the room it lands in. */
export function moveItems(doc: Project, sheetId: string, ids: Iterable<string>, dx: number, dy: number, label = 'Move'): Command | null {
  if (dx === 0 && dy === 0) return null;
  const list = [...ids];
  const shift = <T extends { x: number; y: number }>(t: T) => ({ x: t.x + dx, y: t.y + dy }) as Partial<T>;
  const icons = updateIcons(doc, sheetId, list, shift, label);
  const after = icons ? icons.apply(doc) : doc;
  const notes = updateNotes(after, sheetId, list, shift, label);
  const parts = [icons, notes].filter((c): c is Command => c !== null);
  return parts.length === 0 ? null : parts.length === 1 ? parts[0]! : compound(label, parts);
}
