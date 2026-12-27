/**
 * Keyboard shortcuts as data. Keys follow the design document's proposals and
 * can be changed here (or, later, from user settings) without touching code.
 * "Mod" means Cmd on Mac and Ctrl elsewhere.
 *
 * Copy, cut and paste (Mod+C, Mod+X, Mod+V) are not listed here: they use the
 * browser's own clipboard events so Omnia can read and write the system
 * clipboard without asking for permission (see src/main.tsx).
 */

/** Actions that keep repeating while their key is held down. */
export const REPEATING_ACTIONS: ReadonlySet<ActionId> = new Set<ActionId>([
  'edit.undo',
  'edit.redo',
  'nudge.left',
  'nudge.right',
  'nudge.up',
  'nudge.down',
  'nudgeCell.left',
  'nudgeCell.right',
  'nudgeCell.up',
  'nudgeCell.down',
]);

/** Actions that work while a level is open. The rest act on the map, which is out of sight, so they do nothing. */
export const LEVEL_ACTIONS: ReadonlySet<ActionId> = new Set<ActionId>([
  'edit.undo',
  'edit.redo',
  'grid.toggleVisible',
  'grid.toggleSnap',
  'view.fit',
  'file.save',
  'file.saveAs',
  'file.open',
  'file.export',
  'cancel',
  // Acting on the terrain in the level.
  'tool.select',
  'tool.block',
  'tool.slope',
  'tool.platform',
  'tool.eraser',
  'tool.item',
  'tool.figure',
  'tool.moving',
  'tool.obstacle',
  'tool.arc',
  'tool.route',
  'tool.callout',
  'tool.logic',
  'tool.camera',
  'view.markup',
  'trails.clear',
  'view.photos',
  'view.neighbours',
  'level.play',
  'view.character',
  'ground.type1',
  'ground.type2',
  'ground.type3',
  'ground.type4',
  'ground.type5',
  'ground.type6',
  'ground.type7',
  'terrain.flip',
  'edit.delete',
  'edit.selectAll',
  'edit.duplicate',
  'preset.save',
  'nudge.left',
  'nudge.right',
  'nudge.up',
  'nudge.down',
  'nudgeCell.left',
  'nudgeCell.right',
  'nudgeCell.up',
  'nudgeCell.down',
  'view.fitSelection',
]);

/** Actions that only mean something inside a level; on the map they do nothing. */
export const LEVEL_ONLY_ACTIONS: ReadonlySet<ActionId> = new Set<ActionId>([
  'tool.block',
  'tool.slope',
  'tool.platform',
  'tool.eraser',
  'tool.item',
  'tool.figure',
  'tool.moving',
  'tool.obstacle',
  'tool.arc',
  'tool.route',
  'tool.callout',
  'tool.logic',
  'tool.camera',
  'view.photos',
  'view.neighbours',
  'level.play',
  'view.character',
  'ground.type1',
  'ground.type2',
  'ground.type3',
  'ground.type4',
  'ground.type5',
  'ground.type6',
  'ground.type7',
  'terrain.flip',
]);

export type ActionId =
  | 'tool.select'
  | 'tool.room'
  | 'tool.door'
  | 'tool.icon'
  | 'tool.text'
  | 'tool.block'
  | 'tool.slope'
  | 'tool.platform'
  | 'tool.eraser'
  | 'tool.item'
  | 'tool.figure'
  | 'tool.moving'
  | 'tool.obstacle'
  | 'tool.arc'
  | 'tool.route'
  | 'tool.callout'
  | 'tool.logic'
  | 'tool.camera'
  | 'view.markup'
  | 'trails.clear'
  | 'view.photos'
  | 'view.neighbours'
  | 'ground.type1'
  | 'ground.type2'
  | 'ground.type3'
  | 'ground.type4'
  | 'ground.type5'
  | 'ground.type6'
  | 'ground.type7'
  | 'terrain.flip'
  | 'view.tethers'
  | 'view.levels'
  | 'preset.save'
  | 'file.save'
  | 'file.saveAs'
  | 'file.open'
  | 'file.export'
  | 'view.minimap'
  | 'door.type1'
  | 'door.type2'
  | 'door.type3'
  | 'door.type4'
  | 'door.type5'
  | 'door.type6'
  | 'edit.delete'
  | 'edit.selectAll'
  | 'edit.duplicate'
  | 'edit.merge'
  | 'edit.group'
  | 'edit.ungroup'
  | 'nudge.left'
  | 'nudge.right'
  | 'nudge.up'
  | 'nudge.down'
  | 'nudgeCell.left'
  | 'nudgeCell.right'
  | 'nudgeCell.up'
  | 'nudgeCell.down'
  | 'edit.undo'
  | 'edit.redo'
  | 'grid.toggleVisible'
  | 'grid.toggleSnap'
  | 'view.fit'
  | 'view.fitSelection'
  | 'outliner.search'
  | 'level.open'
  | 'level.play'
  | 'view.character'
  | 'cancel';

export interface KeyBinding {
  action: ActionId;
  keys: string[];
}

export type Keymap = KeyBinding[];

export const DEFAULT_KEYMAP: Keymap = [
  { action: 'tool.select', keys: ['V'] },
  { action: 'tool.room', keys: ['R'] },
  { action: 'tool.door', keys: ['D'] },
  { action: 'tool.icon', keys: ['I'] },
  { action: 'tool.text', keys: ['T'] },
  // Level tools (v2 step 2), and F to turn a sloped floor into a sloped ceiling.
  { action: 'tool.block', keys: ['B'] },
  { action: 'tool.slope', keys: ['S'] },
  { action: 'tool.platform', keys: ['P'] },
  { action: 'tool.eraser', keys: ['E'] },
  { action: 'terrain.flip', keys: ['F'] },
  // Items and the player figure in a level (v2 step 4a). I is the Icon tool on the map.
  { action: 'tool.item', keys: ['I'] },
  { action: 'tool.figure', keys: ['C'] },
  // Moving things (v2 step 4b). M is the minimap on the map. 1 to 4 pick one while the tool is active.
  { action: 'tool.moving', keys: ['M'] },
  // Obstacles (v3 step 6). 1 to 6 pick one while the tool is active.
  { action: 'tool.obstacle', keys: ['O'] },
  // Markup in a level (v2 step 5). R and T are Room and Text on the map. 1 to 3 pick the kind of route while the tool is active.
  { action: 'tool.arc', keys: ['J'] },
  { action: 'tool.route', keys: ['R'] },
  { action: 'tool.callout', keys: ['T'] },
  // On the map H and X work on the lines of the last go (v3.1 step 2a).
  { action: 'view.markup', keys: ['H'] },
  // The lines of the last attempts at playing a level (v3 step 7a).
  { action: 'trails.clear', keys: ['X'] },
  // Trace photos (v2 step 7a).
  { action: 'view.photos', keys: ['U'] },
  // The levels next door (v2 step 7c).
  { action: 'view.neighbours', keys: ['N'] },
  // Triggers and wires (v2 step 6a). 1 to 3 pick the trigger while the tool is active.
  { action: 'tool.logic', keys: ['W'] },
  // Camera zones (v2 step 6b). 1 and 2 pick the kind while the tool is active.
  { action: 'tool.camera', keys: ['Z'] },
  // Types of ground in a level, in the order solid, kill, water, breakable, crumbling, bumper, climbable (door types on the map).
  // In the Ground and Platform tools they pick what is drawn next; otherwise they change the selected pieces.
  { action: 'ground.type1', keys: ['1'] },
  { action: 'ground.type2', keys: ['2'] },
  { action: 'ground.type3', keys: ['3'] },
  { action: 'ground.type4', keys: ['4'] },
  { action: 'ground.type5', keys: ['5'] },
  { action: 'ground.type6', keys: ['6'] },
  { action: 'ground.type7', keys: ['7'] },
  // Show every requirement tether, or only those of the selected doors and icons.
  { action: 'view.tethers', keys: ['L'] },
  // Show or hide the levels inside rooms on the world map (an addition to the design's list).
  { action: 'view.levels', keys: ['Shift+L'] },
  // Show or hide the minimap (an addition to the design's list).
  { action: 'view.minimap', keys: ['M'] },
  // Door types, in the order open, locked, breakable, one-way, secret, gate.
  // In the Door tool they pick the type of the next door; otherwise they change the selected doors.
  { action: 'door.type1', keys: ['1'] },
  { action: 'door.type2', keys: ['2'] },
  { action: 'door.type3', keys: ['3'] },
  { action: 'door.type4', keys: ['4'] },
  { action: 'door.type5', keys: ['5'] },
  { action: 'door.type6', keys: ['6'] },
  { action: 'edit.delete', keys: ['Delete', 'Backspace'] },
  { action: 'edit.selectAll', keys: ['Mod+A'] },
  { action: 'edit.duplicate', keys: ['Mod+D'] },
  { action: 'edit.merge', keys: ['Mod+E'] },
  { action: 'edit.group', keys: ['Mod+G'] },
  { action: 'edit.ungroup', keys: ['Mod+Shift+G'] },
  { action: 'nudge.left', keys: ['ArrowLeft'] },
  { action: 'nudge.right', keys: ['ArrowRight'] },
  { action: 'nudge.up', keys: ['ArrowUp'] },
  { action: 'nudge.down', keys: ['ArrowDown'] },
  { action: 'nudgeCell.left', keys: ['Shift+ArrowLeft'] },
  { action: 'nudgeCell.right', keys: ['Shift+ArrowRight'] },
  { action: 'nudgeCell.up', keys: ['Shift+ArrowUp'] },
  { action: 'nudgeCell.down', keys: ['Shift+ArrowDown'] },
  { action: 'edit.undo', keys: ['Mod+Z'] },
  { action: 'edit.redo', keys: ['Mod+Shift+Z', 'Mod+Y'] },
  { action: 'grid.toggleVisible', keys: ['G'] },
  { action: 'grid.toggleSnap', keys: ['Shift+G'] },
  { action: 'view.fit', keys: ['Shift+1'] },
  { action: 'view.fitSelection', keys: ['Shift+2'] },
  { action: 'outliner.search', keys: ['Mod+F'] },
  // Open the level inside the selected room (an addition to the design's list; Esc goes back).
  { action: 'level.open', keys: ['Enter'] },
  // Play the open level (v3 step 1). The controls while playing are in playControls.ts.
  { action: 'level.play', keys: ['Enter'] },
  // The test character's settings, in a level and while playing (v3 step 2).
  { action: 'view.character', keys: ['K'] },
  { action: 'preset.save', keys: ['Mod+Shift+P'] },
  // Mod+O and Mod+Shift+S are additions to the design's list (Open, Save As).
  { action: 'file.save', keys: ['Mod+S'] },
  { action: 'file.saveAs', keys: ['Mod+Shift+S'] },
  { action: 'file.open', keys: ['Mod+O'] },
  // Export image: an addition to the design's list (Mod+E is Merge).
  { action: 'file.export', keys: ['Mod+Shift+E'] },
  { action: 'cancel', keys: ['Escape'] },
];

interface Chord {
  mod: boolean;
  shift: boolean;
  alt: boolean;
  key: string;
}

export function parseChord(text: string): Chord {
  const parts = text.split('+');
  const key = parts.pop()!.toUpperCase();
  const mods = new Set(parts.map((p) => p.toLowerCase()));
  return { mod: mods.has('mod'), shift: mods.has('shift'), alt: mods.has('alt'), key };
}

export interface KeyEventLike {
  code: string;
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/**
 * The physical key, independent of Shift and keyboard layout quirks:
 * KeyZ -> Z, Digit1 -> 1. Falls back to `key` for named keys (Escape, ArrowUp).
 */
export function keyName(e: KeyEventLike): string {
  if (e.code.startsWith('Key')) return e.code.slice(3);
  if (e.code.startsWith('Digit')) return e.code.slice(5);
  return e.key.length === 1 ? e.key.toUpperCase() : e.key.toUpperCase();
}

/**
 * The action a key press stands for. The map and a level can use the same key
 * for different things (I, R, 1 to 6), so one that works where the person is
 * comes first; else the first with that key, so the browser's own shortcut
 * does not run instead.
 */
export function matchAction(e: KeyEventLike, keymap: Keymap, mac: boolean, inLevel = false): ActionId | null {
  const mod = mac ? e.metaKey : e.ctrlKey;
  // The other platform's modifier (Ctrl on Mac) is not part of any shortcut.
  const stray = mac ? e.ctrlKey : e.metaKey;
  if (stray) return null;
  const key = keyName(e);
  const hits = keymap.filter((b) =>
    b.keys.some((k) => {
      const c = parseChord(k);
      return c.key === key && c.mod === mod && c.shift === e.shiftKey && c.alt === e.altKey;
    }),
  );
  return (hits.find((b) => (inLevel ? LEVEL_ACTIONS.has(b.action) : !LEVEL_ONLY_ACTIONS.has(b.action))) ?? hits[0])?.action ?? null;
}

/** Human-readable shortcut for tooltips, e.g. "⌘⇧Z" on Mac. */
export function shortcutLabel(keymap: Keymap, action: ActionId, mac: boolean): string {
  const first = keymap.find((b) => b.action === action)?.keys[0];
  if (!first) return '';
  const c = parseChord(first);
  const key = c.key === 'ESCAPE' ? 'Esc' : c.key === 'ENTER' ? 'Enter' : c.key;
  if (mac) return `${c.mod ? '⌘' : ''}${c.alt ? '⌥' : ''}${c.shift ? '⇧' : ''}${key}`;
  return [c.mod && 'Ctrl', c.alt && 'Alt', c.shift && 'Shift', key].filter(Boolean).join('+');
}
