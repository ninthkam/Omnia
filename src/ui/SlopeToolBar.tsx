import type { Editor } from '../editor/editor';
import type { CanvasView } from '../view/canvasView';
import { useSubscribe } from './useSubscribe';

/** While the Slope tool is active: whether it draws floors or ceilings (F switches). */
export function SlopeToolBar(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(view);
  if (view?.toolId !== 'slope') return null;
  return (
    <div class="tool-options" data-testid="slope-toolbar" role="radiogroup" aria-label="Slope">
      <span class="muted">Slope</span>
      {[false, true].map((ceiling) => (
        <button
          type="button"
          role="radio"
          aria-checked={editor.slopeCeiling === ceiling}
          class={editor.slopeCeiling === ceiling ? 'on' : ''}
          data-testid={ceiling ? 'slope-ceiling' : 'slope-floor'}
          title={ceiling ? 'Solid above the line' : 'Solid under the line'}
          onClick={() => (editor.slopeCeiling = ceiling)}
        >
          {ceiling ? 'Ceiling' : 'Floor'}
        </button>
      ))}
      <kbd>F</kbd>
    </div>
  );
}
