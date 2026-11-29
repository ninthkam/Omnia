import { moveRooms, removeRooms, replaceRooms } from '../commands/rooms';
import type { Editor } from '../editor/editor';
import { isSingleRect, roomBounds, unionRects } from '../model/rooms';
import type { Rect } from '../model/types';
import { IS_MAC } from '../input/platform';
import { NumberField, Row, Section } from './fields';

const round2 = (v: number) => Math.round(v * 100) / 100;

/** Inspector for the current selection of rooms. Every change is one command. */
export function RoomInspector(props: { editor: Editor }) {
  const { editor } = props;
  const index = editor.index;
  const rooms = [...editor.selection].map((id) => index.room(id)).filter((r) => r !== undefined);
  const bounds = unionRects(rooms.map(roomBounds).filter((b): b is Rect => b !== null));
  if (rooms.length === 0 || !bounds) return null;

  const cell = editor.displayDoc.settings.grid.cellSize;
  const ids = rooms.map((r) => r.id);
  const sheetId = editor.activeSheetId;
  const single = rooms.length === 1 ? rooms[0]! : null;
  const resizable = single !== null && isSingleRect(single);

  const moveTo = (axis: 'x' | 'y', cells: number) => {
    const delta = cells * cell - bounds[axis];
    editor.dispatch(
      moveRooms(editor.doc, sheetId, ids, axis === 'x' ? delta : 0, axis === 'y' ? delta : 0),
      { touched: ids },
    );
  };
  const resize = (axis: 'width' | 'height', cells: number) => {
    if (!single) return;
    const part = single.parts[0]!;
    editor.dispatch(
      replaceRooms(editor.doc, sheetId, [{ ...single, parts: [{ ...part, [axis]: cells * cell }] }], 'Resize room'),
      { touched: ids },
    );
  };

  return (
    <>
      <header class="inspector-head">
        <h2>{single ? 'Room' : 'Rooms'}</h2>
        <span class="muted" data-testid="inspector-count">
          {single ? `${single.parts.length} part${single.parts.length === 1 ? '' : 's'}` : `${rooms.length} selected`}
        </span>
      </header>
      {single && (
        <Section title="Name">
          <Row label="Name" hint="Renaming arrives in build step 3">
            <span class="readonly" data-testid="room-name">
              {single.name}
            </span>
          </Row>
        </Section>
      )}
      <Section title={single ? 'Position and size' : 'Selection bounds'}>
        <Row label="Position">
          <NumberField testId="room-x" value={round2(bounds.x / cell)} onCommit={(v) => moveTo('x', v!)} />
          <NumberField testId="room-y" value={round2(bounds.y / cell)} suffix="cells" onCommit={(v) => moveTo('y', v!)} />
        </Row>
        <Row label="Size" hint={resizable ? undefined : 'Resize one single-part room at a time'}>
          {resizable ? (
            <>
              <NumberField
                testId="room-w"
                value={round2(bounds.width / cell)}
                min={0.01}
                onCommit={(v) => resize('width', v!)}
              />
              <span class="times">×</span>
              <NumberField
                testId="room-h"
                value={round2(bounds.height / cell)}
                min={0.01}
                suffix="cells"
                onCommit={(v) => resize('height', v!)}
              />
            </>
          ) : (
            <span class="readonly">
              {round2(bounds.width / cell)} × {round2(bounds.height / cell)} cells
            </span>
          )}
        </Row>
      </Section>
      <Section title="Actions">
        <Row label="">
          <button
            type="button"
            class="btn"
            data-testid="room-delete"
            onClick={() => editor.dispatch(removeRooms(editor.doc, sheetId, ids))}
          >
            Delete {rooms.length > 1 ? `${rooms.length} rooms` : 'room'}
          </button>
        </Row>
        <p class="hint">Alt+drag or {IS_MAC ? '⌘D' : 'Ctrl+D'} duplicates. Arrow keys nudge; Shift+Arrow moves one cell.</p>
      </Section>
    </>
  );
}
