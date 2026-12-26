import { setGrid } from '../commands/settings';
import { outsideIds } from '../commands/levels';
import type { Editor } from '../editor/editor';
import type { PrefsStore } from '../editor/prefs';
import type { CanvasView } from '../view/canvasView';
import { isTrace } from '../model/photos';
import { PhotoSection } from './PhotoSection';
import { IS_MAC } from '../input/platform';
import { blockAsShape, canFlip, deletePoints, deleteTerrain, editBlockPoints, flipSelected, placeTerrain, selectedTerrain, selectedToCopy, setRounded } from '../editor/levelActions';
import { playerHeight } from '../model/levels';
import { allPoints, isBlock, isFigure, isItem, isPlatform, isShape, isSlope, removePoints } from '../model/terrain';
import { isArc, isCallout, isRoute } from '../model/markup';
import { isTrigger, isWire, triggerKind, TRIGGER_KINDS } from '../model/logic';
import { isZone } from '../model/zones';
import { isMoving, MOVING_KINDS, MOVING_LABELS } from '../model/moving';
import { isMine, isSeer, isWind, OBSTACLE_LABELS } from '../model/obstacles';
import type { LevelElement } from '../model/types';
import { openingsOf } from '../geometry/openings';
import { openingText } from '../render/openings';
import { Row, Section, Toggle } from './fields';
import { LogicSection } from './LogicSection';
import { CameraSizeField, ZoneSection } from './ZoneSection';
import { MarkupSection } from './MarkupSection';
import { MovingSection } from './MovingSection';
import { ObstacleSection } from './ObstacleSection';
import { DrawModeToggle, levelSizeText } from './LevelBar';
import { GroundSection, ItemSection } from './LevelSelection';
import { PlayerHeightField, TilesPerCellField } from './TilesPerCellField';

const mod = IS_MAC ? '⌘' : 'Ctrl';

/** Inspector while a level is open: its size, its grid and its openings. */
export function LevelInspector(props: { editor: Editor; roomId: string; prefs: PrefsStore; view: CanvasView | null }) {
  const { editor, roomId, prefs, view } = props;
  const room = editor.index.room(roomId);
  if (!room) return null;
  const { grid } = editor.displayDoc.settings;
  const openings = openingsOf(roomId, editor.index.doorsOfRoom(roomId));
  // Photos have a section of their own.
  const selected = selectedTerrain(editor).filter((e) => !isTrace(e));
  const outside = outsideIds(room, editor.levelContents, playerHeight(editor.displayDoc.settings));
  const wires = editor.levelIndex.allWires;
  const loose = wires.filter((w) => editor.levelIndex.wirePath(w.id)?.loose);
  const shape = editor.selectedShape;
  const points = editor.pointSelection.size;
  const all = shape ? allPoints(shape) : [];
  const picked = points > 0 ? all.filter((_, i) => editor.pointSelection.has(i)) : all;
  const block = selected.length === 1 && isBlock(selected[0]!);
  const canEditPoints = blockAsShape(editor) !== null;
  const reqs = new Map(editor.displayDoc.requirements.map((r) => [r.id, r]));
  return (
    <>
      <header class="inspector-head">
        <h2>Level</h2>
        <span class="muted">{levelSizeText(editor, roomId)}</span>
      </header>

      {outside.length > 0 && (
        <Section title="Outside the room">
          <p class="hint warn" data-testid="level-outside">
            {outside.length === 1 ? '1 piece is' : `${outside.length} pieces are`} partly or wholly outside the room. Nothing is lost: move or erase what you don’t need, or make the room bigger on the map.
          </p>
          <button type="button" class="btn" data-testid="level-outside-select" onClick={() => editor.setElementSelection(outside)}>
            Select {outside.length === 1 ? 'it' : 'them'}
          </button>
        </Section>
      )}

      {loose.length > 0 && (
        <Section title="Loose wires">
          <p class="hint warn" data-testid="level-loose">
            {loose.length === 1 ? '1 wire leads' : `${loose.length} wires lead`} to something that is in another room now. Merging the rooms joins {loose.length === 1 ? 'it' : 'them'} up again.
          </p>
          <button type="button" class="btn" data-testid="level-loose-select" onClick={() => editor.setElementSelection(loose.map((w) => w.id))}>
            Select {loose.length === 1 ? 'it' : 'them'}
          </button>
        </Section>
      )}

      {view?.play.trails && (
        <Section title="Run trails">
          <p class="hint" data-testid="level-trails">
            The lines show where you went when you last played, the newest the clearest. A cross is where you died. They are not saved.
          </p>
          <div class="button-row">
            <button type="button" class="btn" data-testid="level-trails-clear" onClick={() => view.play.clearTrails()}>
              Clear (X)
            </button>
          </div>
        </Section>
      )}

      {selected.length > 0 && (
        <Section title="Selected">
          <p data-testid="terrain-selected">{terrainText(selected)}</p>
          <div class="button-row">
            {selected.some(canFlip) && (
              <button type="button" class="btn" data-testid="terrain-flip" title={selected.some(isShape) ? 'Floor or ceiling (F)' : 'The other way round (F)'} onClick={() => flipSelected(editor)}>
                Flip
              </button>
            )}
            {block && (
              <button type="button" class="btn" data-testid="block-points" disabled={!canEditPoints} onClick={() => editBlockPoints(editor)}>
                Edit points
              </button>
            )}
            <button type="button" class="btn" data-testid="terrain-duplicate" onClick={() => placeTerrain(editor, selectedToCopy(editor), 1, 'Duplicate')}>
              Duplicate
            </button>
            <button type="button" class="btn danger" data-testid="terrain-delete" onClick={() => deleteTerrain(editor)}>
              Delete
            </button>
          </div>
          {block && (
            <p class="hint">
              {canEditPoints ? 'Edit points turns this block into a shape with points you can move.' : 'This block has a hole, or parts that only meet at a corner, so its points can’t be edited.'}
            </p>
          )}
        </Section>
      )}

      <GroundSection editor={editor} roomId={roomId} selected={selected} />
      <ItemSection editor={editor} roomId={roomId} selected={selected} />
      <MovingSection editor={editor} roomId={roomId} selected={selected} />
      <ObstacleSection editor={editor} roomId={roomId} selected={selected} />
      <LogicSection editor={editor} roomId={roomId} selected={selected} />
      <ZoneSection editor={editor} roomId={roomId} selected={selected} />
      <MarkupSection editor={editor} view={view} roomId={roomId} selected={selected} />

      {shape && (
        <Section title={`Points (${all.length})`}>
          <div class="button-row">
            <button type="button" class="btn" data-testid="points-round" disabled={picked.every((p) => p.smooth)} onClick={() => setRounded(editor, true)}>
              {points > 0 ? 'Round' : 'Round all'}
            </button>
            <button type="button" class="btn" data-testid="points-sharpen" disabled={!picked.some((p) => p.smooth)} onClick={() => setRounded(editor, false)}>
              {points > 0 ? 'Sharpen' : 'Sharpen all'}
            </button>
            {points > 0 && (
              <button type="button" class="btn danger" data-testid="points-delete" disabled={removePoints(shape, editor.pointSelection) === null} onClick={() => deletePoints(editor)}>
                Delete {points === 1 ? 'point' : `${points} points`}
              </button>
            )}
          </div>
          <p class="hint" data-testid="points-hint">
            Drag a point to reshape, or a small dot to add one. Double-click a point to make it rounded or sharp. Click one (Shift+click for more), then press Delete to remove it.
          </p>
        </Section>
      )}

      <PhotoSection editor={editor} roomId={roomId} prefs={prefs} view={view} />

      <Section title="Tiles">
        <TilesPerCellField editor={editor} testId="level-tiles" />
        <PlayerHeightField editor={editor} testId="level-player" />
        <CameraSizeField editor={editor} testId="level-camera" />
        <p class="hint">These are for every level in this world. Changing the tiles redraws the grid; nothing you have drawn moves.</p>
      </Section>

      <Section title="Grid">
        <Row label="Show grid" hint="G">
          <Toggle testId="level-grid" checked={grid.visible} onChange={(v) => editor.dispatch(setGrid(editor.doc, { visible: v }))} />
        </Row>
        <Row label="Draw with" hint="Shift+G toggles">
          <DrawModeToggle editor={editor} testId="level-draw-mode" />
        </Row>
        <p class="hint">This only changes how you draw, never what is already there. Hold {mod} to swap for one drag.</p>
      </Section>

      <Section title={`Openings (${openings.length})`}>
        {openings.length === 0 && <p class="hint">No doors on this room yet. Add them on the map with the Door tool (D).</p>}
        <ul class="conn-list" data-testid="level-openings">
          {openings.map((o) => {
            const req = o.door.requirementId ? reqs.get(o.door.requirementId) : undefined;
            const [to, how] = openingText(o, o.toRoomId ? (editor.index.room(o.toRoomId)?.name ?? null) : null, req?.name ?? null);
            return (
              <li class="opening-row">
                <span>{to}</span>
                <span class={o.onWall ? 'muted' : 'warn'}>
                  {how || 'Open'}
                  {wires.some((w) => w.to === o.door.id) && <span data-testid="opening-wired"> · wired</span>}
                </span>
                {req && <span class="swatch-sm" style={{ background: req.color }} />}
              </li>
            );
          })}
        </ul>
        <p class="hint">The walls and openings come from the map. Go back to change them.</p>
      </Section>
    </>
  );
}

/** What an element is called. A shape with three sharp points is a slope. */
function nameOf(e: LevelElement): string | null {
  if (isBlock(e)) return 'block';
  if (isShape(e)) return isSlope(e) ? 'slope' : 'shape';
  if (isPlatform(e)) return 'platform';
  if (isItem(e)) return 'item';
  if (isFigure(e)) return 'player figure';
  if (isMoving(e)) return MOVING_LABELS[e.type].toLowerCase();
  if (isMine(e)) return 'mine';
  if (isWind(e)) return 'box of wind';
  if (isSeer(e)) return OBSTACLE_LABELS[e.type].toLowerCase();
  if (isTrigger(e)) return TRIGGER_NAMES[triggerKind(e)];
  if (isWire(e)) return 'wire';
  if (isZone(e)) return 'camera zone';
  return isArc(e) ? 'jump arc' : isRoute(e) ? 'route' : isCallout(e) ? 'callout' : null;
}

const TRIGGER_NAMES = { lever: 'lever', plate: 'pressure plate', area: 'trigger area' };

const NAMES = ['block', 'slope', 'shape', 'platform', 'item', 'player figure', ...MOVING_KINDS.map((k) => MOVING_LABELS[k].toLowerCase()), 'mine', 'patrol drone', 'box of wind', 'crusher', 'chase drone', 'rocket turret', ...TRIGGER_KINDS.map((k) => TRIGGER_NAMES[k]), 'wire', 'camera zone', 'jump arc', 'route', 'callout'];

/** "2 blocks, 1 slope". */
function terrainText(elements: readonly LevelElement[]): string {
  const counts = new Map<string | null, number>();
  for (const e of elements) {
    const name = nameOf(e);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return NAMES.flatMap((name) => {
    const n = counts.get(name);
    return n ? [`${n} ${n === 1 ? name : name === 'box of wind' ? 'boxes of wind' : `${name}s`}`] : [];
  }).join(', ');
}
