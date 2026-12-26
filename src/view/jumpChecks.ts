import type { Editor } from '../editor/editor';
import { outsideElements } from '../geometry/levelTerrain';
import { levelOrigin, playerHeight, tileSize } from '../model/levels';
import { isArc } from '../model/markup';
import { isTerrain } from '../model/terrain';
import type { ArcElement, Id, LevelElement, Rect, Room, Vec } from '../model/types';
import { bodyOf, type Body } from '../play/body';
import { checkJump, findReach, furthest, mattersToJumps, newReach, stillWorld, type Reach, type Verdict } from '../play/jumps';
import type { PlayWorld } from '../play/playWorld';
import { movesOf, type Moves } from '../play/profile';

/**
 * Checks the jump arcs of the open level in the background, a little at every
 * frame, so drawing stays smooth. It only reads. A result holds for as long
 * as the arc, the ground round it and the character stay as they were.
 */

/** How long it may work at each frame, in ms. */
const SLICE = 4;
/** How much of the level round an arc counts, in tiles to the sides and below. How high up depends on the character. */
const MARGIN = 10;

/** Everything a result depends on, except the ground. */
interface Rules {
  room: Room;
  contents: readonly LevelElement[];
  parts: Room['parts'];
  origin: Vec;
  tile: number;
  player: number;
  body: Body;
  moves: Moves;
  key: string;
}

interface Known {
  arc: ArcElement;
  near: readonly LevelElement[];
  key: string;
  parts: Room['parts'];
  verdict: Verdict | null;
}

interface Job {
  known: Known;
  work: Generator<undefined, Verdict>;
}

interface Reaching {
  from: Vec;
  near: readonly LevelElement[];
  key: string;
  reach: Reach;
  work: Generator<undefined, void> | null;
}

export class JumpChecks {
  private known = new Map<Id, Known>();
  /** Arcs to look at again. */
  private queue: Id[] = [];
  private job: Job | null = null;
  private rules: Rules | null = null;
  private reaching: Reaching | null = null;
  private frame = 0;

  /** `changed` is called when there is something new to show. */
  constructor(
    private editor: Editor,
    private changed: () => void,
  ) {}

  /** Where the character could land from the arc that is being drawn, as far as it is known. */
  get reach(): Reach | null {
    return this.reaching?.reach ?? null;
  }

  get busy(): boolean {
    return this.queue.length > 0 || this.job !== null || !!this.reaching?.work;
  }

  /** Something may have changed. `drawn` is the arc being drawn now. Without a level open, or when nothing is to be shown, `on` is false. */
  look(on: boolean, drawn: ArcElement | null): void {
    const rules = on ? this.rulesNow() : null;
    if (!rules) {
      if (!this.rules) return;
      this.stop();
      return;
    }
    const was = this.rules;
    this.rules = rules;
    if (!drawn) this.reaching = null;
    else this.lookFrom(rules, drawn.from);
    if (!was || was.contents !== rules.contents || was.parts !== rules.parts || was.key !== rules.key) {
      const arcs = rules.contents.filter(isArc);
      const ids = new Set(arcs.map((a) => a.id));
      for (const id of this.known.keys()) if (!ids.has(id)) this.known.delete(id);
      // What is being worked on comes first.
      const first = (a: ArcElement) => (a.id === drawn?.id ? 0 : this.editor.elementSelection.has(a.id) ? 1 : 2);
      this.queue = arcs.sort((a, b) => first(a) - first(b)).map((a) => a.id);
    }
    if (this.busy && this.frame === 0) this.frame = requestAnimationFrame(this.work);
  }

  /** Waits while a level is played, which needs the time. The next look goes on. */
  pause(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  /** Forgets everything. */
  stop(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.known.clear();
    this.queue = [];
    this.job = this.rules = this.reaching = null;
  }

  private rulesNow(): Rules | null {
    const { editor } = this;
    const room = editor.levelRoomId === null ? undefined : editor.index.room(editor.levelRoomId);
    if (!room) return null;
    const doc = editor.displayDoc;
    const tile = tileSize(doc.settings);
    const player = playerHeight(doc.settings);
    const origin = levelOrigin(room);
    const moves = movesOf(doc);
    const { rules: was } = this;
    const parts = was && sameList(was.parts, room.parts) ? was.parts : room.parts;
    return { room, contents: editor.levelContents, parts, origin, tile, player, body: bodyOf(player / tile), moves, key: `${room.id} ${origin.x} ${origin.y} ${tile} ${player} ${JSON.stringify(moves)}` };
  }

  private work = (): void => {
    this.frame = 0;
    const until = performance.now() + SLICE;
    let news = false;
    let turn = 0;
    while (performance.now() < until && this.busy) {
      // By turns, so that neither waits for the other.
      if (this.reaching?.work && (turn++ % 2 === 0 || (this.queue.length === 0 && !this.job))) {
        if (this.reaching.work.next().done) this.reaching.work = null;
        news = true;
      } else news = this.workOnArcs() || news;
    }
    if (news) this.changed();
    if (this.busy) this.frame = requestAnimationFrame(this.work);
  };

  /** One try, or a look at whether an arc needs any. Returns whether there is something new to show. */
  private workOnArcs(): boolean {
    const { job, rules } = this;
    if (!rules) return false;
    // One at a time, unless what is being checked has to be looked at again itself.
    if (job && !this.queue.includes(job.known.arc.id)) return this.goOn(job);
    if (this.queue.length > 0) {
      const id = this.queue.shift()!;
      const arc = this.editor.levelIndex.element(id);
      if (!arc || !isArc(arc)) return false;
      const near = this.near(rules, this.areaOf(rules, arc));
      const was = this.known.get(id);
      const same = was && was.arc === arc && was.key === rules.key && was.parts === rules.parts && sameList(was.near, near);
      if (same && (was.verdict || job?.known === was)) return false;
      // Another one was being checked, and is in the queue as well: it starts again when its turn comes.
      if (job && job.known !== was) this.job = null;
      const known: Known = { arc, near, key: rules.key, parts: rules.parts, verdict: null };
      // What was found stays until there is something new, unless the arc itself is another now.
      if (was?.arc === arc) this.stale.set(known, was.verdict ?? this.stale.get(was) ?? null);
      this.known.set(id, known);
      this.job = { known, work: checkJump(this.worldOf(rules, near, this.areaOf(rules, arc)), rules.body, rules.moves, this.inTiles(rules, arc.from), this.inTiles(rules, arc.to)) };
      return was !== undefined;
    }
    return job ? this.goOn(job) : false;
  }

  private stale = new WeakMap<Known, Verdict | null>();

  /** What to show of an arc: its result, or the last one while it is looked at again. */
  shown(arc: ArcElement): Verdict | null {
    const k = this.known.get(arc.id);
    return k && k.arc === arc ? (k.verdict ?? this.stale.get(k) ?? null) : null;
  }

  private goOn(job: Job): boolean {
    const step = job.work.next();
    if (!step.done) return false;
    job.known.verdict = step.value;
    this.job = null;
    return true;
  }

  private lookFrom(rules: Rules, at: Vec): void {
    const from = this.inTiles(rules, at);
    const { across, up } = furthest(rules.moves);
    const area = { x0: from.x - across, x1: from.x + across, y0: from.y - up, y1: from.y + across };
    const near = this.near(rules, area);
    const { reaching: was } = this;
    const key = `${rules.key} ${from.x} ${from.y}`;
    if (was && was.key === key && sameList(was.near, near)) return;
    const reach = newReach();
    this.reaching = { from, near, key, reach, work: findReach(this.worldOf(rules, near, area), rules.body, rules.moves, from, reach) };
  }

  private inTiles = (rules: Rules, p: Vec): Vec => ({ x: p.x / rules.tile, y: p.y / rules.tile });

  private areaOf(rules: Rules, arc: ArcElement): PlayWorld['bounds'] {
    const [a, b] = [this.inTiles(rules, arc.from), this.inTiles(rules, arc.to)];
    const up = furthest({ ...rules.moves, canDoubleJump: true }).up;
    return { x0: Math.min(a.x, b.x) - MARGIN, x1: Math.max(a.x, b.x) + MARGIN, y0: Math.min(a.y, b.y) - up, y1: Math.max(a.y, b.y) + MARGIN };
  }

  private worldOf(rules: Rules, near: readonly LevelElement[], area: PlayWorld['bounds']): PlayWorld {
    return stillWorld(rules.room, near, rules.tile, rules.origin, area);
  }

  /** The pieces in a part of the level that matter to jumps, with the wires they wait for. As in play, what is left outside the room does not count. */
  private near(rules: Rules, area: PlayWorld['bounds']): readonly LevelElement[] {
    const { tile, room, contents, player } = rules;
    const index = this.editor.levelIndex;
    // A tile more, so nothing just past the edge is missed.
    const box: Rect = { x: (area.x0 - 1) * tile, y: (area.y0 - 1) * tile, width: (area.x1 - area.x0 + 2) * tile, height: (area.y1 - area.y0 + 2) * tile };
    const outside = outsideOf(outsideElements(room, contents, player));
    const near = index.elementsIn(box).filter((e) => mattersToJumps(e) && (isTerrain(e) || !outside.has(e)));
    const wires = index.allWires;
    if (wires.length === 0) return near;
    const ids = new Set(near.map((e) => e.id));
    const own = wires.filter((w) => ids.has(w.to));
    return [...near, ...own, ...new Set(own.flatMap((w) => index.element(w.from) ?? []))];
  }
}

/** The same list is asked about once for every arc. */
const sets = new WeakMap<readonly LevelElement[], ReadonlySet<LevelElement>>();
function outsideOf(list: readonly LevelElement[]): ReadonlySet<LevelElement> {
  let set = sets.get(list);
  if (!set) sets.set(list, (set = new Set(list)));
  return set;
}

const sameList = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((v, i) => v === b[i]);
