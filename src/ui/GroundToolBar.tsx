import { ITEM_KINDS, ICON_LABELS } from '../commands/items';
import type { Editor } from '../editor/editor';
import { GROUND_KINDS, GROUND_LABELS, PLATFORM_KINDS, type GroundKind } from '../model/surfaces';
import { getTheme } from '../themes';
import type { CanvasView } from '../view/canvasView';
import { IconGlyph } from './IconGlyph';
import { useSubscribe } from './useSubscribe';

/** A dot in the colour a type of ground is drawn in (none for solid, which takes the room's). */
export function GroundSwatch(props: { editor: Editor; kind: GroundKind }) {
  const { editor, kind } = props;
  const { surfaces } = getTheme(editor.displayDoc.settings.themeId).level;
  return <span class="swatch-sm" style={{ background: kind === 'solid' ? 'var(--muted)' : surfaces[kind].color }} />;
}

/** While the Ground or Platform tool is active: what it draws with (keys 1 to 7). */
export function GroundToolBar(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(view);
  if (view?.toolId !== 'block' && view?.toolId !== 'platform') return null;
  const platform = view.toolId === 'platform';
  const now = platform && !PLATFORM_KINDS.includes(editor.ground) ? 'solid' : editor.ground;
  return (
    <div class="tool-options" data-testid="ground-toolbar" role="radiogroup" aria-label="Ground type">
      <span class="muted">{platform ? 'Platform' : 'Ground'}</span>
      {GROUND_KINDS.map((k, i) =>
        platform && !PLATFORM_KINDS.includes(k) ? null : (
          <button
            type="button"
            role="radio"
            aria-checked={now === k}
            class={`ground-kind ${now === k ? 'on' : ''}`}
            data-testid={`ground-${k}`}
            title={`${GROUND_LABELS[k]} (${i + 1})`}
            onClick={() => {
              editor.ground = k;
              view.canvas.focus();
            }}
          >
            <kbd>{i + 1}</kbd> <GroundSwatch editor={editor} kind={k} /> {GROUND_LABELS[k]}
          </button>
        ),
      )}
    </div>
  );
}

/** While the Item tool is active in a level: which item it places. */
export function LevelItemToolBar(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(view);
  if (view?.toolId !== 'item') return null;
  return (
    <div class="tool-options icon-options" data-testid="item-toolbar" role="radiogroup" aria-label="Item">
      <span class="muted">Item</span>
      {ITEM_KINDS.map((k) => (
        <button
          type="button"
          role="radio"
          aria-checked={editor.itemKind === k}
          class={editor.itemKind === k ? 'on' : ''}
          data-testid={`item-kind-${k}`}
          title={ICON_LABELS[k]}
          aria-label={ICON_LABELS[k]}
          onClick={() => {
            editor.itemKind = k;
            view.canvas.focus();
          }}
        >
          <IconGlyph kind={k} size={16} />
        </button>
      ))}
      <span class="muted icon-current">{ICON_LABELS[editor.itemKind]}</span>
    </div>
  );
}
