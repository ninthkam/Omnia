import { useState } from 'preact/hooks';
import type { Editor } from '../editor/editor';
import { saveLevelPreset } from '../editor/levelPresets';
import type { PrefsStore } from '../editor/prefs';
import { deletePreset, exportLibrary, importLibrary, presetNaming, renamePreset, savePresetFromSelection } from '../editor/presets';
import { DEFAULT_KEYMAP, shortcutLabel } from '../input/keymap';
import { IS_MAC } from '../input/platform';
import { levelPresetThumbnail, presetThumbnail, THUMB_HEIGHT, THUMB_WIDTH } from '../render/thumbnail';
import { getTheme } from '../themes';
import { startLevelPresetDrag, startPresetDrag } from '../view/presetDrag';
import type { CanvasView } from '../view/canvasView';
import { InlineName } from './InlineName';
import { useSubscribe } from './useSubscribe';

interface Card {
  preset: { id: string; name: string };
  /** Drawn when the card is, and then kept. */
  picture: () => string;
  drag: (down: PointerEvent) => void;
}

/** Opens and closes the drawer; it counts the presets of the place it is in. */
export function PresetsToggle(props: { editor: Editor; prefs: PrefsStore; class: string }) {
  const { editor, prefs } = props;
  useSubscribe(editor);
  useSubscribe(prefs);
  const open = prefs.get().presetsOpen;
  const { presets, levelPresets } = editor.displayDoc;
  const count = editor.levelRoomId === null ? presets.length : levelPresets.length;
  return (
    <button
      type="button"
      class={`${props.class} ${open ? 'on' : ''}`}
      data-testid="presets-toggle"
      aria-pressed={open}
      title={open ? 'Hide presets' : 'Show presets'}
      onClick={() => prefs.set({ presetsOpen: !open })}
    >
      Presets{count ? ` (${count})` : ''}
    </button>
  );
}

/**
 * The presets drawer: a strip of saved rooms and groups above the sheet
 * tabs, or of saved pieces of levels while a level is open. Drag a card onto
 * the map, or into the level, to place a copy. Double-click a name to rename
 * it. Import and export share a library, with both kinds, between projects.
 */
export function PresetsDrawer(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(presetNaming);
  const [query, setQuery] = useState('');
  const doc = editor.displayDoc;
  const theme = getTheme(doc.settings.themeId);
  const q = query.trim().toLowerCase();
  const inLevel = editor.levelRoomId !== null;
  const cards: Card[] = inLevel
    ? doc.levelPresets.map((p) => ({ preset: p, picture: () => levelPresetThumbnail(p, theme, doc.settings), drag: (e) => startLevelPresetDrag(view!, p, e) }))
    : doc.presets.map((p) => ({ preset: p, picture: () => presetThumbnail(p, theme), drag: (e) => startPresetDrag(view!, p, e) }));
  const shown = q ? cards.filter((c) => c.preset.name.toLowerCase().includes(q)) : cards;
  const save = shortcutLabel(DEFAULT_KEYMAP, 'preset.save', IS_MAC);
  const naming = presetNaming.get();
  const canSave = inLevel ? editor.elementSelection.size > 0 : [...editor.selection].some((id) => editor.index.room(id) || editor.index.isItem(id));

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
          title={`Save the selection as a preset (${save})`}
          onClick={() => (inLevel ? saveLevelPreset(editor) : savePresetFromSelection(editor))}
        >
          Save selection
        </button>
        <button type="button" data-testid="presets-import" title="Add the presets from a library file" onClick={() => importLibrary(editor)}>
          Import…
        </button>
        <button type="button" data-testid="presets-export" disabled={doc.presets.length + doc.levelPresets.length === 0} title="Save every preset, of rooms and of levels, as a library file" onClick={() => exportLibrary(editor)}>
          Export…
        </button>
      </header>
      <div class="preset-strip">
        {cards.length === 0 && (
          <p class="presets-empty">
            {inLevel ? `Select pieces of the level and press ${save} to save them as a preset, then drag it into any level.` : `Select rooms and press ${save} to save them as a preset, then drag it onto the map.`}
          </p>
        )}
        {cards.length > 0 && shown.length === 0 && <p class="presets-empty">No presets match “{query}”.</p>}
        {shown.map(({ preset: p, picture, drag }) => (
          <div
            key={p.id}
            class="preset-card"
            data-testid="preset-card"
            data-name={p.name}
            title={`${p.name}: drag ${inLevel ? 'into the level' : 'onto the map'} to place a copy`}
            onPointerDown={(e) => {
              if (e.button !== 0 || (e.target as HTMLElement).closest('input, button') || !view) return;
              e.preventDefault();
              drag(e);
            }}
          >
            <img src={picture()} width={THUMB_WIDTH} height={THUMB_HEIGHT} alt="" draggable={false} />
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
