import { setGrid } from '../commands/settings';
import { outsideIds } from '../commands/levels';
import type { Editor } from '../editor/editor';
import { IS_MAC } from '../input/platform';
import { blockAsShape, deletePoints, deleteTerrain, editBlockPoints, flipSelected, placeTerrain, selectedTerrain } from '../editor/levelActions';
import { isBlock, isPlatform, isShape } from '../model/terrain';
import { openingsOf } from '../geometry/openings';
import { openingText } from '../render/level';
import { Row, Section, Segmented, Toggle } from './fields';
import { levelSizeText } from './LevelBar';
import { TilesPerCellField } from './TilesPerCellField';

const mod = IS_MAC ? '⌘' : 'Ctrl';

/** Inspector while a level is open: its size, its grid and its openings. */
export function LevelInspector(props: { editor: Editor; roomId: string }) {
  const { editor, roomId } = props;
  const room = editor.index.room(roomId);
  if (!room) return null;
  const { grid } = editor.displayDoc.settings;
  const openings = openingsOf(roomId, editor.index.doorsOfRoom(roomId));
  const selected = selectedTerrain(editor);
  const outside = outsideIds(room);
  const shape = editor.selectedShape;
  const points = editor.pointSelection.size;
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
        <Section title="Terrain">
          <p data-testid="terrain-selected">{terrainText(selected)}</p>
          <div class="button-row">
            {selected.some(isShape) && (
              <button type="button" class="btn" data-testid="terrain-flip" title="Floor or ceiling (F)" onClick={() => flipSelected(editor)}>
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

      {shape && (
        <Section title={`Points (${shape.points.length})`}>
          {points > 0 && (
            <div class="button-row">
              <button type="button" class="btn danger" data-testid="points-delete" disabled={shape.points.length - points < 3} onClick={() => deletePoints(editor)}>
                Delete {points === 1 ? 'point' : `${points} points`}
              </button>
            </div>
          )}
          <p class="hint" data-testid="points-hint">
            Drag a point to reshape, or a small dot to add one. Click a point (Shift+click for more), then press Delete to remove it. Hold {mod} to place a point off the grid.
          </p>
        </Section>
      )}

      <Section title="Tiles">
        <TilesPerCellField editor={editor} testId="level-tiles" />
        <p class="hint">For every level in this world. Changing it redraws the grid; nothing you have drawn moves.</p>
      </Section>

      <Section title="Grid">
        <Row label="Show grid" hint="G">
          <Toggle testId="level-grid" checked={grid.visible} onChange={(v) => editor.dispatch(setGrid(editor.doc, { visible: v }))} />
        </Row>
        <Row label="Mode" hint="Shift+G toggles">
          <Segmented
            testId="level-grid-mode"
            value={grid.mode}
            options={[
              { value: 'guide', label: 'Guide only' },
              { value: 'snap', label: 'Snap' },
            ]}
            onChange={(v) => editor.dispatch(setGrid(editor.doc, { mode: v }))}
          />
        </Row>
        <p class="hint">Terrain always fits the tiles, in either mode.</p>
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

/** "2 blocks, 1 slope". A shape with three points is called a slope. */
function terrainText(elements: ReturnType<typeof selectedTerrain>): string {
  const n = (k: number, one: string) => (k ? `${k} ${one}${k === 1 ? '' : 's'}` : '');
  return [n(elements.filter(isBlock).length, 'block'), n(elements.filter((e) => isShape(e) && e.points.length === 3).length, 'slope'), n(elements.filter((e) => isShape(e) && e.points.length > 3).length, 'shape'), n(elements.filter(isPlatform).length, 'platform')].filter(Boolean).join(', ');
}
