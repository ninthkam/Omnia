import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { copyCharacter, deleteCharacter, pickCharacter, renameCharacter, resetCharacter, setAbility, setCharacterNumber, setFallDamage, setPlayerHas } from '../../src/commands/characters';
import { compound, type Command } from '../../src/commands/command';
import { addRequirement, createRequirement, deleteRequirement } from '../../src/commands/doors';
import { addRooms } from '../../src/commands/rooms';
import { Editor } from '../../src/editor/editor';
import { CHARACTER_NUMBERS, currentCharacter, listedForPlayer, NUMBER_KEYS } from '../../src/model/characters';
import { createProject } from '../../src/model/project';
import { createRoom } from '../../src/model/rooms';
import type { Project } from '../../src/model/types';
import { bodyOf } from '../../src/play/body';
import { characterAt } from '../../src/play/character';
import { harmOf, movesOf, type Moves } from '../../src/play/profile';
import { PlaySession } from '../../src/play/session';
import { parseProject, serializeProject } from '../../src/storage/serialize';
import { rng } from './helpers/rng';
import { upgraded } from './upgraded';
import { BODY, box, MOVES, platform, Run, shape, world, kitWith } from './helpers/play';

const run = (editor: Editor, make: (doc: Project, id: string) => Command | null) => editor.dispatch(make(editor.doc, currentCharacter(editor.doc).id));
const now = (editor: Editor) => currentCharacter(editor.doc);

describe('profiles', () => {
  it('every change is one step that undoes exactly, and none of them touches rooms, levels or settings', () => {
    const editor = new Editor(createProject());
    const ability = createRequirement('Jump Boots', '#fff', 'ability');
    editor.dispatch(addRequirement(editor.doc, ability));
    const edits: ((doc: Project, id: string) => Command | null)[] = [
      (d, id) => setCharacterNumber(d, id, 'jumpHeight', 6),
      (d, id) => setFallDamage(d, id, true),
      (d, id) => setAbility(d, id, 'run', { on: false }),
      (d, id) => setAbility(d, id, 'jump', { requirementId: ability.id }),
      (d) => setPlayerHas(d, ability.id, false),
      copyCharacter,
      (d, id) => renameCharacter(d, id, 'Heavy'),
      resetCharacter,
      (d) => pickCharacter(d, d.characters[0]!.id),
      deleteCharacter,
      (d) => deleteRequirement(d, ability.id),
    ];
    const { sheets, settings } = editor.doc;
    for (const edit of edits) {
      const before = editor.doc;
      const depth = editor.undoDepth;
      expect(run(editor, edit)).toBe(true);
      const after = editor.doc;
      expect(editor.undoDepth).toBe(depth + 1);
      expect(after.settings).toBe(settings);
      editor.undo();
      expect(editor.doc).toEqual(before);
      editor.redo();
      expect(editor.doc).toEqual(after);
    }
    expect(editor.doc.sheets).toEqual(sheets);
    // The ability is gone from everywhere.
    expect(JSON.stringify(editor.doc)).not.toContain(ability.id);
  });

  it('undoing one inside a level stays in the level', () => {
    const editor = new Editor(createProject());
    editor.dispatch(addRooms(editor.activeSheetId, [createRoom({ x: 0, y: 0, width: 320, height: 192 }, editor.activeLayerId, 'Hall')]));
    const { id } = editor.activeSheet.rooms[0]!;
    editor.openLevel(id);
    const link = createRequirement('Jump Boots', '#fff', 'ability');
    run(editor, (d, c) => compound('New ability', [addRequirement(d, link)!, setAbility(d, c, 'run', { requirementId: link.id })!]));
    run(editor, (d, c) => setCharacterNumber(d, c, 'walkSpeed', 3));
    for (const go of [() => editor.undo(), () => editor.undo(), () => editor.redo()]) {
      go();
      expect(editor.levelRoomId).toBe(id);
    }
  });

  it('a copy is its own; names do not repeat; the last profile stays', () => {
    const editor = new Editor(createProject());
    expect(run(editor, deleteCharacter)).toBe(false);
    run(editor, copyCharacter);
    run(editor, copyCharacter);
    expect(editor.doc.characters.map((c) => c.name)).toEqual(['Default', 'Default 2', 'Default 3']);
    run(editor, (d, id) => setCharacterNumber(d, id, 'walkSpeed', 3));
    expect(editor.doc.characters.map((c) => c.walkSpeed)).toEqual([6, 6, 3]);
    run(editor, deleteCharacter);
    expect(now(editor).name).toBe('Default 2');
  });

  it('numbers stay in range, and the safe fall stays below the deadly one', () => {
    const editor = new Editor(createProject());
    run(editor, (d, id) => setCharacterNumber(d, id, 'walkSpeed', 1e9));
    expect(now(editor).walkSpeed).toBe(CHARACTER_NUMBERS.walkSpeed.max);
    run(editor, (d, id) => setCharacterNumber(d, id, 'safeFall', 30));
    expect(now(editor)).toMatchObject({ safeFall: 30, deadlyFall: 31 });
    run(editor, (d, id) => setCharacterNumber(d, id, 'deadlyFall', 5));
    expect(now(editor)).toMatchObject({ safeFall: 4, deadlyFall: 5 });
  });

  it('a linked move needs what it is linked to; keys are listed for the player after abilities', () => {
    const editor = new Editor(createProject());
    const boots = createRequirement('Jump Boots', '#fff', 'ability');
    const key = createRequirement('Key', '#fff', 'key');
    editor.dispatch(addRequirement(editor.doc, key));
    editor.dispatch(addRequirement(editor.doc, boots));
    run(editor, (d, id) => setAbility(d, id, 'run', { requirementId: boots.id }));
    run(editor, (d, id) => setAbility(d, id, 'jump', { requirementId: key.id }));
    expect(listedForPlayer(editor.doc).map((r) => r.name)).toEqual(['Jump Boots', 'Key']);
    expect(movesOf(editor.doc)).toMatchObject({ canRun: true, canJump: true });
    editor.dispatch(setPlayerHas(editor.doc, boots.id, false));
    expect(movesOf(editor.doc)).toMatchObject({ canRun: false, canJump: true });
    run(editor, (d, id) => setAbility(d, id, 'jump', { on: false }));
    expect(movesOf(editor.doc)).toMatchObject({ canRun: false, canJump: false, canWallJump: false });
  });
});

describe('the file', () => {
  const fixture = readFileSync(new URL('../fixtures/v16-characters.omnia.json', import.meta.url), 'utf8');

  it('keeps profiles, unknown fields and all', () => {
    const doc = parseProject(fixture);
    expect(JSON.parse(serializeProject(doc))).toEqual(upgraded(fixture));
    // The newest kind of file changes nothing at all.
    const heavy = readFileSync(new URL('../fixtures/v21-weight.omnia.json', import.meta.url), 'utf8');
    expect(JSON.parse(serializeProject(parseProject(heavy)))).toEqual(upgraded(heavy));
    const fast = readFileSync(new URL('../fixtures/v22-speeds.omnia.json', import.meta.url), 'utf8');
    expect(JSON.parse(serializeProject(parseProject(fast)))).toEqual(upgraded(fast));
    const windy = readFileSync(new URL('../fixtures/v23-obstacles.omnia.json', import.meta.url), 'utf8');
    expect(JSON.parse(serializeProject(parseProject(windy)))).toEqual(upgraded(windy));
    const newest = readFileSync(new URL('../fixtures/v24-hunters.omnia.json', import.meta.url), 'utf8');
    expect(JSON.parse(serializeProject(parseProject(newest)))).toEqual(JSON.parse(newest));
    expect(movesOf(parseProject(newest))).toMatchObject({ canDash: false, canGlide: true, canWallSlide: false, canWallJump: true, canClimb: false, dashLength: 7.5, stamina: { climb: 14, refill: 33 } });
    expect(movesOf(parseProject(newest))).toMatchObject({ canSwim: false, swimSpeed: 9, buoyancy: -5, weight: 2.5, breakHeight: 3, stamina: { air: 20 } });
    // The swim dash needs Swim, which this player lacks.
    expect(movesOf(parseProject(newest))).toMatchObject({ canSwimDash: false, canBreathe: true, swimDashLength: 8, leapHeight: 3.5 });
    const light = readFileSync(new URL('../fixtures/v20-currents.omnia.json', import.meta.url), 'utf8');
    expect(JSON.parse(serializeProject(parseProject(light)))).toEqual(upgraded(light));
    expect(movesOf(parseProject(light))).toMatchObject({ buoyancy: -2, weight: 1, breakHeight: 6 });
    const still = readFileSync(new URL('../fixtures/v19-swimming.omnia.json', import.meta.url), 'utf8');
    expect(JSON.parse(serializeProject(parseProject(still)))).toEqual(upgraded(still));
    expect(movesOf(parseProject(still))).toMatchObject({ canSwimDash: false, canBreathe: false, swimDashLength: 5, leapHeight: 6 });
    const dry = readFileSync(new URL('../fixtures/v18-climbing.omnia.json', import.meta.url), 'utf8');
    expect(JSON.parse(serializeProject(parseProject(dry)))).toEqual(upgraded(dry));
    expect(movesOf(parseProject(dry))).toMatchObject({ canSwim: true, swimSpeed: 7, buoyancy: 1.5, stamina: { air: 10 } });
    const before = readFileSync(new URL('../fixtures/v17-moves.omnia.json', import.meta.url), 'utf8');
    expect(JSON.parse(serializeProject(parseProject(before)))).toEqual(upgraded(before));
    expect(movesOf(parseProject(before))).toMatchObject({ canClimb: true, stamina: { size: 100 } });
    expect(currentCharacter(doc).name).toBe('Heavy');
    expect(movesOf(doc)).toMatchObject({ canRun: false, canJump: true, canWallSlide: true, canWallJump: true, canDoubleJump: false, canDash: false, canGlide: false, fall: { safe: 6, deadly: 14 } });
    const editor = new Editor(doc);
    run(editor, (d, id) => setAbility(d, id, 'jump', { on: false }));
    expect(now(editor)).toMatchObject({ futureNumber: 3, abilities: { futureMove: { futureField: 'kept' } } });
  });

  it('mends profiles that are missing, incomplete or out of range', () => {
    const read = (patch: object) => parseProject(JSON.stringify({ ...JSON.parse(fixture), ...patch }));
    expect(read({ characters: undefined, play: undefined }).characters).toHaveLength(1);
    expect(read({ characters: [] }).play.characterId).toBe('character-1');
    const odd = read({ characters: [null, { id: 'x', name: 'Odd', jumpHeight: 'high', walkSpeed: -4 }], play: { characterId: 'gone', lacks: 'no' } });
    expect(odd.characters).toHaveLength(1);
    expect(odd.characters[0]).toMatchObject({ id: 'x', name: 'Odd', jumpHeight: 4, walkSpeed: 1, abilities: { run: { on: true } } });
    expect(odd.play).toMatchObject({ characterId: 'x', lacks: [] });
  });
});

const FLOOR = 90;
const deep = (elements: Parameters<typeof world>[2] = []) => world(120, 100, [box(0, FLOOR, 120, 10), ...elements]);

describe('jumping with other numbers', () => {
  it('is as high and as far as the profile says, over the whole range', () => {
    const w = deep();
    const r = rng(12);
    const pick = (key: keyof typeof CHARACTER_NUMBERS) => { const { min, max } = CHARACTER_NUMBERS[key]; return min + r.next() * (max - min); };
    for (let i = 0; i < 150; i++) {
      const moves: Moves = { ...MOVES, runSpeed: pick('runSpeed'), jumpHeight: pick('jumpHeight'), jumpDistance: pick('jumpDistance') };
      const up = new Run(w, 60, FLOOR, BODY, moves).settle();
      let top = up.c.y;
      up.hold({ jump: true }, 60, (c) => ((top = Math.min(top, c.y)), c.grounded && up.ticks > 125));
      expect(FLOOR - top, JSON.stringify(moves)).toBeCloseTo(moves.jumpHeight, 0);
      expect(Math.abs(FLOOR - top - moves.jumpHeight)).toBeLessThan(moves.jumpHeight * 0.03 + 0.05);
      // Already at full speed, as after a run-up.
      const far = new Run(w, 10, FLOOR, BODY, moves).settle();
      [far.c.vx, far.c.vy] = [moves.runSpeed, 0];
      const from = far.c.x;
      far.hold({ move: 1, run: true, jump: true }, 1 / 120);
      far.hold({ move: 1, run: true, jump: true }, 60, (c) => c.grounded);
      // A landing is noticed at the end of a tick.
      expect(Math.abs(far.c.x - from - moves.jumpDistance), JSON.stringify(moves)).toBeLessThan(moves.runSpeed / 60 + 0.1);
    }
  });

  it('switching Run or Jump off stops just that', () => {
    const walker = new Run(deep(), 10, FLOOR, BODY, { ...MOVES, canRun: false }).settle();
    walker.hold({ move: 1, run: true }, 1);
    expect(walker.c.vx).toBeCloseTo(MOVES.walkSpeed, 3);
    const grounded = new Run(deep(), 10, FLOOR, BODY, { ...MOVES, canJump: false }).settle();
    grounded.hold({ jump: true }, 0.5);
    expect(grounded.c.y).toBeCloseTo(FLOOR, 2);
  });

  it('at the ends of every slider it never enters the ground, leaves the room or gets stuck', { timeout: 60_000 }, () => {
    const r = rng(31);
    for (let level = 0; level < 60; level++) {
      const pieces = Array.from({ length: 12 }, () => {
        const [x, y, w, h] = [r.next() * 50, 4 + r.next() * 24, 2 + r.next() * 10, 1 + r.next() * 5];
        return r.bool() ? box(x, y, w, h) : shape([[x, y + h], [x + w / 2, y, 1], [x + w, y + h, 1]]);
      });
      const w = world(60, 32, [box(0, 30, 60, 2), ...pieces, platform(5, 12, 20)]);
      const ends = Object.fromEntries(NUMBER_KEYS.map((k) => [k, r.bool() ? CHARACTER_NUMBERS[k].min : CHARACTER_NUMBERS[k].max])) as unknown as Moves;
      const body = bodyOf(r.pick([1, 2, 3]));
      const at = { x: 1 + body.radius, y: 3 };
      if (!w.isOpen({ x: at.x, y: at.y - 0.5 })) continue;
      const go = new Run(w, at.x, at.y, body, { ...MOVES, ...ends });
      if (go.inGround > 0.01) continue;
      for (let i = 0; i < 60; i++) {
        go.hold({ move: r.pick([-1, 0, 1]), run: r.bool(), jump: r.bool(), down: r.next() < 0.1 }, 0.1);
        expect(go.inGround).toBeLessThan(0.01);
        expect(go.c.x).toBeGreaterThan(0);
        expect(go.c.x).toBeLessThan(60);
        expect(go.c.y).toBeLessThan(32.01);
        expect(Number.isFinite(go.c.x + go.c.y + go.c.vx + go.c.vy)).toBe(true);
      }
    }
  });
});

describe('fall damage', () => {
  const hurt: Moves = { ...MOVES, fall: { safe: 8, deadly: 20 } };
  /** The health left after falling from a height. */
  const fallFrom = (height: number, moves = hurt, w = deep(), x = 60) => {
    const r = new Run(w, x, FLOOR - height, BODY, moves);
    r.hold({}, 10, (c) => c.grounded);
    return r.dead ? 0 : r.c.health;
  };

  it('grows evenly from the safe height to the deadly one', () => {
    expect(harmOf(14, hurt.fall)).toBeCloseTo(0.5);
    expect(fallFrom(7.9)).toBe(1);
    expect(fallFrom(8)).toBeCloseTo(1, 2);
    expect(fallFrom(14)).toBeCloseTo(0.5, 2);
    expect(fallFrom(19)).toBeCloseTo(1 / 12, 2);
    expect(fallFrom(20.1)).toBe(0);
    expect(fallFrom(60)).toBe(0);
    expect(fallFrom(60, MOVES)).toBe(1);
  });

  it('counts from the highest point, on thin platforms too, and starts again at each landing', () => {
    const jump = new Run(deep(), 60, FLOOR, BODY, { ...hurt, jumpHeight: 14 }).settle();
    jump.hold({ jump: true }, 0.2);
    jump.hold({ jump: true }, 10, (c) => c.grounded);
    expect(jump.c.health).toBeCloseTo(0.5, 1);
    expect(fallFrom(24, hurt, deep([platform(50, FLOOR - 10, 20)]))).toBeCloseTo(0.5, 2);
    // Two short falls are not one long one.
    const steps = new Run(deep([platform(50, FLOOR - 7, 20)]), 60, FLOOR - 14, BODY, hurt);
    steps.hold({}, 10, (c) => c.grounded);
    steps.hold({ down: true }, 0.2);
    steps.hold({}, 10, (c) => c.grounded);
    expect(steps.c.y).toBeCloseTo(FLOOR, 1);
    expect(steps.c.health).toBe(1);
  });

  it('is softer on a slope, and softest on one that runs along with the fall', () => {
    const slope = () => deep([shape([[30, 50], [70, FLOOR], [30, FLOOR]])]);
    const straight = new Run(slope(), 50, 52, BODY, hurt);
    straight.hold({}, 10, (c) => c.grounded);
    const along = new Run(slope(), 40, 42, BODY, hurt);
    [along.c.vx, along.c.vy] = [12, 0];
    along.hold({ move: 1, run: true }, 10, (c) => c.grounded);
    expect(straight.c.health).toBeGreaterThan(fallFrom(18));
    expect(along.c.health).toBeGreaterThan(straight.c.health);
  });

  it('a session respawns at no health, shows what a hit took, and forgets it when switched off', () => {
    const at = (height: number) => new PlaySession({ world: deep(), kit: kitWith(hurt), exits: [], height: 2, screen: { width: 32, height: 18 }, zones: [], start: { x: 60, y: FLOOR - height } });
    const play = (s: PlaySession, ms: number, from = 0) => { for (let t = 0; t <= ms; t += 16) s.advance(from + t); };
    const fatal = at(30);
    play(fatal, 3000);
    expect(fatal.deaths).toBeGreaterThan(0);
    const s = at(14);
    for (let t = 0; t < 5000 && !s.character.grounded; t += 16) s.advance(t);
    expect(s.frame().health).toMatchObject({ before: 1 });
    expect(s.frame().health!.now).toBeCloseTo(0.5, 2);
    s.setKit(kitWith(MOVES));
    expect(s.frame().health).toBeNull();
    s.setKit(kitWith(hurt));
    expect(s.frame().health!.now).toBe(1);
    expect(characterAt(0, 0).health).toBe(1);
  });
});
