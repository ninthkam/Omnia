import { iconName } from '../commands/items';
import { DOOR_TYPE_LABELS, DOOR_TYPES, doorLabel, removeDoors, updateDoors, updateRequirement, usesRequirement } from '../commands/doors';
import type { Editor } from '../editor/editor';
import type { DoorEntry } from '../editor/sheetIndex';
import type { Door, Side } from '../model/types';
import { getTheme } from '../themes';
import { NumberField, PaletteColorField, Row, Section, TextField } from './fields';
import { RequirementField } from './RequirementField';

const SIDE_NAMES: Record<Side, string> = { n: 'top', s: 'bottom', e: 'right', w: 'left' };
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Inspector for selected doors (when no rooms are selected). */
export function DoorInspector(props: { editor: Editor }) {
  const { editor } = props;
  const index = editor.index;
  const entries = [...editor.selection].map((id) => index.door(id)).filter((e): e is DoorEntry => e !== undefined);
  if (entries.length === 0) return null;
  const doors = entries.map((e) => e.door);
  const ids = doors.map((d) => d.id);
  const sheetId = editor.activeSheetId;
  const sheet = editor.activeSheet;
  const cell = editor.displayDoc.settings.grid.cellSize;
  const theme = getTheme(editor.displayDoc.settings.themeId);
  const one = entries.length === 1 ? entries[0]! : null;
  const same = <K extends keyof Door>(k: K) => doors.every((d) => d[k] === doors[0]![k]);
  const type = same('type') ? doors[0]!.type : null;
  const set = (patch: Partial<Door>, label: string) => editor.dispatch(updateDoors(editor.doc, sheetId, ids, patch, label));
  const roomName = (id: string | null) => (id ? (index.room(id)?.name ?? '?') : null);
  const selectRoom = (id: string) => {
    editor.resetContext();
    editor.setSelection([id]);
  };
  const req = same('requirementId') && doors[0]!.requirementId ? editor.doc.requirements.find((r) => r.id === doors[0]!.requirementId) : undefined;

  return (
    <>
      <header class="inspector-head">
        <h2>{one ? doorLabel(one.door) : 'Doors'}</h2>
        <span class="muted" data-testid="inspector-count">
          {one ? 'door' : `${entries.length} doors`}
        </span>
      </header>
      <Section title="Door">
        <Row label="Type" hint="Keys 1–6">
          <select
            class="select"
            data-testid="door-type"
            value={type ?? '__mixed'}
            onChange={(e) => {
              const v = (e.currentTarget as HTMLSelectElement).value as Door['type'];
              if ((v as string) !== '__mixed') set({ type: v }, 'Change door type');
            }}
          >
            {type === null && <option value="__mixed">(several)</option>}
            {DOOR_TYPES.map((t, i) => (
              <option value={t}>
                {DOOR_TYPE_LABELS[t]} ({i + 1})
              </option>
            ))}
          </select>
        </Row>
        {type !== null && usesRequirement(type) && (
          <>
            <Row label={type === 'locked' ? 'Needs key' : 'Needs ability'}>
              <RequirementField
                editor={editor}
                testId="door-requirement"
                value={same('requirementId') ? doors[0]!.requirementId : null}
                mixed={!same('requirementId')}
                prefer={type === 'locked' ? 'key' : 'ability'}
                assign={(doc, id) => updateDoors(doc, sheetId, ids, { requirementId: id }, 'Set requirement')}
              />
            </Row>
            {req && (
              <>
                <Row label="Name">
                  <TextField
                    testId="requirement-name"
                    value={req.name}
                    onCommit={(v) => v && editor.dispatch(updateRequirement(editor.doc, req.id, { name: v }, 'Rename requirement'))}
                  />
                </Row>
                <p class="hint" data-testid="door-found-at">
                  {(() => {
                    const givers = index.giversOf(req.id);
                    const levels = index.levelGiversOf(req.id);
                    if (givers.length + levels.length === 0) return <>Nothing on this map gives {req.name} yet. Pick an icon and set what it gives.</>;
                    return (
                      <>
                        Found at{' '}
                        {givers.map((g, i) => (
                          <>
                            {i > 0 && ', '}
                            <button
                              type="button"
                              class="link"
                              onClick={() => {
                                editor.resetContext();
                                editor.setSelection([g.id]);
                              }}
                            >
                              {iconName(g)}
                              {g.roomId && index.room(g.roomId) ? ` in ${index.room(g.roomId)!.name}` : ''}
                            </button>
                          </>
                        ))}
                        {levels.map((r, i) => (
                          <>
                            {givers.length + i > 0 && ', '}
                            <button
                              type="button"
                              class="link"
                              onClick={() => {
                                editor.resetContext();
                                editor.openLevel(r.id);
                              }}
                            >
                              the level of {r.name || 'an unnamed room'}
                            </button>
                          </>
                        ))}
                      </>
                    );
                  })()}
                </p>
                <div class="row-block">
                  <span class="row-label">Colour (every door that needs it)</span>
                  <PaletteColorField
                    testId="requirement-color"
                    value={req.color}
                    shown={req.color}
                    palette={theme.regionPalette}
                    inheritedLabel=""
                    onPreview={(v) => v && editor.setPreview(updateRequirement(editor.doc, req.id, { color: v }, 'Requirement colour'))}
                    onCommitPreview={() => editor.commitPreview()}
                    onCommit={(v) => v && editor.dispatch(updateRequirement(editor.doc, req.id, { color: v }, 'Requirement colour'))}
                  />
                </div>
              </>
            )}
          </>
        )}
        {type === 'oneWay' && one && (
          <Row label="Passes">
            <button
              type="button"
              class="btn"
              data-testid="door-flip"
              title="Flip the direction"
              onClick={() => set({ direction: one.door.direction === 'out' ? 'in' : 'out' }, 'Flip one-way door')}
            >
              {one.door.direction === 'out'
                ? `${roomName(one.door.roomId)} → ${roomName(one.door.toRoomId) ?? 'outside'}`
                : `${roomName(one.door.toRoomId) ?? 'outside'} → ${roomName(one.door.roomId)}`}{' '}
              ⇄
            </button>
          </Row>
        )}
        <Row label="Width">
          <NumberField
            testId="door-width"
            value={same('width') ? round2(doors[0]!.width / cell) : null}
            min={0.25}
            suffix="cells"
            onCommit={(v) => v && set({ width: v * cell }, 'Door width')}
          />
        </Row>
        <Row label="Layer">
          <select
            class="select"
            data-testid="door-layer"
            value={same('layerId') ? doors[0]!.layerId : '__mixed'}
            onChange={(e) => {
              const v = (e.currentTarget as HTMLSelectElement).value;
              if (v !== '__mixed') set({ layerId: v }, 'Move to layer');
            }}
          >
            {!same('layerId') && <option value="__mixed">(several)</option>}
            {[...sheet.layers].reverse().map((l) => (
              <option value={l.id}>{l.name}</option>
            ))}
          </select>
        </Row>
      </Section>
      {one && (
        <Section title="Connection">
          <p class="door-link" data-testid="door-connection">
            <button type="button" class="link" onClick={() => selectRoom(one.door.roomId)}>
              {roomName(one.door.roomId)}
            </button>
            <span class="muted"> {SIDE_NAMES[one.door.side]} wall ↔ </span>
            {one.door.toRoomId ? (
              <button type="button" class="link" onClick={() => selectRoom(one.door.toRoomId!)}>
                {roomName(one.door.toRoomId)}
              </button>
            ) : (
              <span>exit</span>
            )}
          </p>
          {!one.onWall && (
            <p class="hint warn" data-testid="door-off-wall">
              This wall is no longer an outer wall of the room (another part covers it). Move the door or delete it.
            </p>
          )}
        </Section>
      )}
      <Section title="Actions">
        <div class="button-row">
          <button type="button" class="btn danger" data-testid="door-delete" onClick={() => editor.dispatch(removeDoors(editor.doc, sheetId, ids))}>
            Delete
          </button>
        </div>
        <p class="hint">Drag a door along its wall, or onto another wall. Arrow keys slide it. Keys 1–6 change the type.</p>
      </Section>
    </>
  );
}
