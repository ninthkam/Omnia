import { useEffect, useRef, useState } from 'preact/hooks';
import type { Editor } from '../editor/editor';
import type { PrefsStore } from '../editor/prefs';
import { LATEST_WHATS_NEW } from '../tutorial/whatsNew';
import { CanvasView } from '../view/canvasView';
import { Inspector } from './Inspector';
import { RegionsPanel } from './RegionsPanel';
import { StatusBar } from './StatusBar';
import { Toolbar } from './Toolbar';
import { WhatsNew } from './WhatsNew';

export function App(props: { editor: Editor; prefs: PrefsStore; onView: (v: CanvasView | null) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<CanvasView | null>(null);
  // The latest "What's new" opens by itself once, then from the toolbar.
  const [whatsNew, setWhatsNew] = useState(props.prefs.get().whatsNewSeen !== LATEST_WHATS_NEW.id);
  const closeWhatsNew = () => {
    setWhatsNew(false);
    props.prefs.set({ whatsNewSeen: LATEST_WHATS_NEW.id });
    view?.canvas.focus();
  };

  useEffect(() => {
    const v = new CanvasView(canvasRef.current!, props.editor, props.prefs);
    setView(v);
    props.onView(v);
    return () => {
      v.destroy();
      props.onView(null);
    };
  }, []);

  return (
    <div class="app">
      <Toolbar editor={props.editor} view={view} onWhatsNew={() => setWhatsNew(true)} />
      <RegionsPanel editor={props.editor} />
      <main class="stage">
        <canvas ref={canvasRef} class="map-canvas" tabIndex={0} aria-label="Map canvas" data-testid="canvas" />
      </main>
      <Inspector editor={props.editor} prefs={props.prefs} view={view} />
      <StatusBar editor={props.editor} view={view} />
      {whatsNew && <WhatsNew entry={LATEST_WHATS_NEW} onClose={closeWhatsNew} />}
    </div>
  );
}
