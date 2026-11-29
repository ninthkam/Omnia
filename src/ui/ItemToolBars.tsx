import { ICON_KINDS, ICON_LABELS } from '../commands/items';
import type { Editor } from '../editor/editor';
import type { CanvasView } from '../view/canvasView';
import { IconGlyph } from './IconGlyph';
import { useSubscribe } from './useSubscribe';

/** While the Icon tool is active: which icon it places. */
export function IconToolBar(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(view);
  if (view?.toolId !== 'icon') return null;
  return (
    <div class="tool-options icon-options" data-testid="icon-toolbar" role="radiogroup" aria-label="Icon">
      <span class="muted">Icon</span>
      {ICON_KINDS.map((k) => (
        <button
          type="button"
          role="radio"
          aria-checked={editor.iconKind === k}
          class={editor.iconKind === k ? 'on' : ''}
          data-testid={`icon-kind-${k}`}
          title={ICON_LABELS[k]}
          aria-label={ICON_LABELS[k]}
          onClick={() => (editor.iconKind = k)}
        >
          <IconGlyph kind={k} size={16} />
        </button>
      ))}
      <span class="muted icon-current">{ICON_LABELS[editor.iconKind]}</span>
    </div>
  );
}

/** While the Text tool is active: whether a click makes a label or a sticky note. */
export function TextToolBar(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(view);
  if (view?.toolId !== 'text') return null;
  const opts = [
    { value: 'label', label: 'Label', hint: 'Free text on the map, such as an area name' },
    { value: 'sticky', label: 'Sticky note', hint: 'A card for design notes' },
  ] as const;
  return (
    <div class="tool-options" data-testid="text-toolbar" role="radiogroup" aria-label="Text">
      <span class="muted">Text</span>
      {opts.map((o) => (
        <button
          type="button"
          role="radio"
          aria-checked={editor.noteKind === o.value}
          class={editor.noteKind === o.value ? 'on' : ''}
          data-testid={`note-kind-${o.value}`}
          title={o.hint}
          onClick={() => (editor.noteKind = o.value)}
        >
          {o.label}
        </button>
      ))}
      <span class="muted hint-inline">Click to type · Enter to finish</span>
    </div>
  );
}
