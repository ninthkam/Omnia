import { useMemo, useState } from 'preact/hooks';
import { addLayer, deleteLayer, layerItemCount, moveLayer, updateLayer } from '../commands/layers';
import type { Editor } from '../editor/editor';
import { SliderField } from './fields';
import { InlineName } from './InlineName';
import { useSubscribe } from './useSubscribe';

const EYE = 'M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z';
const EYE_OFF = 'M3 3l18 18M10.6 6.1A10.8 10.8 0 0112 6c6.4 0 10 6 10 6a17 17 0 01-3.2 3.7M6.6 6.6C3.8 8.3 2 12 2 12s3.6 6 10 6c1.7 0 3.2-.4 4.5-1';
const LOCK = 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3';
const UNLOCK = 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 016.8-1.2';

function Icon(props: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
      <path d={props.d} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

/**
 * Layers, top layer first. Click a layer to make it the one new rooms go on.
 * Eye shows or hides, padlock locks; drag rows to reorder; double-click to
 * rename. Every change is an undoable command.
 */
export function LayersPanel(props: { editor: Editor }) {
  const { editor } = props;
  useSubscribe(editor);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const sheet = editor.activeSheet;
  const sheetId = editor.activeSheetId;
  const activeId = editor.activeLayerId;
  const active = sheet.layers.find((l) => l.id === activeId);
  // Counted from the committed document, so a drag on the map does not recount every frame.
  const committedRooms = editor.doc.sheets.find((s) => s.id === sheetId)!.rooms;
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of committedRooms) m.set(r.layerId, (m.get(r.layerId) ?? 0) + 1);
    return m;
  }, [committedRooms]);
  // Shown top first; `index` is the position in the stored (bottom-first) list.
  const rows = sheet.layers.map((layer, index) => ({ layer, index })).reverse();

  const remove = () => {
    if (!active) return;
    const n = layerItemCount(editor.doc.sheets.find((s) => s.id === sheetId)!, active.id);
    if (n > 0 && !window.confirm(`Delete layer "${active.name}" and the ${n} item${n === 1 ? '' : 's'} on it? You can undo this.`)) return;
    editor.dispatch(deleteLayer(editor.doc, sheetId, active.id));
  };

  return (
    <section class="layers" aria-label="Layers">
      <header class="panel-head">
        <h2>Layers</h2>
        <button
          type="button"
          class="icon-btn"
          data-testid="layer-add"
          title="New layer (above the active one)"
          onClick={() => {
            const at = sheet.layers.findIndex((l) => l.id === activeId) + 1;
            const cmd = addLayer(editor.doc, sheetId, undefined, at);
            if (cmd && editor.dispatch(cmd)) {
              const added = editor.activeSheet.layers[at];
              if (added) editor.activeLayerId = added.id;
            }
          }}
        >
          +
        </button>
      </header>
      <ul class="layer-list" data-testid="layer-list">
        {rows.map(({ layer, index }) => (
          <li
            key={layer.id}
            class={`layer-row ${layer.id === activeId ? 'on' : ''} ${dropIndex === index && dragId !== layer.id ? 'drop' : ''} ${layer.visible ? '' : 'off'}`}
            data-testid="layer-row"
            data-layer={layer.name}
            draggable={renaming !== layer.id}
            onClick={() => (editor.activeLayerId = layer.id)}
            onDragStart={(e) => {
              setDragId(layer.id);
              e.dataTransfer?.setData('application/x-omnia-layer', layer.id);
            }}
            onDragOver={(e) => {
              if (!dragId) return;
              e.preventDefault();
              setDropIndex(index);
            }}
            onDragLeave={() => setDropIndex(null)}
            onDrop={(e) => {
              e.preventDefault();
              if (dragId) editor.dispatch(moveLayer(editor.doc, sheetId, dragId, index));
              setDragId(null);
              setDropIndex(null);
            }}
            onDragEnd={() => {
              setDragId(null);
              setDropIndex(null);
            }}
          >
            <button
              type="button"
              class="mini-btn"
              data-testid="layer-visible"
              aria-pressed={layer.visible}
              title={layer.visible ? 'Hide layer' : 'Show layer'}
              onClick={(e) => {
                e.stopPropagation();
                editor.dispatch(updateLayer(editor.doc, sheetId, layer.id, { visible: !layer.visible }));
              }}
            >
              <Icon d={layer.visible ? EYE : EYE_OFF} />
            </button>
            <button
              type="button"
              class={`mini-btn ${layer.locked ? 'on' : ''}`}
              data-testid="layer-lock"
              aria-pressed={layer.locked}
              title={layer.locked ? 'Unlock layer' : 'Lock layer'}
              onClick={(e) => {
                e.stopPropagation();
                editor.dispatch(updateLayer(editor.doc, sheetId, layer.id, { locked: !layer.locked }));
              }}
            >
              <Icon d={layer.locked ? LOCK : UNLOCK} />
            </button>
            <InlineName
              name={layer.name}
              editing={renaming === layer.id}
              testId="layer-name"
              onStart={() => setRenaming(layer.id)}
              onDone={(name) => {
                setRenaming(null);
                if (name) editor.dispatch(updateLayer(editor.doc, sheetId, layer.id, { name }));
              }}
            />
            <span class="muted count">{counts.get(layer.id) ?? ''}</span>
          </li>
        ))}
      </ul>
      {active && (
        <div class="layer-tools">
          <span class="row-label">Opacity</span>
          <SliderField
            testId="layer-opacity"
            value={active.opacity}
            min={0}
            max={1}
            step={0.05}
            format={(v) => `${Math.round(v * 100)}%`}
            onPreview={(v) => editor.setPreview(updateLayer(editor.doc, sheetId, active.id, { opacity: v }))}
            onCommit={() => editor.commitPreview()}
          />
          <button
            type="button"
            class="mini-btn danger"
            data-testid="layer-delete"
            title={sheet.layers.length > 1 ? `Delete layer "${active.name}"` : 'The last layer cannot be deleted'}
            disabled={sheet.layers.length <= 1}
            onClick={remove}
          >
            <Icon d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13" />
          </button>
        </div>
      )}
    </section>
  );
}
