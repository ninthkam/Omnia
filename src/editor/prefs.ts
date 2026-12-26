import type { WheelMode } from '../input/wheel';

/**
 * App preferences: how this person likes the editor to behave on this
 * machine. Not part of the map, not saved in the project file, not undoable.
 */
export interface Prefs {
  wheelMode: WheelMode;
  /** Id of the newest "What's new" entry this person has already seen. */
  whatsNewSeen: string | null;
  /** Whether the left (layers and outliner) and right (inspector) panels are open. */
  leftPanel: boolean;
  rightPanel: boolean;
  /** Draw every requirement tether (on), or only those of selected doors and icons (off). */
  showTethers: boolean;
  /** Show the level inside each room on the world map (Shift+L). */
  showLevels: boolean;
  /** Show jumps, routes, callouts, wires, trigger areas and camera zones in levels (H). */
  showMarkup: boolean;
  /** Show trace photos in levels (U). */
  showPhotos: boolean;
  /** Show the levels next door round an open level (N). */
  showNeighbours: boolean;
  /** Whether the character panel is open in levels, and while playing (K). */
  characterInLevel: boolean;
  characterInPlay: boolean;
  /** Whether the presets drawer above the sheet tabs is open. */
  presetsOpen: boolean;
  /** Whether the minimap is shown in the corner of the map (M). */
  minimap: boolean;
  /** Whether the Tour of Omnia has opened by itself once in this browser. */
  tourSeen: boolean;
  /** Play the splash animation before the start menu (off: the menu shows at once). */
  splash: boolean;
}

const STORAGE_KEY = 'omnia.prefs.v1';
const DEFAULTS: Prefs = { wheelMode: 'auto', whatsNewSeen: null, leftPanel: true, rightPanel: true, showTethers: true, showLevels: true, showMarkup: true, showPhotos: true, showNeighbours: false, characterInLevel: false, characterInPlay: false, presetsOpen: false, minimap: true, tourSeen: false, splash: true };

export class PrefsStore {
  private value: Prefs;
  private listeners = new Set<() => void>();

  constructor(private storage: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null) {
    this.value = { ...DEFAULTS, ...this.load() };
  }

  get(): Prefs {
    return this.value;
  }

  set(patch: Partial<Prefs>): void {
    this.value = { ...this.value, ...patch };
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.value));
    } catch {
      // Storage full or unavailable: keep the preference for this session only.
    }
    for (const l of this.listeners) l();
  }

  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private load(): Partial<Prefs> {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Partial<Prefs>) : {};
    } catch {
      return {};
    }
  }
}
