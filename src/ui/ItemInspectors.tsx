import { ICON_KINDS, ICON_LABELS, iconKindLabel, removeItems, updateIcons, updateNotes } from '../commands/items';
import { doorLabel } from '../commands/doors';
import { updateRequirement } from '../commands/doors';
import { deleteSelection } from '../editor/actions';
import type { Editor } from '../editor/editor';
import type { ItemEntry } from '../editor/sheetIndex';
import type { Icon, Note, Sheet } from '../model/types';
import { getTheme } from '../themes';
import { STICKY_CELLS } from '../tools/textTool';
import type { CanvasView } from '../view/canvasView';
import { NumberField, PaletteColorField, Row, Section, Segmented, TextArea, TextField } from './fields';
import { IconGlyph } from './IconGlyph';
import { RequirementField } from './RequirementField';

const round2 = (v: number) => Math.round(v * 100) / 100;

function LayerSelect(props: { sheet: Sheet; value: string | null; testId: string; onChange: (id: string) => void }) {
  return (
    <select
      class="select"
      data-testid={props.testId}
      value={props.value ?? '__mixed'}
      onChange={(e) => {
        const v = (e.currentTarget as HTMLSelectElement).value;
        if (v !== '__mixed') props.onChange(v);
      }}
    >
      {props.value === null && <option value="__mixed">(several)</option>}
      {[...props.sheet.layers].reverse().map((l) => (
        <option value={l.id}>{l.name}</option>
      ))}
    </select>
  );
}

/** "In Crypt" (a link that selects the room), or "Not in a room". */
function RoomLink(props: { editor: Editor; roomId: string | null }) {
  const room = props.roomId ? props.editor.index.room(props.roomId) : undefined;
  if (!room) return <span class="muted">Not in a room. Drop it inside one to attach it.</span>;
  return (
    <span>
      In{' '}
      <button
        type="button"
        class="link"
        data-testid="item-room"
        onClick={() => {
          props.editor.resetContext();
          props.editor.setSelection([room.id]);
        }}
      >
        {room.name}
      </button>
      <span class="muted"> · moves with it</span>
    </span>
  );
}

/** Inspector for selected icons (when nothing else is selected). */
export function IconInspector(props: { editor: Editor }) {
  const { editor } = props;
  const index = editor.index;
  const icons = [...editor.selection].map((id) => index.item(id)).flatMap((e) => (e?.kind === 'icon' ? [e.icon] : []));
  if (icons.length === 0) return null;
  const doc = editor.displayDoc;
  const theme = getTheme(doc.settings.themeId);
  const sheet = editor.activeSheet;
  const sheetId = editor.activeSheetId;
  const cell = doc.settings.grid.cellSize;
  const ids = icons.map((i) => i.id);
  const one = icons.length === 1 ? icons[0]! : null;
  const same = <K extends keyof Icon>(k: K) => icons.every((i) => i[k] === icons[0]![k]);
  const set = (patch: Partial<Icon>, label: string) => editor.dispatch(updateIcons(editor.doc, sheetId, ids, patch, label));
  const kind = same('kind') ? icons[0]!.kind : null;
  const gives = same('givesRequirementId') ? icons[0]!.givesRequirementId : null;
  const req = gives ? editor.doc.requirements.find((r) => r.id === gives) : undefined;
  const opens = gives ? index.tethers().filter((t) => ids.includes(t.iconId)) : [];
  const openDoors = [...new Set(opens.map((t) => t.doorId))].map((id) => index.door(id)).filter((e) => e !== undefined);

  return (
    <>
      <header class="inspector-head">
        <h2>{one ? one.label || iconKindLabel(one.kind) : 'Icons'}</h2>
        <span class="muted" data-testid="inspector-count">
          {one ? 'icon' : `${icons.length} icons`}
        </span>
      </header>
      <Section title="Icon">
        <div class="icon-grid" data-testid="icon-kind" role="radiogroup" aria-label="Icon">
          {ICON_KINDS.map((k) => (
            <button
              type="button"
              role="radio"
              aria-checked={kind === k}
              class={kind === k ? 'on' : ''}
              title={ICON_LABELS[k]}
              aria-label={ICON_LABELS[k]}
              data-testid={`icon-kind-pick-${k}`}
              onClick={() => set({ kind: k }, 'Change icon')}
            >
              <IconGlyph kind={k} size={18} />
            </button>
          ))}
        </div>
        <p class="hint">{kind ? iconKindLabel(kind) : 'Several kinds'}</p>
        <Row label="Label">
          <TextField testId="icon-label" value={same('label') ? icons[0]!.label : ''} placeholder={same('label') ? 'optional' : '(several)'} onCommit={(v) => set({ label: v.trim() }, 'Icon label')} />
        </Row>
        <Row label="Size">
          <NumberField testId="icon-size" value={same('size') ? round2(icons[0]!.size / cell) : null} min={0.25} max={64} suffix="cells" onCommit={(v) => v && set({ size: v * cell }, 'Icon size')} />
        </Row>
        <div class="row-block">
          <span class="row-label">Colour</span>
          <PaletteColorField
            testId="icon-color"
            value={same('color') ? icons[0]!.color : null}
            shown={(same('color') ? icons[0]!.color : null) ?? theme.icon.color}
            palette={[theme.icon.color, ...theme.regionPalette]}
            inheritedLabel="theme colour"
            onPreview={(v) => editor.setPreview(updateIcons(editor.doc, sheetId, ids, { color: v }, 'Icon colour'))}
            onCommitPreview={() => editor.commitPreview()}
            onCommit={(v) => set({ color: v }, 'Icon colour')}
          />
        </div>
        <Row label="Layer">
          <LayerSelect sheet={sheet} testId="icon-layer" value={same('layerId') ? icons[0]!.layerId : null} onChange={(v) => set({ layerId: v }, 'Move to layer')} />
        </Row>
      </Section>
      <Section title="Gives">
        <Row label="Key or ability" hint="What the player gets here. Locked doors and gates that need it are tethered to this icon.">
          <RequirementField
            editor={editor}
            testId="icon-gives"
            value={gives}
            mixed={!same('givesRequirementId')}
            prefer={kind === 'key' ? 'key' : 'ability'}
            assign={(d, id) => updateIcons(d, sheetId, ids, { givesRequirementId: id }, 'Set what it gives')}
          />
        </Row>
        {req && (
          <>
            <Row label="Name">
              <TextField
                testId="gives-name"
                value={req.name}
                onCommit={(v) => v && editor.dispatch(updateRequirement(editor.doc, req.id, { name: v }, 'Rename requirement'))}
              />
            </Row>
            <p class="hint" data-testid="icon-opens">
              {openDoors.length === 0 ? (
                <>No locked door or gate on this map needs {req.name} yet.</>
              ) : (
                <>
                  Opens{' '}
                  {openDoors.map((e, i) => (
                    <>
                      {i > 0 && ', '}
                      <button
                        type="button"
                        class="link"
                        onClick={() => {
                          editor.resetContext();
                          editor.setSelection([e.door.id]);
                        }}
                      >
                        {doorLabel(e.door)} in {e.room.name}
                      </button>
                    </>
                  ))}
                </>
              )}
            </p>
          </>
        )}
      </Section>
      {one && (
        <Section title="Room">
          <p class="door-link">
            <RoomLink editor={editor} roomId={one.roomId} />
          </p>
        </Section>
      )}
      <Section title="Actions">
        <div class="button-row">
          <button type="button" class="btn danger" data-testid="item-delete" onClick={() => editor.dispatch(removeItems(editor.doc, sheetId, ids))}>
            Delete
          </button>
        </div>
        <p class="hint">Drag to move it (into a room to attach it). Corner handles resize it.</p>
      </Section>
    </>
  );
}

/** Inspector for selected labels and sticky notes (when nothing else is selected). */
export function NoteInspector(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  const index = editor.index;
  const notes = [...editor.selection].map((id) => index.item(id)).flatMap((e) => (e?.kind === 'note' ? [e.note] : []));
  if (notes.length === 0) return null;
  const doc = editor.displayDoc;
  const theme = getTheme(doc.settings.themeId);
  const sheet = editor.activeSheet;
  const sheetId = editor.activeSheetId;
  const cell = doc.settings.grid.cellSize;
  const ids = notes.map((n) => n.id);
  const one = notes.length === 1 ? notes[0]! : null;
  const same = <K extends keyof Note>(k: K) => notes.every((n) => n[k] === notes[0]![k]);
  const set = (patch: Partial<Note> | ((n: Note) => Partial<Note>), label: string) => editor.dispatch(updateNotes(editor.doc, sheetId, ids, patch, label));
  const kind = same('kind') ? notes[0]!.kind : null;
  const defaultColor = kind === 'sticky' ? theme.note.stickyColor : theme.note.labelColor;

  return (
    <>
      <header class="inspector-head">
        <h2>{one ? (one.kind === 'sticky' ? 'Sticky note' : 'Label') : 'Notes'}</h2>
        <span class="muted" data-testid="inspector-count">
          {one ? 'text' : `${notes.length} notes`}
        </span>
      </header>
      <Section title="Text">
        {one && <TextArea testId="note-text" value={one.text} onCommit={(v) => v.trim() && set({ text: v.replace(/\s+$/, '') }, 'Edit text')} />}
        {one && (
          <div class="button-row">
            <button type="button" class="btn" data-testid="note-edit" onClick={() => view?.editText(one, false)}>
              Edit on the map
            </button>
          </div>
        )}
        <Row label="Kind">
          <Segmented
            testId="note-kind"
            value={kind ?? 'label'}
            options={[
              { value: 'label', label: 'Label' },
              { value: 'sticky', label: 'Sticky note' },
            ]}
            onChange={(v) =>
              set(
                (n) =>
                  v === 'sticky'
                    ? { kind: 'sticky', width: n.width || cell * STICKY_CELLS.width, height: n.height || cell * STICKY_CELLS.height }
                    : { kind: 'label', width: 0, height: 0 },
                'Change note kind',
              )
            }
          />
        </Row>
        <Row label="Text size">
          <NumberField testId="note-size" value={same('size') ? round2(notes[0]!.size / cell) : null} min={0.1} max={32} suffix="cells" onCommit={(v) => v && set({ size: v * cell }, 'Text size')} />
        </Row>
        {kind === 'sticky' && (
          <Row label="Card">
            <NumberField testId="note-w" value={same('width') ? round2(notes[0]!.width / cell) : null} min={0.5} max={200} onCommit={(v) => v && set({ width: v * cell }, 'Resize note')} />
            <span class="times">×</span>
            <NumberField testId="note-h" value={same('height') ? round2(notes[0]!.height / cell) : null} min={0.5} max={200} suffix="cells" onCommit={(v) => v && set({ height: v * cell }, 'Resize note')} />
          </Row>
        )}
        <div class="row-block">
          <span class="row-label">Colour</span>
          <PaletteColorField
            testId="note-color"
            value={same('color') ? notes[0]!.color : null}
            shown={(same('color') ? notes[0]!.color : null) ?? defaultColor}
            palette={[defaultColor, ...theme.regionPalette]}
            inheritedLabel="theme colour"
            onPreview={(v) => editor.setPreview(updateNotes(editor.doc, sheetId, ids, { color: v }, 'Note colour'))}
            onCommitPreview={() => editor.commitPreview()}
            onCommit={(v) => set({ color: v }, 'Note colour')}
          />
        </div>
        <Row label="Layer">
          <LayerSelect sheet={sheet} testId="note-layer" value={same('layerId') ? notes[0]!.layerId : null} onChange={(v) => set({ layerId: v }, 'Move to layer')} />
        </Row>
      </Section>
      {one && (
        <Section title="Room">
          <p class="door-link">
            <RoomLink editor={editor} roomId={one.roomId} />
          </p>
        </Section>
      )}
      <Section title="Actions">
        <div class="button-row">
          <button type="button" class="btn danger" data-testid="item-delete" onClick={() => editor.dispatch(removeItems(editor.doc, sheetId, ids))}>
            Delete
          </button>
        </div>
        <p class="hint">Double-click to edit the text on the map. Drag to move it.</p>
      </Section>
    </>
  );
}

/** A selection of several kinds of things (no rooms): what is in it, and Delete. */
export function MixedInspector(props: { editor: Editor }) {
  const { editor } = props;
  const index = editor.index;
  const sel = [...editor.selection];
  const entries = sel.map((id) => index.item(id)).filter((e): e is ItemEntry => e !== undefined);
  const icons = entries.filter((e) => e.kind === 'icon').length;
  const notes = entries.length - icons;
  const doors = sel.filter((id) => index.isDoor(id)).length;
  const parts = [doors && `${doors} door${doors === 1 ? '' : 's'}`, icons && `${icons} icon${icons === 1 ? '' : 's'}`, notes && `${notes} note${notes === 1 ? '' : 's'}`].filter(Boolean);
  return (
    <>
      <header class="inspector-head">
        <h2>Selection</h2>
        <span class="muted" data-testid="inspector-count">
          {parts.join(', ')}
        </span>
      </header>
      <Section title="Actions">
        <div class="button-row">
          <button type="button" class="btn danger" data-testid="item-delete" onClick={() => editor.dispatch(deleteSelection(editor))}>
            Delete
          </button>
        </div>
        <p class="hint">Select only icons, only notes or only doors to edit them.</p>
      </Section>
    </>
  );
}
