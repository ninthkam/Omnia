import { setGrid } from '../commands/settings';
import { outsideIds } from '../commands/levels';
import type { Editor } from '../editor/editor';
import { deleteTerrain, flipSelected, placeTerrain, selectedTerrain } from '../editor/levelActions';
import { isBlock, isPlatform, isSlope } from '../model/terrain';
import { openingsOf } from '../geometry/openings';
import { openingText } from '../render/level';
import { Row, Section, Segmented, Toggle } from './fields';
import { levelSizeText } from './LevelBar';
import { TilesPerCellField } from './TilesPerCellField';

/** Inspector while a level is open: its size, its grid and its openings. */
export function LevelInspector(props: { editor: Editor; roomId: string }) {
  const { editor, roomId } = props;
  const room = editor.index.room(roomId);
  if (!room) return null;
  const { grid } = editor.displayDoc.settings;
  const openings = openingsOf(roomId, editor.index.doorsOfRoom(roomId));
  const selected = selectedTerrain(editor);
  const outside = outsideIds(room);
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
            {selected.some(isSlope) && (
              <button type="button" class="btn" data-testid="terrain-flip" title="Floor or ceiling (F)" onClick={() => flipSelected(editor)}>
                Flip
              </button>
            )}
            <button type="button" class="btn" data-testid="terrain-duplicate" onClick={() => placeTerrain(editor, selected, 1, 'Duplicate')}>
              Duplicate
            </button>
            <button type="button" class="btn danger" data-testid="terrain-delete" onClick={() => deleteTerrain(editor)}>
              Delete
            </button>
          </div>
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
        <p class="hint">Blocks, slopes and platforms always fit the tiles, in either mode.</p>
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

/** "2 blocks, 1 slope". */
function terrainText(elements: ReturnType<typeof selectedTerrain>): string {
  const n = (k: number, one: string) => (k ? `${k} ${one}${k === 1 ? '' : 's'}` : '');
  return [n(elements.filter(isBlock).length, 'block'), n(elements.filter(isSlope).length, 'slope'), n(elements.filter(isPlatform).length, 'platform')].filter(Boolean).join(', ');
}
