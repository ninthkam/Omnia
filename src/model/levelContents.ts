import { levelOrigin } from './levels';
import type { Icon, Id, ItemElement, Level, LevelElement, Room, Sheet } from './types';

/**
 * Everything in a room's level: what is drawn in it, and the room's map
 * icons. An icon is one thing with two places: where it sits on the map, and
 * where it is in the level (until it is moved there, the same spot). Inside a
 * level it is handled as an item with `onMap` set, so moving, editing and
 * deleting work the same on both; the level commands write it back as an icon.
 */
export interface MapItem extends ItemElement {
  onMap: true;
  /** Its layer is locked: shown, but not to be picked. */
  locked?: true;
}

export function isOnMap(e: LevelElement): e is MapItem {
  return e.type === 'item' && (e as Partial<MapItem>).onMap === true;
}

export function isLocked(e: LevelElement): boolean {
  return (e as Partial<MapItem>).locked === true;
}

interface Shown {
  x: number;
  y: number;
  tile: number;
  locked: boolean;
  item: MapItem;
}
const shown = new WeakMap<Icon, Shown>();

/** An icon as its level shows it. The same object is returned until the icon or the level's origin changes. */
function asItem(icon: Icon, origin: { x: number; y: number }, tile: number, locked: boolean): MapItem {
  const was = shown.get(icon);
  if (was && was.x === origin.x && was.y === origin.y && was.tile === tile && was.locked === locked) return was.item;
  const place = icon.inLevel ?? { x: icon.x, y: icon.y, size: Math.min(icon.size, tile) };
  const item: MapItem = {
    id: icon.id,
    type: 'item',
    kind: icon.kind,
    x: place.x - origin.x,
    y: place.y - origin.y,
    size: place.size,
    label: icon.label,
    givesRequirementId: icon.givesRequirementId,
    requirementId: icon.requirementId ?? null,
    onMap: true,
    ...(icon.color && { color: icon.color }),
    ...(locked && { locked: true }),
  };
  shown.set(icon, { ...origin, tile, locked, item });
  return item;
}

interface Listed {
  icons: readonly Icon[];
  layers: Sheet['layers'];
  tile: number;
  list: readonly LevelElement[];
}
/** By room, which is replaced whenever its level changes. */
const listed = new WeakMap<Room, Listed>();

/** What is in a room's level, in drawing order. Icons on hidden layers are left out. The list is the same one until something in it changes. */
export function levelContents(room: Room, sheet: Pick<Sheet, 'icons' | 'layers'>, tile: number): readonly LevelElement[] {
  const was = listed.get(room);
  if (was && was.icons === sheet.icons && was.layers === sheet.layers && was.tile === tile) return was.list;
  const drawn = room.level?.elements ?? NOTHING;
  const origin = levelOrigin(room);
  const layers = new Map(sheet.layers.map((l) => [l.id, l]));
  const icons = sheet.icons
    .filter((i) => i.roomId === room.id && layers.get(i.layerId)?.visible !== false)
    .map((i) => asItem(i, origin, tile, layers.get(i.layerId)?.locked === true));
  let list = icons.length ? [...drawn, ...icons] : drawn;
  if (was && was.list.length === list.length && list.every((e, i) => e === was.list[i])) list = was.list;
  listed.set(room, { icons: sheet.icons, layers: sheet.layers, tile, list });
  return list;
}

const NOTHING: readonly LevelElement[] = [];

/** An icon after its item in the level changed. Its place on the map stays. */
export function iconFromItem(icon: Icon, was: MapItem, now: MapItem, origin: { x: number; y: number }): Icon {
  const moved = was.x !== now.x || was.y !== now.y || was.size !== now.size;
  return {
    ...icon,
    kind: now.kind,
    label: now.label,
    givesRequirementId: now.givesRequirementId,
    ...((now.requirementId || icon.requirementId) && { requirementId: now.requirementId }),
    ...(moved && { inLevel: { x: now.x + origin.x, y: now.y + origin.y, size: now.size } }),
  };
}

/** The keys and abilities a level's items give and ask for. */
export function levelRequirements(level: Level | null): Set<Id> {
  const out = new Set<Id>();
  for (const e of level?.elements ?? []) {
    if (e.type !== 'item') continue;
    const { givesRequirementId, requirementId } = e as ItemElement;
    if (givesRequirementId) out.add(givesRequirementId);
    if (requirementId) out.add(requirementId);
  }
  return out;
}

/** A level whose items give and ask for other keys and abilities, as `fn` says. The same level if nothing changed. */
export function mapLevelRequirements(level: Level | null, fn: (id: Id | null) => Id | null): Level | null {
  if (!level || levelRequirements(level).size === 0) return level;
  const elements = level.elements.map((e) => {
    if (e.type !== 'item') return e;
    const { givesRequirementId: gives = null, requirementId: needs = null } = e as ItemElement;
    const [g, n] = [fn(gives), fn(needs)];
    return g === gives && n === needs ? e : { ...e, givesRequirementId: g, requirementId: n };
  });
  return elements.every((e, i) => e === level.elements[i]) ? level : { ...level, elements };
}
