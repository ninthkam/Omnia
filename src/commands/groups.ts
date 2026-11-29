import { newId } from '../model/ids';
import type { Group, Project } from '../model/types';
import { compound, type Command } from './command';
import { setRoomProps, setSheetList } from './rooms';
import { sheetLens } from './settings';

/** Group commands. Groups are one level deep: a room belongs to at most one group. */

export function nextGroupName(groups: readonly Group[]): string {
  let max = 0;
  for (const g of groups) {
    const m = /^Group (\d+)$/.exec(g.name);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `Group ${max + 1}`;
}

/**
 * Puts rooms into a new group. Rooms already in other groups move to the new
 * one; groups left empty are removed. Needs at least two rooms.
 */
export function groupRooms(doc: Project, sheetId: string, roomIds: string[]): { command: Command; groupId: string } | null {
  if (roomIds.length < 2) return null;
  const sheet = sheetLens(sheetId).get(doc);
  const ids = new Set(roomIds);
  const group: Group = { id: newId(), name: nextGroupName(sheet.groups) };
  const stillUsed = new Set(sheet.rooms.filter((r) => !ids.has(r.id) && r.groupId).map((r) => r.groupId));
  const groups = [...sheet.groups.filter((g) => stillUsed.has(g.id)), group];
  const list = setSheetList(doc, sheetId, 'groups', groups, 'Group')!;
  const assign = setRoomProps(doc, sheetId, roomIds, { groupId: group.id }, 'Group')!;
  return { command: compound('Group', [list, assign]), groupId: group.id };
}

/** Dissolves groups; their rooms stay where they are. */
export function ungroup(doc: Project, sheetId: string, groupIds: Iterable<string>): Command | null {
  const gs = new Set(groupIds);
  if (gs.size === 0) return null;
  const sheet = sheetLens(sheetId).get(doc);
  const roomIds = sheet.rooms.filter((r) => r.groupId && gs.has(r.groupId)).map((r) => r.id);
  const unassign = setRoomProps(doc, sheetId, roomIds, { groupId: null }, 'Ungroup');
  const list = setSheetList(doc, sheetId, 'groups', sheet.groups.filter((g) => !gs.has(g.id)), 'Ungroup');
  const parts = [unassign, list].filter((c): c is Command => c !== null);
  return parts.length ? compound('Ungroup', parts) : null;
}

export function renameGroup(doc: Project, sheetId: string, id: string, name: string): Command | null {
  const sheet = sheetLens(sheetId).get(doc);
  return setSheetList(doc, sheetId, 'groups', sheet.groups.map((g) => (g.id === id ? { ...g, name } : g)), 'Rename group');
}

/** Adds groups as they are (used when pasting copies of grouped rooms). */
export function addGroups(doc: Project, sheetId: string, groups: Group[]): Command | null {
  if (groups.length === 0) return null;
  const sheet = sheetLens(sheetId).get(doc);
  return setSheetList(doc, sheetId, 'groups', [...sheet.groups, ...groups], 'Paste');
}
