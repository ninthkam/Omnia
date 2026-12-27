import { doorLabel, usesRequirement } from '../commands/doors';
import { iconKindLabel } from '../commands/items';
import type { Opening } from '../geometry/openings';
import type { PlayItem, Touch } from '../play/items';
import type { DoorState, Hindrance } from '../play/rooms';

/** What is said while a level is played: what was found, and what a door or lock needs. */

export interface Names {
  /** Of a key or ability, and of a room. */
  requirement: (id: string) => string | null;
  room: (id: string) => string | null;
  /** The moves that a key or ability gives the character. */
  moves: (id: string) => readonly string[];
}

/** What came of touching an item, or null if there is nothing to say. */
export function touchWords({ item, fresh }: Touch, names: Names): string | null {
  const name = item.label.trim() || iconKindLabel(item.kind);
  if (item.role === 'save') return 'Saved here';
  if (item.role === 'lock') return `Opened with ${(item.needs && names.requirement(item.needs)) || 'its key'}`;
  const got = item.gives && (names.requirement(item.gives) ?? name);
  const beaten = item.role === 'foe' ? `${name} counts as beaten` : null;
  if (!got) return beaten ?? (item.role === 'pickup' ? `Got ${name}` : null);
  const moves = names.moves(item.gives!);
  const gain = !fresh ? `Got ${got}, which you already had` : moves.length > 0 ? `Got ${got}. You can now use: ${moves.join(', ')}` : `Got ${got}`;
  return beaten ? `${beaten}. ${gain}` : gain;
}

export function lockWords(item: PlayItem, names: Names): string {
  return item.needs ? `Needs ${names.requirement(item.needs) ?? 'its key'}` : 'This lock has no key set';
}

const WHY: Record<Hindrance, string> = {
  nowhere: 'leads to no room',
  held: 'press down to drop through',
  blocked: 'blocked on the other side',
  small: 'too small to get through',
};

/** Where a door leads, and what keeps it shut. */
export function exitWords(o: Opening, state: DoorState, names: Names, why: Hindrance | null = null): string {
  const room = o.toRoomId ? names.room(o.toRoomId) || 'unnamed room' : null;
  if (o.door.type === 'oneWay' && o.direction === 'in') return `${room ? `From ${room}` : 'Entrance'}: no way out here`;
  const to = room ? `To ${room}` : 'Exit';
  if (state === 'shut') return `${to}: shut`;
  const { type, requirementId } = o.door;
  if (usesRequirement(type)) return `${to}: ${requirementId ? `needs ${names.requirement(requirementId) ?? 'its key'}` : 'locked, with nothing set to open it'}`;
  if (why) return `${to}: ${WHY[why]}`;
  if (type === 'breakable' || type === 'secret') return `${to}: ${doorLabel({ ...o.door, side: o.side }).toLowerCase()}`;
  return to;
}
