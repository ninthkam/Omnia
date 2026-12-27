import { LevelIndex } from '../editor/levelIndex';
import type { Editor } from '../editor/editor';
import { openingsOf, type Opening } from '../geometry/openings';
import { combine, PAD_AT_REST, PLAY_HINTS, playAction, readPad, type PadState, type PlayAction } from '../input/playControls';
import { isTypingTarget } from '../input/platform';
import { cameraSize, clampTilesPerCell, levelOrigin, playerHeight, tileSize } from '../model/levels';
import { currentCharacter, movesGivenBy } from '../model/characters';
import { levelContents } from '../model/levelContents';
import { isTrace } from '../model/photos';
import { isFigure } from '../model/terrain';
import type { Id, LevelElement, Project, Room, Vec } from '../model/types';
import type { MeasureText } from '../model/items';
import { kitOf } from '../play/profile';
import { PlaySession } from '../play/session';
import { inPlay, setUpPlay, type RoomOnMap } from '../play/setup';
import { STILL } from '../render/level';
import type { RunTrails } from '../render/mapTrails';
import { cameraFor, renderPlay } from '../render/play';
import { getTheme } from '../themes';
import type { Camera } from './camera';

/** What play mode needs from the canvas it is shown on. */
export interface PlayHost {
  readonly canvas: HTMLCanvasElement;
  readonly editor: Editor;
  measureText(): MeasureText;
  /** Puts away whatever is being done to the level. */
  cancelGesture(): void;
  /** Shows all of the open level. */
  fitLevel(): void;
  /** Whether trails are shown, along with the markup. */
  showsMarkup(): boolean;
  /** Draws now. */
  drawNow(): void;
}

const USE_HINT = PLAY_HINTS.find((h) => h.needs === 'use')!;

/** A room as it is drawn while it is played. */
interface Scene {
  room: Room;
  contents: readonly LevelElement[];
  terrain: LevelIndex;
  openings: readonly Opening[];
}

interface Playing {
  session: PlaySession;
  /** The room play started in, whose level is open meanwhile. */
  home: Id;
  /** The room the character is in, and those it has been in. */
  scene: Scene;
  scenes: Map<Id, Scene>;
  doc: Project;
  /** The document the character was last read from. */
  tuned: Project;
  /** The world it is in, as the editor counts those opened. */
  world: number;
  /** How many edits could be undone at the start, and how many since were undone. */
  edits: number;
  undone: number;
}

/**
 * Plays the open level on the canvas, and those its doors lead to: keyboard,
 * gamepad and clicks go to the character, and the level it is in is drawn as
 * its camera shows it. It only reads the document. If the character's settings change it carries on with them; if
 * anything else does, it stops.
 */
export class PlayMode {
  private now: Playing | null = null;
  /** The keys held, oldest first. Two may do the same thing. */
  private keys: { code: string; action: PlayAction }[] = [];
  private pad: PadState = PAD_AT_REST;
  /** Gamepad buttons that were down when play started, or carried on: they count once let go. */
  private stale: ReadonlySet<PlayAction> = new Set();
  private lastPadActions: ReadonlySet<PlayAction> = new Set();
  private camera: Camera | null = null;
  private frameId = 0;
  private lastUses: PlaySession['uses'] | null = null;
  private listeners = new Set<() => void>();
  private cleanup: (() => void)[] = [];
  paused = false;
  /** The ways the character went in the last go, in every room it was in. They stay after play stops, until the next go. */
  trails: RunTrails | null = null;
  /** The world they were made in. */
  private trailsOf = -1;
  /** Whether the gamepad was used last, for what the bar says. */
  usingPad = false;

  constructor(private host: PlayHost) {}

  get active(): boolean {
    return this.now !== null;
  }

  get session(): PlaySession | null {
    return this.now?.session ?? null;
  }

  /** The name of the room being played. */
  get roomName(): string {
    return this.now?.scene.room.name ?? '';
  }

  /** Tells when play starts, stops or pauses, goes to another room, or its controls change, not at every frame. */
  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private tell(): void {
    for (const l of this.listeners) l();
  }

  /** Plays the open level. Returns false if there is none, or nowhere in it to start. */
  start(): boolean {
    const { editor } = this.host;
    if (this.now || editor.levelRoomId === null) return false;
    const room = editor.index.room(editor.levelRoomId);
    if (!room) return false;
    this.trails = null;
    this.host.cancelGesture();
    editor.cancelPreview();
    const { doc } = editor;
    const { contents, openings } = this.onMap(room);
    const setup = setUpPlay(room, contents, doc, openings, editor.elementSelection, (id) => {
      const next = editor.index.room(id);
      return next ? this.onMap(next) : null;
    });
    if (!setup) {
      editor.say('There is no space for the character in this level');
      editor.dispatch(null);
      return false;
    }
    const scene = this.sceneOf(room);
    this.now = { session: new PlaySession(setup), home: room.id, scene, scenes: new Map([[room.id, scene]]), doc, tuned: doc, world: editor.generation, edits: editor.undoDepth, undone: 0 };
    this.lastUses = this.now.session.uses;
    this.keys = [];
    this.pad = PAD_AT_REST;
    this.stale = this.lastPadActions = heldOnPad();
    this.paused = false;
    this.listen();
    this.tell();
    this.host.canvas.focus({ preventScroll: true });
    this.frameId = requestAnimationFrame(this.loop);
    return true;
  }

  private onMap(room: Room): RoomOnMap {
    const { editor } = this.host;
    return { room, contents: levelContents(room, editor.activeSheet, tileSize(editor.doc.settings)), openings: openingsOf(room.id, editor.index.doorsOfRoom(room.id)) };
  }

  private sceneOf(room: Room): Scene {
    const { editor } = this.host;
    const player = playerHeight(editor.doc.settings);
    const { contents: all, openings } = this.onMap(room);
    const contents = inPlay(room, all, player).filter((e) => !isTrace(e) && !isFigure(e));
    const terrain = new LevelIndex().sync(contents, player, this.host.measureText(), editor.wireEndsOf(room));
    terrain.markup = false;
    return { room, contents, terrain, openings };
  }

  /** Draws the room the character is in from now on. */
  private followRoom(): void {
    const now = this.now!;
    const { id } = now.session.room;
    if (id === now.scene.room.id) return;
    let scene = now.scenes.get(id);
    if (!scene) now.scenes.set(id, (scene = this.sceneOf(this.host.editor.index.room(id)!)));
    now.scene = scene;
    this.tell();
  }

  /** Back to editing: the level it started in as it was, or the one of the room the character is in now. With `stay` it leaves alone what is open. */
  stop(stay = false): void {
    if (!this.now) return;
    cancelAnimationFrame(this.frameId);
    for (const c of this.cleanup) c();
    this.cleanup = [];
    const { home, scene: { room }, doc, session, world } = this.now;
    this.now = null;
    this.camera = null;
    this.paused = false;
    if (!stay && room.id !== home) {
      this.host.editor.switchLevel(room.id);
      this.host.fitLevel();
    }
    this.keepTrails({ tile: tileSize(doc.settings), rooms: session.trails.finish() }, world, stay);
    this.tell();
    this.host.drawNow();
    this.host.canvas.focus({ preventScroll: true });
  }

  private keepTrails(trails: RunTrails, world: number, quiet: boolean): void {
    const { editor } = this.host;
    if (trails.rooms.size === 0 || editor.generation !== world) return;
    this.trails = trails;
    this.trailsOf = world;
    // Play also stops because something else was opened or changed.
    if (quiet) return;
    const here = trails.rooms.get(editor.levelRoomId ?? '')?.length ?? 0;
    const others = trails.rooms.size - (here > 0 ? 1 : 0);
    editor.say(!this.host.showsMarkup() ? 'The lines of the way you went are hidden (H shows them)' : others > 0 ? `The lines show the way you went, in ${trails.rooms.size} rooms (X clears them)` : here === 1 ? 'The line shows the way you went (X clears it)' : `The lines show your last ${here} attempts (X clears them)`);
    editor.dispatch(null);
  }

  clearTrails(): void {
    if (!this.trails) return;
    this.trails = null;
    this.host.editor.say('Trails cleared');
    this.host.editor.dispatch(null);
  }

  /** Play is of the level as it was at the start, so it ends if that is no longer what is open. The character may change, even while a slider is dragged. */
  check(): void {
    const { now } = this;
    if (this.trails && this.host.editor.generation !== this.trailsOf) this.trails = null;
    if (!now) return;
    const { editor } = this.host;
    if (editor.doc.sheets !== now.doc.sheets || editor.doc.settings !== now.doc.settings || editor.levelRoomId !== now.home) return this.stop(true);
    if (editor.displayDoc === now.tuned) return;
    now.tuned = editor.displayDoc;
    now.session.setKit(kitOf(now.tuned));
    this.tellUses();
  }

  /** The bar over the level names the moves there is a use for, which may change with a setting or a pickup. */
  private tellUses(): void {
    const { uses } = this.now!.session;
    const was = this.lastUses;
    this.lastUses = uses;
    if (was && (uses.dash !== was.dash || uses.climb !== was.climb || uses.swim !== was.swim || uses.use !== was.use)) this.tell();
  }

  /** Undoes a change to the character made since play started, and never an edit from before it. */
  undo(): void {
    const { now } = this;
    const { editor } = this.host;
    if (!now || editor.undoDepth <= now.edits) return;
    now.undone++;
    editor.undo();
  }

  redo(): void {
    const { now } = this;
    const { editor } = this.host;
    if (!now || now.undone === 0 || !editor.canRedo) return;
    now.undone--;
    editor.redo();
  }

  private listen(): void {
    const on = <E extends Event>(target: EventTarget, type: string, fn: (e: E) => void) => {
      target.addEventListener(type, fn as EventListener);
      this.cleanup.push(() => target.removeEventListener(type, fn as EventListener));
    };
    on<KeyboardEvent>(window, 'keydown', (e) => this.onKey(e, true));
    on<KeyboardEvent>(window, 'keyup', (e) => this.onKey(e, false));
    on(window, 'blur', () => this.pause());
    // Typing in the panel is not for the character, so it lets go of everything.
    on(document, 'focusin', (e) => {
      if (!isTypingTarget(e.target)) return;
      this.keys = [];
      this.send(e.timeStamp);
    });
    on(document, 'visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.pause();
    });
  }

  private pause(): void {
    if (!this.now || this.paused) return;
    this.paused = true;
    this.keys = [];
    this.now.session.pause();
    this.tell();
  }

  private resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.tell();
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    if (isTypingTarget(e.target)) return;
    if (e.key === 'Meta') {
      // A Mac does not tell about keys let go while Cmd is held, so they are all let go now.
      this.keys = [];
      return this.send(e.timeStamp);
    }
    const action = playAction(e.code);
    // Browser shortcuts, such as reloading the page, are left alone.
    if (!action || (down && (e.metaKey || e.ctrlKey || e.altKey))) return;
    e.preventDefault();
    if (e.repeat) return;
    if (down) {
      this.setUsingPad(false);
      if (action === 'stop') return this.stop();
      this.resume();
      if (action === 'respawn') return this.now!.session.respawn();
      this.keys.push({ code: e.code, action });
    } else this.keys = this.keys.filter((k) => k.code !== e.code);
    this.send(e.timeStamp);
  }

  private send(at: number): void {
    this.now?.session.control(at, combine(this.keys.map((k) => k.action), this.pad));
  }

  private setUsingPad(yes: boolean): void {
    if (this.usingPad === yes) return;
    this.usingPad = yes;
    this.tell();
  }

  private readGamepad(at: number): void {
    const found = gamepad();
    const read = found ? readPad(found) : PAD_AT_REST;
    this.stale = new Set([...this.stale].filter((a) => read.held.has(a)));
    const held = new Set([...read.held].filter((a) => !this.stale.has(a)));
    const pressed = [...held].filter((a) => !this.lastPadActions.has(a));
    this.lastPadActions = read.held;
    const same = read.move === this.pad.move && read.tilt === this.pad.tilt && held.size === this.pad.held.size && [...held].every((a) => this.pad.held.has(a));
    if (pressed.length > 0 || read.move !== 0 || read.tilt !== 0) this.setUsingPad(true);
    if (pressed.includes('stop')) return this.stop();
    if (pressed.length > 0 && this.paused) {
      // The button that carries on does nothing else.
      this.stale = read.held;
      return this.resume();
    }
    if (pressed.includes('respawn')) this.now!.session.respawn();
    this.pad = { held, move: read.move, tilt: read.tilt };
    if (!same) this.send(at);
  }

  private loop = (at: number): void => {
    if (!this.now) return;
    this.frameId = requestAnimationFrame(this.loop);
    this.readGamepad(at);
    if (!this.now) return;
    if (!this.paused) this.now.session.advance(at);
    this.followRoom();
    this.tellUses();
    this.host.drawNow();
  };

  /** A click puts the character there. After a pause, the first one only carries on. */
  click(screen: Vec): void {
    const { now, camera } = this;
    if (!now || !camera) return;
    if (this.paused) return this.resume();
    const { settings } = now.doc;
    const tile = tileSize(settings);
    const origin = levelOrigin(now.scene.room);
    const { session } = now;
    const at = { x: (screen.x / camera.zoom + camera.x - origin.x) / tile, y: (screen.y / camera.zoom + camera.y - origin.y) / tile };
    // The pointer is where the middle of the character goes.
    session.place({ x: at.x, y: at.y + session.body.height / 2 });
  }

  draw(ctx: CanvasRenderingContext2D, size: { width: number; height: number }, dpr: number): void {
    const { now } = this;
    if (!now) return;
    this.followRoom();
    const { scene } = now;
    const { editor } = this.host;
    const { settings, requirements } = now.doc;
    const tile = tileSize(settings);
    const origin = levelOrigin(scene.room);
    const frame = now.session.frame();
    this.camera = cameraFor(frame.view, tile, origin, size, dpr);
    renderPlay(ctx, {
      frame,
      openings: scene.openings,
      useKey: USE_HINT[this.usingPad ? 'pad' : 'keys'],
      names: {
        requirement: (id) => requirements.find((r) => r.id === id)?.name ?? null,
        room: (id) => editor.index.room(id)?.name ?? null,
        moves: (id) => movesGivenBy(currentCharacter(now.tuned), id),
      },
      level: {
        ...STILL,
        room: scene.room,
        index: editor.index,
        grid: settings.grid,
        tile,
        tilesPerCell: clampTilesPerCell(settings.scale.tilesPerCell),
        origin,
        theme: getTheme(settings.themeId),
        camera: this.camera,
        ...size,
        dpr,
        requirements: new Map(requirements.map((r) => [r.id, r])),
        showRoomNames: false,
        contents: scene.contents,
        terrain: scene.terrain,
        ...(frame.changed.size > 0 && { changed: new Map([...frame.changed].map((p) => [p.id, p])) }),
        moved: frame.moved,
        signals: frame.signals,
        doors: frame.doors,
        items: frame.items,
        hazards: frame.hazards,
        hunters: frame.hunters,
        share: frame.share,
        time: frame.time,
        savedAt: frame.savedAt,
        player: playerHeight(settings),
        screen: cameraSize(settings),
        neighbours: [],
        picture: { alone: true, background: true },
      },
    });
  }

  destroy(): void {
    this.stop(true);
    this.listeners.clear();
  }
}

function gamepad(): Gamepad | null {
  const pads = typeof navigator.getGamepads === 'function' ? [...navigator.getGamepads()].filter((p): p is Gamepad => p !== null && p.connected) : [];
  // The one in use, if there are several.
  return pads.find((p) => p.buttons.some((b) => b.pressed) || p.axes.some((a) => Math.abs(a) > 0.3)) ?? pads[0] ?? null;
}

function heldOnPad(): ReadonlySet<PlayAction> {
  const pad = gamepad();
  return pad ? readPad(pad).held : new Set();
}
