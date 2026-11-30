import { useEffect, useRef } from 'preact/hooks';
import type { PrefsStore } from '../editor/prefs';
import type { CanvasView } from '../view/canvasView';
import { Minimap } from '../view/minimap';
import { useSubscribe } from './useSubscribe';

/** The minimap in the bottom-right corner of the map (M shows or hides it). */
export function MinimapPanel(props: { view: CanvasView | null; prefs: PrefsStore }) {
  useSubscribe(props.prefs);
  if (!props.view || !props.prefs.get().minimap) return null;
  return <MinimapCanvas view={props.view} />;
}

function MinimapCanvas(props: { view: CanvasView }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const m = new Minimap(ref.current!, props.view);
    // Test hook (development builds only).
    if (import.meta.env.DEV) (window as unknown as { __minimap?: Minimap }).__minimap = m;
    return () => m.destroy();
  }, [props.view]);
  return <canvas ref={ref} class="minimap" data-testid="minimap" aria-label="Minimap: click or drag to move the view" title="Minimap: click or drag to move the view (M hides it)" />;
}
