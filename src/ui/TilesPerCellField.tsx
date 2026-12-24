import { setPlayerHeight, setTilesPerCell } from '../commands/settings';
import type { Editor } from '../editor/editor';
import { MAX_PLAYER_HEIGHT, MAX_TILES_PER_CELL, MIN_PLAYER_HEIGHT, MIN_TILES_PER_CELL } from '../model/levels';
import { NumberField, Row } from './fields';

/** How many level tiles one map cell is (in Map settings, and in an open level). */
export function TilesPerCellField(props: { editor: Editor; testId: string }) {
  const { editor } = props;
  return (
    <Row label="1 cell =" hint="How many level tiles make one cell of the map, from 1 to 16.">
      <NumberField
        testId={props.testId}
        value={editor.displayDoc.settings.scale.tilesPerCell}
        min={MIN_TILES_PER_CELL}
        max={MAX_TILES_PER_CELL}
        step={1}
        suffix="level tiles"
        onCommit={(v) => editor.dispatch(setTilesPerCell(editor.doc, v!))}
      />
    </Row>
  );
}

/** How tall the player figure is in every level (in Map settings, and in an open level). */
export function PlayerHeightField(props: { editor: Editor; testId: string }) {
  const { editor } = props;
  return (
    <Row label="Player height" hint="How tall the player figure is in levels. Press C in a level to place one.">
      <NumberField
        testId={props.testId}
        value={editor.displayDoc.settings.scale.playerHeight}
        min={MIN_PLAYER_HEIGHT}
        max={MAX_PLAYER_HEIGHT}
        step={0.5}
        suffix="level tiles"
        onCommit={(v) => v && editor.dispatch(setPlayerHeight(editor.doc, v))}
      />
    </Row>
  );
}
