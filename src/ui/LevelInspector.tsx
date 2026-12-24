import { setGrid } from '../commands/settings';
import { outsideIds } from '../commands/levels';
import type { Editor } from '../editor/editor';
import { IS_MAC } from '../input/platform';
import { blockAsShape, deletePoints, deleteTerrain, editBlockPoints, flipSelected, placeTerrain, selectedTerrain, setRounded } from '../editor/levelActions';
import { playerHeight } from '../model/levels';
import { allPoints, isBlock, isFigure, isItem, isPlatform, isShape, isSlope, removePoints } from '../model/terrain';
import { isMoving, MOVING_KINDS, MOVING_LABELS } from '../model/moving';
import { openingsOf } from '../geometry/openings';
import { openingText } from '../render/level';
import { Row, Section, Toggle } from './fields';
import { MovingSection } from './MovingSection';
import { DrawModeToggle, levelSizeText } from './LevelBar';
import { GroundSection, ItemSection } from './LevelSelection';
import { PlayerHeightField, TilesPerCellField } from './TilesPerCellField';

const mod = IS_MAC ? '⌘' : 'Ctrl';

/** Inspector while a level is open: its size, its grid and its openings. */
export function LevelInspector(props: { editor: Editor; roomId: string }) {
  const { editor, roomId } = props;
  const room = editor.index.room(roomId);
  if (!room) return null;
  const { grid } = editor.displayDoc.settings;
  const openings = openingsOf(roomId, editor.index.doorsOfRoom(roomId));
  const selected = selectedTerrain(editor);
  const outside = outsideIds(room, editor.levelContents, playerHeight(editor.displayDoc.settings));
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

      {selected.length > 0 && (
        <Section title="Selected">
          <p data-testid="terrain-selected">{terrainText(selected)}</p>
          <div class="button-row">
            {selected.some((e) => isShape(e) || isMoving(e)) && (
              <button type="button" class="btn" data-testid="terrain-flip" title={selected.some(isShape) ? 'Floor or ceiling (F)' : 'The other way round (F)'} onClick={() => flipSelected(editor)}>
                Flip
              </button>
            )}
            {block && (
              <button type="button" class="btn" data-testid="block-points" disabled={!canEditPoints} onClick={() => editBlockPoints(editor)}>
                Edit points
              </button>
            )}
            <button type="button" class="btn" data-testid="terrain-duplicate" onClick={() => placeTerrain(editor, selected, 1, 'Duplicate')}>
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

      <Section title="Tiles">
        <TilesPerCellField editor={editor} testId="level-tiles" />
        <PlayerHeightField editor={editor} testId="level-player" />
        <p class="hint">Both are for every level in this world. Changing the tiles redraws the grid; nothing you have drawn moves.</p>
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
                <span class={o.onWall ? 'muted' : 'warn'}>{how || 'Open'}</span>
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

/** "2 blocks, 1 slope". A shape with three sharp points is called a slope. */
function terrainText(elements: ReturnType<typeof selectedTerrain>): string {
  const n = (k: number, one: string) => (k ? `${k} ${one}${k === 1 ? '' : 's'}` : '');
  return [n(elements.filter(isBlock).length, 'block'), n(elements.filter(isSlope).length, 'slope'), n(elements.filter((e) => isShape(e) && !isSlope(e)).length, 'shape'), n(elements.filter(isPlatform).length, 'platform'), n(elements.filter(isItem).length, 'item'), n(elements.filter(isFigure).length, 'player figure'), ...MOVING_KINDS.map((k) => n(elements.filter((e) => isMoving(e) && e.type === k).length, MOVING_LABELS[k].toLowerCase()))].filter(Boolean).join(', ');
}
