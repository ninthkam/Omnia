import { doorLabel } from '../commands/doors';
import { renameGroup } from '../commands/groups';
import { setPartRect, removeParts } from '../commands/parts';
import { addRegion, createRegion } from '../commands/regions';
import { moveRooms, removeRooms, replaceRooms, setRoomProps } from '../commands/rooms';
import { detachSelectedParts, groupSelection, mergeSelection, ungroupSelection } from '../editor/actions';
import type { Editor } from '../editor/editor';
import { IS_MAC } from '../input/platform';
import { nextPaletteColor, nextRegionName, regionColor, regionMap } from '../model/regions';
import { isSingleRect, partBounds, roomBounds, unionRects } from '../model/rooms';
import type { Rect, Room } from '../model/types';
import { getTheme } from '../themes';
import { NumberField, PaletteColorField, Row, Section, TagsField, TextArea, TextField } from './fields';
import { RegionSelect } from './RegionSelect';

const round2 = (v: number) => Math.round(v * 100) / 100;
const mod = IS_MAC ? '⌘' : 'Ctrl+';

/** Inspector for the current selection: rooms, a group, or parts while editing a room. */
export function RoomInspector(props: { editor: Editor }) {
  const { editor } = props;
  if (editor.context.kind === 'parts') return <PartInspector editor={editor} />;

  const index = editor.index;
  const rooms = [...editor.selection].map((id) => index.room(id)).filter((r): r is Room => r !== undefined);
  const bounds = unionRects(rooms.map(roomBounds).filter((b): b is Rect => b !== null));
  if (rooms.length === 0 || !bounds) return null;

  const doc = editor.displayDoc;
  const theme = getTheme(doc.settings.themeId);
  const sheet = editor.activeSheet;
  const sheetId = editor.activeSheetId;
  const cell = doc.settings.grid.cellSize;
  const ids = rooms.map((r) => r.id);
  const single = rooms.length === 1 ? rooms[0]! : null;
  const resizable = single !== null && isSingleRect(single);
  const regions = regionMap(sheet.regions);

  // The selection is exactly one group (selected on the map).
  const groupId = rooms[0]!.groupId;
  const wholeGroup =
    editor.context.kind === 'map' && groupId !== null && rooms.every((r) => r.groupId === groupId) && index.groupMembers(groupId).length === rooms.length
      ? sheet.groups.find((g) => g.id === groupId)
      : undefined;
  const anyGrouped = rooms.some((r) => r.groupId);

  const sameRegion = rooms.every((r) => r.regionId === rooms[0]!.regionId);
  const sameColor = rooms.every((r) => r.color === rooms[0]!.color);
  const inherited = sameRegion ? regionColor(regions, rooms[0]!.regionId) : null;
  const shownColor = (sameColor ? rooms[0]!.color : null) ?? inherited ?? theme.room.color;
  const commonTags = rooms.map((r) => r.tags).reduce((a, b) => a.filter((t) => b.includes(t)));

  const setProps = (patch: Parameters<typeof setRoomProps>[3], label: string) =>
    editor.dispatch(setRoomProps(editor.doc, sheetId, ids, patch, label));

  const moveTo = (axis: 'x' | 'y', cells: number) => {
    const delta = cells * cell - bounds[axis];
    editor.dispatch(moveRooms(editor.doc, sheetId, ids, axis === 'x' ? delta : 0, axis === 'y' ? delta : 0), { touched: ids });
  };
  const resize = (axis: 'width' | 'height', cells: number) => {
    if (!single) return;
    const part = single.parts[0]!;
    editor.dispatch(replaceRooms(editor.doc, sheetId, [{ ...single, parts: [{ ...part, [axis]: cells * cell }] }], 'Resize room'), {
      touched: ids,
    });
  };

  return (
    <>
      <header class="inspector-head">
        <h2>{wholeGroup ? 'Group' : single ? 'Room' : 'Rooms'}</h2>
        <span class="muted" data-testid="inspector-count">
          {single ? `${single.parts.length} part${single.parts.length === 1 ? '' : 's'}` : `${rooms.length} rooms`}
        </span>
      </header>

      {wholeGroup && (
        <Section title="Group">
          <Row label="Name">
            <TextField
              testId="group-name"
              value={wholeGroup.name}
              onCommit={(v) => v && editor.dispatch(renameGroup(editor.doc, sheetId, wholeGroup.id, v))}
            />
          </Row>
          <p class="hint">Double-click a room to work inside the group.</p>
        </Section>
      )}

      <Section title={single ? 'Room' : 'Selected rooms'}>
        {single && (
          <Row label="Name">
            <TextField testId="room-name" value={single.name} onCommit={(v) => setProps({ name: v }, 'Rename room')} />
          </Row>
        )}
        <Row label="Region">
          <RegionSelect
            testId="room-region"
            regions={sheet.regions}
            value={sameRegion ? rooms[0]!.regionId : null}
            mixed={!sameRegion}
            noneLabel="No region"
            onChange={(id) => setProps({ regionId: id }, 'Set region')}
          />
        </Row>
        <Row label="Layer">
          <select
            class="select"
            data-testid="room-layer"
            value={rooms.every((r) => r.layerId === rooms[0]!.layerId) ? rooms[0]!.layerId : '__mixed'}
            onChange={(e) => {
              const v = (e.currentTarget as HTMLSelectElement).value;
              if (v !== '__mixed') setProps({ layerId: v }, 'Move to layer');
            }}
          >
            {!rooms.every((r) => r.layerId === rooms[0]!.layerId) && <option value="__mixed">(several)</option>}
            {[...sheet.layers].reverse().map((l) => (
              <option value={l.id}>
                {l.name}
                {l.locked ? ' (locked)' : ''}
                {l.visible ? '' : ' (hidden)'}
              </option>
            ))}
          </select>
        </Row>
        <div class="row-block">
          <span class="row-label">Colour</span>
          <PaletteColorField
            testId="room-color"
            value={sameColor ? rooms[0]!.color : null}
            shown={shownColor}
            palette={theme.regionPalette}
            inheritedLabel={inherited ? 'region colour' : 'theme colour'}
            onPreview={(v) => editor.setPreview(setRoomProps(editor.doc, sheetId, ids, { color: v }, 'Change room colour'))}
            onCommitPreview={() => editor.commitPreview()}
            onCommit={(v) => setProps({ color: v }, 'Change room colour')}
          />
        </div>
        <div class="row-block">
          <span class="row-label">Tags{single ? '' : ' (shared)'}</span>
          <TagsField
            testId="room-tags"
            tags={commonTags}
            onCommit={(tags) => {
              if (single) return setProps({ tags }, 'Change tags');
              // With several rooms: add or remove the changed tags on each room.
              const removed = commonTags.filter((t) => !tags.includes(t));
              const added = tags.filter((t) => !commonTags.includes(t));
              const next = rooms.map((r) => ({ ...r, tags: [...r.tags.filter((t) => !removed.includes(t)), ...added.filter((t) => !r.tags.includes(t))] }));
              editor.dispatch(replaceRooms(editor.doc, sheetId, next, 'Change tags'));
            }}
          />
        </div>
        {single && (
          <div class="row-block">
            <span class="row-label">Notes</span>
            <TextArea testId="room-notes" value={single.notes} placeholder="Design notes" onCommit={(v) => setProps({ notes: v }, 'Change notes')} />
          </div>
        )}
        {!single && (
          <Row label="">
            <button
              type="button"
              class="btn"
              data-testid="region-from-selection"
              onClick={() => {
                const region = createRegion(nextRegionName(sheet.regions), nextPaletteColor(sheet.regions, theme.regionPalette));
                editor.dispatch(addRegion(editor.doc, sheetId, region, ids));
              }}
            >
              New region from selection
            </button>
          </Row>
        )}
      </Section>

      <Section title={single ? 'Position and size' : 'Selection bounds'}>
        <Row label="Position">
          <NumberField testId="room-x" value={round2(bounds.x / cell)} onCommit={(v) => moveTo('x', v!)} />
          <NumberField testId="room-y" value={round2(bounds.y / cell)} suffix="cells" onCommit={(v) => moveTo('y', v!)} />
        </Row>
        <Row label="Size" hint={resizable ? undefined : 'Resize parts in part editing (double-click the room)'}>
          {resizable ? (
            <>
              <NumberField testId="room-w" value={round2(bounds.width / cell)} min={0.01} onCommit={(v) => resize('width', v!)} />
              <span class="times">×</span>
              <NumberField testId="room-h" value={round2(bounds.height / cell)} min={0.01} suffix="cells" onCommit={(v) => resize('height', v!)} />
            </>
          ) : (
            <span class="readonly">
              {round2(bounds.width / cell)} × {round2(bounds.height / cell)} cells
            </span>
          )}
        </Row>
      </Section>

      {single && <ConnectionsSection editor={editor} roomId={single.id} />}

      <Section title="Actions">
        <div class="button-row">
          {single && (
            <button type="button" class="btn primary" data-testid="open-level" title="Open the level inside this room (Enter)" onClick={() => editor.openLevel(single.id)}>
              Open level
            </button>
          )}
          {single && (
            <button type="button" class="btn" data-testid="edit-parts" onClick={() => editor.enterParts(single.id)}>
              Edit parts
            </button>
          )}
          {!single && (
            <button type="button" class="btn" data-testid="merge" title={`${mod}E`} onClick={() => mergeSelection(editor)}>
              Merge into one room
            </button>
          )}
          {!single && !wholeGroup && editor.context.kind === 'map' && (
            <button type="button" class="btn" data-testid="group" title={`${mod}G`} onClick={() => groupSelection(editor)}>
              Group
            </button>
          )}
          {anyGrouped && (
            <button type="button" class="btn" data-testid="ungroup" title={`${mod}⇧G`} onClick={() => ungroupSelection(editor)}>
              Ungroup
            </button>
          )}
          <button type="button" class="btn danger" data-testid="room-delete" onClick={() => editor.dispatch(removeRooms(editor.doc, sheetId, ids))}>
            Delete
          </button>
        </div>
        <p class="hint">
          Double-click a room to edit its parts. With one room selected, Shift+drag in the Room tool adds a part. Alt+drag or {mod}D
          duplicates.
        </p>
      </Section>
    </>
  );
}

/** While editing a room's parts. */
function PartInspector(props: { editor: Editor }) {
  const { editor } = props;
  const ctx = editor.context;
  if (ctx.kind !== 'parts') return null;
  const room = editor.index.room(ctx.roomId);
  if (!room) return null;
  const sheetId = editor.activeSheetId;
  const cell = editor.displayDoc.settings.grid.cellSize;
  const selected = room.parts.filter((p) => editor.partSelection.has(p.id));
  const one = selected.length === 1 ? selected[0]! : null;
  const b = one ? partBounds(one) : null;

  const setRect = (patch: Partial<Rect>) => {
    if (!one || !b) return;
    editor.dispatch(setPartRect(editor.doc, sheetId, room.id, one.id, { ...b, ...patch }), { touched: [room.id] });
  };

  return (
    <>
      <header class="inspector-head">
        <h2>Parts of {room.name}</h2>
        <span class="muted" data-testid="inspector-count">
          {selected.length} of {room.parts.length} selected
        </span>
      </header>
      {one && b && (
        <Section title="Part">
          <Row label="Position">
            <NumberField testId="part-x" value={round2(b.x / cell)} onCommit={(v) => setRect({ x: v! * cell })} />
            <NumberField testId="part-y" value={round2(b.y / cell)} suffix="cells" onCommit={(v) => setRect({ y: v! * cell })} />
          </Row>
          <Row label="Size">
            <NumberField testId="part-w" value={round2(b.width / cell)} min={0.01} onCommit={(v) => setRect({ width: v! * cell })} />
            <span class="times">×</span>
            <NumberField testId="part-h" value={round2(b.height / cell)} min={0.01} suffix="cells" onCommit={(v) => setRect({ height: v! * cell })} />
          </Row>
        </Section>
      )}
      <Section title="Actions">
        <div class="button-row">
          <button
            type="button"
            class="btn"
            data-testid="detach"
            disabled={selected.length === 0 || selected.length === room.parts.length}
            onClick={() => detachSelectedParts(editor)}
          >
            Detach into new room
          </button>
          <button
            type="button"
            class="btn danger"
            disabled={selected.length === 0}
            onClick={() => editor.dispatch(removeParts(editor.doc, sheetId, room.id, editor.partSelection))}
          >
            Delete part{selected.length === 1 ? '' : 's'}
          </button>
          <button type="button" class="btn" data-testid="done-parts" onClick={() => editor.exitContext()}>
            Done
          </button>
        </div>
        <p class="hint">Drag parts to move them, use the handles to resize. With the Room tool, drag to add a part. Esc when done.</p>
      </Section>
    </>
  );
}

/** The doors on a room's walls and leading into it, each one a link that selects the door. */
function ConnectionsSection(props: { editor: Editor; roomId: string }) {
  const { editor, roomId } = props;
  const index = editor.index;
  const entries = index.doorsOfRoom(roomId);
  const reqs = new Map(editor.doc.requirements.map((r) => [r.id, r]));
  return (
    <Section title={`Connections (${entries.length})`}>
      {entries.length === 0 && <p class="hint">No doors yet. Use the Door tool (D) and click a wall.</p>}
      <ul class="conn-list" data-testid="connections">
        {entries.map(({ door, onWall }) => {
          const other = door.roomId === roomId ? door.toRoomId : door.roomId;
          const req = door.requirementId ? reqs.get(door.requirementId) : undefined;
          return (
            <li>
              <button
                type="button"
                class="conn-row"
                data-testid="connection"
                onClick={() => {
                  editor.resetContext();
                  editor.setSelection([door.id]);
                }}
              >
                <span>{other ? `to ${index.room(other)?.name ?? '?'}` : 'exit'}</span>
                <span class="muted">
                  {doorLabel(door)}
                  {req ? ` · ${req.name}` : ''}
                </span>
                {req && <span class="swatch-sm" style={{ background: req.color }} />}
                {!onWall && <span class="warn">⚠</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
