import { ERASER_SIZES, type Editor } from '../editor/editor';
import type { CanvasView } from '../view/canvasView';
import { useSubscribe } from './useSubscribe';

/** While the Eraser is active with Freehand on: how wide the round brush is. */
export function EraserToolBar(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(view);
  if (view?.toolId !== 'eraser' || !editor.freehand) return null;
  return (
    <div class="tool-options" data-testid="eraser-toolbar" role="group" aria-label="Eraser">
      <label class="tool-range">
        <span class="muted">Eraser size</span>
        <input
          type="range"
          data-testid="eraser-size"
          min={ERASER_SIZES.min}
          max={ERASER_SIZES.max}
          step={0.5}
          value={editor.eraserSize}
          onInput={(e) => (editor.eraserSize = Number(e.currentTarget.value))}
          onChange={() => view.canvas.focus()}
        />
        <output>{editor.eraserSize} {editor.eraserSize === 1 ? 'tile' : 'tiles'}</output>
      </label>
    </div>
  );
}
