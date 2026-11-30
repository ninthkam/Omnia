import { useEffect, useRef, useState } from 'preact/hooks';
import type { Editor } from '../editor/editor';
import type { PrefsStore } from '../editor/prefs';
import type { ProjectSession } from '../editor/projectSession';
import { LATEST_WHATS_NEW } from '../tutorial/whatsNew';
import { CanvasView } from '../view/canvasView';
import { Inspector } from './Inspector';
import { LayersPanel } from './LayersPanel';
import { Outliner } from './Outliner';
import { StatusBar } from './StatusBar';
import { PresetsDrawer } from './PresetsDrawer';
import { SheetTabs } from './SheetTabs';
import { DoorToolBar } from './DoorToolBar';
import { ExportDialog } from './ExportDialog';
import { MinimapPanel } from './MinimapPanel';
import { OtherTabWarning } from './OtherTabWarning';
import type { TabPresence } from '../storage/tabPresence';
import { IconToolBar, TextToolBar } from './ItemToolBars';
import { Toolbar } from './Toolbar';
import { useSubscribe } from './useSubscribe';
import { WhatsNew } from './WhatsNew';

export function App(props: { editor: Editor; prefs: PrefsStore; session: ProjectSession; presence?: TabPresence; onView: (v: CanvasView | null) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useSubscribe(props.prefs);
  const { leftPanel, rightPanel, presetsOpen } = props.prefs.get();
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
    <div class={`app ${leftPanel ? '' : 'no-left'} ${rightPanel ? '' : 'no-right'}`}>
      <Toolbar editor={props.editor} view={view} prefs={props.prefs} session={props.session} onWhatsNew={() => setWhatsNew(true)} />
      {leftPanel && (
        <aside class="side-panel" aria-label="Layers and outliner">
          <LayersPanel editor={props.editor} />
          <Outliner editor={props.editor} view={view} />
        </aside>
      )}
      <main class="stage">
        <canvas ref={canvasRef} class="map-canvas" tabIndex={0} aria-label="Map canvas" data-testid="canvas" />
        <DoorToolBar editor={props.editor} view={view} />
        <IconToolBar editor={props.editor} view={view} />
        <TextToolBar editor={props.editor} view={view} />
        <MinimapPanel view={view} prefs={props.prefs} />
        {props.presence && <OtherTabWarning presence={props.presence} />}
        <button
          type="button"
          class="panel-toggle left"
          data-testid="toggle-left"
          title={leftPanel ? 'Hide layers and outliner' : 'Show layers and outliner'}
          onClick={() => props.prefs.set({ leftPanel: !leftPanel })}
        >
          {leftPanel ? '‹' : '›'}
        </button>
        <button
          type="button"
          class="panel-toggle right"
          data-testid="toggle-right"
          title={rightPanel ? 'Hide inspector' : 'Show inspector'}
          onClick={() => props.prefs.set({ rightPanel: !rightPanel })}
        >
          {rightPanel ? '›' : '‹'}
        </button>
      </main>
      <div class="bottom-bar">
        {presetsOpen && <PresetsDrawer editor={props.editor} view={view} />}
        <SheetTabs editor={props.editor} prefs={props.prefs} />
      </div>
      {rightPanel && <Inspector editor={props.editor} prefs={props.prefs} view={view} />}
      <StatusBar editor={props.editor} view={view} />
      <ExportDialog editor={props.editor} view={view} />
      {whatsNew && <WhatsNew entry={LATEST_WHATS_NEW} onClose={closeWhatsNew} />}
    </div>
  );
}
