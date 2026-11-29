import { useState } from 'preact/hooks';
import type { Editor } from '../editor/editor';
import { deletePreset, exportLibrary, importLibrary, presetNaming, renamePreset, savePresetFromSelection } from '../editor/presets';
import { DEFAULT_KEYMAP, shortcutLabel } from '../input/keymap';
import { IS_MAC } from '../input/platform';
import { presetThumbnail, THUMB_HEIGHT, THUMB_WIDTH } from '../render/thumbnail';
import { getTheme } from '../themes';
import { startPresetDrag } from '../view/presetDrag';
import type { CanvasView } from '../view/canvasView';
import { InlineName } from './InlineName';
import { useSubscribe } from './useSubscribe';

/**
 * The presets drawer: a strip of saved rooms and groups above the sheet
 * tabs. Drag a card onto the map to place a copy. Double-click a name to
 * rename it. Import and export share a library between projects.
 */
export function PresetsDrawer(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(presetNaming);
  const [query, setQuery] = useState('');
  const doc = editor.displayDoc;
  const theme = getTheme(doc.settings.themeId);
  const q = query.trim().toLowerCase();
  const shown = q ? doc.presets.filter((p) => p.name.toLowerCase().includes(q)) : doc.presets;
  const naming = presetNaming.get();
  const canSave = [...editor.selection].some((id) => editor.index.room(id) || editor.index.isItem(id));

  return (
    <section class="presets-drawer" aria-label="Presets" data-testid="presets-drawer">
      <header>
        <h2>Presets</h2>
        <input
          type="search"
          class="presets-search"
          placeholder="Search presets"
          data-testid="presets-search"
          value={query}
          onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)}
        />
        <div class="grow" />
        <button
          type="button"
          data-testid="preset-save"
          disabled={!canSave}
          title={`Save the selection as a preset (${shortcutLabel(DEFAULT_KEYMAP, 'preset.save', IS_MAC)})`}
          onClick={() => savePresetFromSelection(editor)}
        >
          Save selection
        </button>
        <button type="button" data-testid="presets-import" title="Add the presets from a library file" onClick={() => importLibrary(editor)}>
          Import…
        </button>
        <button type="button" data-testid="presets-export" disabled={doc.presets.length === 0} title="Save these presets as a library file" onClick={() => exportLibrary(editor)}>
          Export…
        </button>
      </header>
      <div class="preset-strip">
        {doc.presets.length === 0 && (
          <p class="presets-empty">
            Select rooms and press {shortcutLabel(DEFAULT_KEYMAP, 'preset.save', IS_MAC)} to save them as a preset, then drag it onto the map.
          </p>
        )}
        {doc.presets.length > 0 && shown.length === 0 && <p class="presets-empty">No presets match “{query}”.</p>}
        {shown.map((p) => (
          <div
            key={p.id}
            class="preset-card"
            data-testid="preset-card"
            data-name={p.name}
            title={`${p.name}: drag onto the map to place a copy`}
            onPointerDown={(e) => {
              if (e.button !== 0 || (e.target as HTMLElement).closest('input, button') || !view) return;
              e.preventDefault();
              startPresetDrag(view, p, e);
            }}
          >
            <img src={presetThumbnail(p, theme)} width={THUMB_WIDTH} height={THUMB_HEIGHT} alt="" draggable={false} />
            <InlineName
              name={p.name}
              editing={naming === p.id}
              testId="preset-name"
              onStart={() => presetNaming.set(p.id)}
              onDone={(name) => {
                presetNaming.set(null);
                if (name) editor.dispatch(renamePreset(editor.doc, p.id, name));
                view?.canvas.focus({ preventScroll: true });
              }}
            />
            <button
              type="button"
              class="preset-delete"
              data-testid="preset-delete"
              title="Delete preset"
              aria-label={`Delete preset ${p.name}`}
              onClick={() => editor.dispatch(deletePreset(editor.doc, p.id))}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
