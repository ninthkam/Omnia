import { compound, type Command } from '../commands/command';
import { patchCommand } from '../commands/patch';
import { setSheetList } from '../commands/rooms';
import { newId } from '../model/ids';
import { levelRequirements, mapLevelRequirements } from '../model/levelContents';
import { iconBounds, noteBounds, type MeasureText } from '../model/items';
import { withoutPhotos } from '../model/photos';
import { findSheet } from '../model/project';
import { regionMap, ancestors } from '../model/regions';
import { roomBounds, unionRects } from '../model/rooms';
import type { Door, Icon, LevelPreset, Note, Preset, Project, Rect, Region, Requirement, Room } from '../model/types';
import { addCopies, copyIds, makeCopies, shiftCopies, type Copies } from './copies';
import type { Editor } from './editor';
import { copySource } from './actions';
import { fileNameFor, LIBRARY_FILE, openFile, saveFile } from '../storage/files';
import { parseLibrary, serializeLibrary, type Library } from '../storage/presetLibrary';

/**
 * Presets: a saved room or group, with its doors, icons and notes, ready to
 * place again on any sheet of any project.
 */

// ------------------------------------------------------------- library --

const presetsLens = { get: (d: Project) => d, set: (_d: Project, v: Project) => v };

export function addPresets(doc: Project, presets: Preset[], label = presets.length === 1 ? 'Save preset' : 'Import presets'): Command | null {
  if (presets.length === 0) return null;
  return patchCommand(label, presetsLens, doc, { presets: [...doc.presets, ...presets] });
}

export function addLevelPresets(doc: Project, presets: LevelPreset[]): Command | null {
  if (presets.length === 0) return null;
  return patchCommand('Save preset', presetsLens, doc, { levelPresets: [...doc.levelPresets, ...presets] });
}

/** Adds everything from a library file, as one undo step. */
export function addLibrary(doc: Project, { presets, levelPresets }: Library): Command | null {
  const count = presets.length + levelPresets.length;
  if (count === 0) return null;
  return patchCommand(count === 1 ? 'Import preset' : 'Import presets', presetsLens, doc, {
    ...(presets.length > 0 && { presets: [...doc.presets, ...presets] }),
    ...(levelPresets.length > 0 && { levelPresets: [...doc.levelPresets, ...levelPresets] }),
  });
}

export function renamePreset(doc: Project, id: string, name: string): Command | null {
  const named = <T extends { id: string }>(list: readonly T[]) => list.map((p) => (p.id === id ? { ...p, name } : p));
  if (doc.levelPresets.some((p) => p.id === id)) return patchCommand('Rename preset', presetsLens, doc, { levelPresets: named(doc.levelPresets) });
  return patchCommand('Rename preset', presetsLens, doc, { presets: named(doc.presets) });
}

export function deletePreset(doc: Project, id: string): Command | null {
  if (doc.levelPresets.some((p) => p.id === id)) return patchCommand('Delete preset', presetsLens, doc, { levelPresets: doc.levelPresets.filter((p) => p.id !== id) });
  if (!doc.presets.some((p) => p.id === id)) return null;
  return patchCommand('Delete preset', presetsLens, doc, { presets: doc.presets.filter((p) => p.id !== id) });
}

/** `name`, or `name (2)`, `name (3)`, ... so it is not among `taken`. */
export function uniqueName(name: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(name)) return name;
  for (let i = 2; ; i++) if (!used.has(`${name} (${i})`)) return `${name} (${i})`;
}

/** Presets read from a library file, given new ids and names that do not clash with the project's. */
export function presetsToImport<T extends { id: string; name: string }>(taken: readonly T[], incoming: readonly T[]): T[] {
  const names = taken.map((p) => p.name);
  return incoming.map((p) => {
    const name = uniqueName(p.name, names);
    names.push(name);
    return { ...p, id: newId(), name };
  });
}

// ------------------------------------------------------------ saving --

/** A default name for a preset of the selection: the room's name, the group's name, or "Preset N". */
export function presetName(editor: Editor): string {
  const src = copySource(editor);
  const taken = editor.doc.presets.map((p) => p.name);
  if (src.rooms.length === 1 && src.groups.length === 0) return uniqueName(src.rooms[0]!.name, taken);
  if (src.groups.length === 1 && src.rooms.every((r) => r.groupId === src.groups[0]!.id)) return uniqueName(src.groups[0]!.name, taken);
  for (let i = editor.doc.presets.length + 1; ; i++) if (!taken.includes(`Preset ${i}`)) return `Preset ${i}`;
}

/**
 * A preset of the selection: the selected rooms with their parts, whole
 * groups, doors, and the icons and notes in them (plus icons and notes
 * selected on their own), the regions they are in (with parent regions),
 * and the keys and abilities they use. Moved so its top-left corner is at
 * (0, 0), by whole grid cells so it keeps its alignment. Null if nothing
 * that can be saved is selected.
 */
export function presetFromSelection(editor: Editor, name = presetName(editor)): Preset | null {
  const copied = copySource(editor);
  // Trace photos stay out of presets, so library files stay small.
  const src = { ...copied, rooms: copied.rooms.map(withoutPhotos) };
  const sheet = editor.activeSheet;
  const bounds = contentBounds(src.rooms, src.icons, src.notes);
  if (!bounds) return null;
  const cell = editor.doc.settings.grid.cellSize;
  const ox = Math.floor(bounds.x / cell) * cell;
  const oy = Math.floor(bounds.y / cell) * cell;
  const shifted = shiftCopies({ rooms: src.rooms, groups: src.groups, doors: src.doors, icons: src.icons, notes: src.notes }, -ox, -oy);

  const regions = regionMap(sheet.regions);
  const regionIds = new Set<string>();
  for (const r of src.rooms) {
    if (!r.regionId || !regions.has(r.regionId)) continue;
    regionIds.add(r.regionId);
    for (const a of ancestors(regions, r.regionId)) regionIds.add(a.id);
  }
  const reqIds = new Set<string>();
  for (const d of src.doors) if (d.requirementId) reqIds.add(d.requirementId);
  for (const i of src.icons) for (const id of [i.givesRequirementId, i.requirementId]) if (id) reqIds.add(id);
  for (const r of src.rooms) for (const id of levelRequirements(r.level)) reqIds.add(id);

  return {
    id: newId(),
    name,
    rooms: shifted.rooms,
    groups: [...src.groups],
    doors: shifted.doors.map((d) => ({ ...d, toRoomId: null })),
    icons: shifted.icons,
    notes: shifted.notes,
    regions: sheet.regions.filter((r) => regionIds.has(r.id)),
    requirements: editor.doc.requirements.filter((r) => reqIds.has(r.id)),
  };
}

/** Bounds of a set of rooms, icons and notes. */
export function contentBounds(rooms: readonly Room[], icons: readonly Icon[], notes: readonly Note[], measure?: MeasureText): Rect | null {
  return unionRects(
    [...rooms.map(roomBounds), ...icons.map(iconBounds), ...notes.map((n) => noteBounds(n, measure))].filter((b): b is Rect => b !== null),
  );
}

export function presetBounds(preset: Preset, measure?: MeasureText): Rect | null {
  return contentBounds(preset.rooms, preset.icons, preset.notes, measure);
}

// ----------------------------------------------------------- placing --

export interface Placement {
  command: Command;
  /** Rooms the placement adds (for the overlap check). */
  roomIds: string[];
  /** What to select afterwards. */
  select: string[];
}

/**
 * Places a copy of a preset on a sheet, moved by (dx, dy), as one undo step.
 * Copies get new ids; doors between placed rooms connect again; icons and
 * notes stay in their rooms. Regions are matched on this sheet by id, then
 * by name, and added if missing (with their parents). Keys and abilities
 * are matched in the project by id, then by name and kind, and added if
 * missing. Layers the sheet does not have are replaced as when pasting.
 */
export function placePreset(doc: Project, sheetId: string, preset: Preset, dx: number, dy: number, activeLayerId: string): Placement | null {
  const parts: Command[] = [];
  let at = doc;
  const add = (c: Command | null) => {
    if (!c) return;
    parts.push(c);
    at = c.apply(at);
  };

  // Regions, parents first.
  const sheet = findSheet(doc, sheetId);
  const regionIds = new Map<string, string>();
  const newRegions: Region[] = [];
  const byName = new Map(sheet.regions.map((r) => [r.name, r.id]));
  const pending = [...preset.regions];
  const known = new Set(preset.regions.map((r) => r.id));
  while (pending.length) {
    const i = pending.findIndex((r) => !r.parentId || !known.has(r.parentId) || regionIds.has(r.parentId));
    const r = pending.splice(i >= 0 ? i : 0, 1)[0]!;
    const existing = sheet.regions.find((x) => x.id === r.id)?.id ?? byName.get(r.name);
    if (existing) {
      regionIds.set(r.id, existing);
      continue;
    }
    const id = newId();
    regionIds.set(r.id, id);
    newRegions.push({ ...r, id, parentId: r.parentId ? (regionIds.get(r.parentId) ?? null) : null });
  }
  if (newRegions.length) add(setSheetList(at, sheetId, 'regions', [...findSheet(at, sheetId).regions, ...newRegions], 'Place preset'));

  // Keys and abilities.
  const { req, command: newReqs } = matchRequirements(at, preset.requirements);
  add(newReqs);

  const rooms = preset.rooms.map((r) => ({ ...r, regionId: r.regionId ? (regionIds.get(r.regionId) ?? null) : null, level: mapLevelRequirements(r.level, req) }));
  const doors: Door[] = preset.doors.map((d) => ({ ...d, requirementId: req(d.requirementId) }));
  const icons: Icon[] = preset.icons.map((i) => ({ ...i, givesRequirementId: req(i.givesRequirementId), ...(i.requirementId && { requirementId: req(i.requirementId) }) }));
  const copies: Copies = makeCopies(findSheet(at, sheetId), rooms, preset.groups, dx, dy, activeLayerId, doors, { icons, notes: preset.notes });
  add(addCopies(at, sheetId, copies, 'Place preset'));
  if (parts.length === 0) return null;
  return { command: compound(`Place ${preset.name}`, parts), roomIds: copies.rooms.map((r) => r.id), select: copyIds(copies) };
}

/**
 * The world's own keys and abilities for those of a preset: matched by id,
 * then by name and kind. `command` adds the ones the world does not have.
 */
export function matchRequirements(doc: Project, wanted: readonly Requirement[], label = 'Place preset'): { req: (id: string | null) => string | null; command: Command | null } {
  const ids = new Map<string, string>();
  const missing: Requirement[] = [];
  for (const r of wanted) {
    const existing = doc.requirements.find((x) => x.id === r.id) ?? doc.requirements.find((x) => x.name === r.name && x.kind === r.kind);
    const id = existing?.id ?? newId();
    ids.set(r.id, id);
    if (!existing) missing.push({ ...r, id });
  }
  return {
    req: (id) => (id ? (ids.get(id) ?? (doc.requirements.some((r) => r.id === id) ? id : null)) : null),
    command: missing.length ? patchCommand(label, presetsLens, doc, { requirements: [...doc.requirements, ...missing] }) : null,
  };
}

// ------------------------------------------------------ session state --

/**
 * The preset whose name is being typed in the drawer (session state, not
 * saved). Saving a preset sets it, so the new card opens with its name ready
 * to type instead of a dialog.
 */
class PresetNaming {
  private id: string | null = null;
  private listeners = new Set<() => void>();
  get(): string | null {
    return this.id;
  }
  set(id: string | null): void {
    if (id === this.id) return;
    this.id = id;
    for (const l of this.listeners) l();
  }
  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}
export const presetNaming = new PresetNaming();

/** Mod+Shift+P: saves the selection as a preset (one undo step) and starts naming it. Returns its id. */
export function savePresetFromSelection(editor: Editor): string | null {
  const preset = presetFromSelection(editor);
  if (!preset) {
    editor.say('Select rooms, icons or notes to save as a preset');
    editor.dispatch(null);
    return null;
  }
  if (!editor.dispatch(addPresets(editor.doc, [preset]))) return null;
  editor.say(`Saved preset “${preset.name}”`);
  presetNaming.set(preset.id);
  return preset.id;
}

// ------------------------------------------------------- library files --

/** "3 presets", and how many are for the other place when there are both kinds, as only one kind is listed at a time. */
export function countText({ presets, levelPresets }: Readonly<Library>): string {
  const n = (count: number, what: string) => `${count} ${what} ${count === 1 ? 'preset' : 'presets'}`;
  if (levelPresets.length === 0) return presets.length === 1 ? '1 preset' : `${presets.length} presets`;
  const levels = n(levelPresets.length, 'level');
  return presets.length === 0 ? levels : `${n(presets.length, 'room')} and ${levels}`;
}

/** Adds the presets from a library file (one undo step). Name clashes get "(2)". */
export async function importLibrary(editor: Editor): Promise<number> {
  try {
    const file = await openFile(LIBRARY_FILE);
    if (!file) return 0;
    const read = parseLibrary(file.text);
    const incoming: Library = { presets: presetsToImport(editor.doc.presets, read.presets), levelPresets: presetsToImport(editor.doc.levelPresets, read.levelPresets) };
    const count = incoming.presets.length + incoming.levelPresets.length;
    if (count === 0) editor.say('That library has no presets');
    else if (editor.dispatch(addLibrary(editor.doc, incoming))) editor.say(`Imported ${countText(incoming)} from ${file.name}`);
    editor.dispatch(null);
    return count;
  } catch (e) {
    editor.say(`Could not import: ${(e as Error).message}`);
    editor.dispatch(null);
    return 0;
  }
}

/** Saves the project's presets as a library file. */
export async function exportLibrary(editor: Editor): Promise<void> {
  const { presets, levelPresets, name } = editor.doc;
  if (presets.length + levelPresets.length === 0) {
    editor.say('There are no presets to export');
    editor.dispatch(null);
    return;
  }
  try {
    const written = await saveFile(serializeLibrary({ presets, levelPresets }), LIBRARY_FILE, fileNameFor(`${name} presets`, LIBRARY_FILE), null);
    if (written !== undefined) editor.say(`Exported ${countText({ presets, levelPresets })}`);
  } catch (e) {
    editor.say(`Could not export: ${(e as Error).message}`);
  }
  editor.dispatch(null);
}
