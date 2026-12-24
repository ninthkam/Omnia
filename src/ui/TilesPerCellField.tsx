import { setTilesPerCell } from '../commands/settings';
import type { Editor } from '../editor/editor';
import { MAX_TILES_PER_CELL, MIN_TILES_PER_CELL } from '../model/levels';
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
