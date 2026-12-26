import { NO_CONTROLS, type Controls } from '../play/character';

/**
 * The controls of play mode as data, like the shortcuts in keymap.ts. Keys
 * are named by where they are (`KeyA` is the key right of Caps Lock on every
 * layout), so A and D stay under the same fingers.
 */

export type PlayAction = 'left' | 'right' | 'jump' | 'up' | 'run' | 'down' | 'dash' | 'grab' | 'use' | 'respawn' | 'stop';

export interface PlayKey {
  action: PlayAction;
  keys: string[];
}

export const PLAY_KEYS: readonly PlayKey[] = [
  { action: 'left', keys: ['ArrowLeft', 'KeyA'] },
  { action: 'right', keys: ['ArrowRight', 'KeyD'] },
  { action: 'jump', keys: ['Space'] },
  { action: 'up', keys: ['ArrowUp', 'KeyW'] }, // climbs, and jumps anywhere else
  { action: 'run', keys: ['ShiftLeft', 'ShiftRight'] },
  { action: 'down', keys: ['ArrowDown', 'KeyS'] },
  { action: 'dash', keys: ['KeyX', 'KeyJ'] }, // one for each hand
  { action: 'grab', keys: ['KeyC', 'KeyL'] },
  { action: 'use', keys: ['KeyE'] },
  { action: 'respawn', keys: ['KeyR'] },
  { action: 'stop', keys: ['Escape'] },
];

/** Buttons by their number on a standard gamepad. */
export interface PadButton {
  action: PlayAction;
  buttons: number[];
}

export const PLAY_BUTTONS: readonly PadButton[] = [
  { action: 'left', buttons: [14] },
  { action: 'right', buttons: [15] },
  { action: 'up', buttons: [12] },
  { action: 'down', buttons: [13] },
  { action: 'jump', buttons: [0] }, // A, or Cross
  { action: 'run', buttons: [7] }, // right trigger
  { action: 'dash', buttons: [2] }, // X, or Square
  { action: 'grab', buttons: [6] }, // left trigger
  { action: 'use', buttons: [3] }, // Y, or Triangle
  { action: 'respawn', buttons: [8] }, // View, or Share
  { action: 'stop', buttons: [9] }, // Menu, or Options
];

/** The left stick: its two axes, how far it moves before it counts, how far is all the way, and how far up or down is up or down. */
export const PLAY_STICK = { x: 0, y: 1, dead: 0.2, full: 0.9, upright: 0.6 };

/** What the bar over the level says, keyboard first. Some only while the character can do it (and has something to climb, or a lever to pull). */
export const PLAY_HINTS: readonly { label: string; keys: string; pad: string; needs?: 'dash' | 'climb' | 'swim' | 'use' }[] = [
  { label: 'Move', keys: '← →', pad: 'Stick' },
  { label: 'Jump', keys: 'Space', pad: 'A' },
  { label: 'Run', keys: 'Shift', pad: 'RT' },
  { label: 'Dash', keys: 'X', pad: 'X', needs: 'dash' },
  { label: 'Grab', keys: 'C', pad: 'LT', needs: 'climb' },
  { label: 'Swim', keys: '↑ ↓', pad: 'Stick', needs: 'swim' },
  { label: 'Use', keys: 'E', pad: 'Y', needs: 'use' },
  { label: 'Drop', keys: '↓', pad: '↓' },
  { label: 'Respawn', keys: 'R', pad: 'View' },
];

export function playAction(code: string, keys = PLAY_KEYS): PlayAction | null {
  return keys.find((k) => k.keys.includes(code))?.action ?? null;
}

/** What a gamepad is doing. */
export interface PadState {
  held: ReadonlySet<PlayAction>;
  /** The stick, from -1 to 1. */
  move: number;
  /** How far it is tilted up (1) or down (-1). */
  tilt: number;
}

export const PAD_AT_REST: PadState = { held: new Set(), move: 0, tilt: 0 };

type PadLike = Pick<Gamepad, 'axes' | 'buttons'>;

export function readPad(pad: PadLike, buttons = PLAY_BUTTONS, stick = PLAY_STICK): PadState {
  const held = new Set<PlayAction>();
  for (const b of buttons) if (b.buttons.some((i) => pad.buttons[i]?.pressed || (pad.buttons[i]?.value ?? 0) > 0.4)) held.add(b.action);
  const x = pad.axes[stick.x] ?? 0;
  const y = pad.axes[stick.y] ?? 0;
  if (Math.abs(y) > stick.upright) held.add(y > 0 ? 'down' : 'up');
  const far = (v: number) => Math.min(1, Math.max(0, (Math.abs(v) - stick.dead) / (stick.full - stick.dead))) * Math.sign(v);
  return { held, move: far(x), tilt: -far(y) || 0 };
}

/** Keyboard and gamepad together, as what the character is told. `keys` are in the order they were pressed: of left and right, the later one wins. */
export function combine(keys: readonly PlayAction[], pad: PadState): Controls {
  const on = (a: PlayAction) => keys.includes(a) || pad.held.has(a);
  const side = keys.findLast((a) => a === 'left' || a === 'right');
  const padSide = pad.held.has('left') !== pad.held.has('right') ? (pad.held.has('left') ? -1 : 1) : pad.move;
  return { ...NO_CONTROLS, move: side ? (side === 'left' ? -1 : 1) : padSide, run: on('run'), jump: on('jump'), down: on('down'), dash: on('dash'), grab: on('grab'), up: on('up'), upJumps: keys.includes('up'), use: on('use'), tilt: keys.includes('up') || keys.includes('down') ? 0 : pad.tilt };
}
