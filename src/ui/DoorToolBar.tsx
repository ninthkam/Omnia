import { DOOR_TYPE_LABELS, DOOR_TYPES } from '../commands/doors';
import type { Editor } from '../editor/editor';
import type { CanvasView } from '../view/canvasView';
import { useSubscribe } from './useSubscribe';

/** While the Door tool is active: which type of door it places (keys 1–6). */
export function DoorToolBar(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(view);
  if (view?.toolId !== 'door') return null;
  return (
    <div class="tool-options" data-testid="door-toolbar" role="radiogroup" aria-label="Door type">
      <span class="muted">Door</span>
      {DOOR_TYPES.map((t, i) => (
        <button
          type="button"
          role="radio"
          aria-checked={editor.doorType === t}
          class={editor.doorType === t ? 'on' : ''}
          data-testid={`door-type-${t}`}
          title={`${DOOR_TYPE_LABELS[t]} (${i + 1})`}
          onClick={() => (editor.doorType = t)}
        >
          <kbd>{i + 1}</kbd> {DOOR_TYPE_LABELS[t]}
        </button>
      ))}
    </div>
  );
}
