import { useEffect, useRef, useState } from 'preact/hooks';
import type { Editor } from '../editor/editor';
import type { PrefsStore } from '../editor/prefs';
import type { ProjectSession } from '../editor/projectSession';
import { LATEST_WHATS_NEW, unseenWhatsNew } from '../tutorial/whatsNew';
import { CanvasView } from '../view/canvasView';
import { Inspector } from './Inspector';
import { LogicToolBar } from './LogicSection';
import { CameraToolBar } from './ZoneSection';
import { MarkupToolBar } from './MarkupSection';
import { MovingToolBar } from './MovingSection';
import { ObstacleToolBar } from './ObstacleSection';
import { LevelBar } from './LevelBar';
import { CharacterPanel } from './CharacterPanel';
import { PlayBar, PlayPaused } from './PlayBar';
import { GroundToolBar, LevelItemToolBar } from './GroundToolBar';
import { EraserToolBar } from './EraserToolBar';
import { SlopeToolBar } from './SlopeToolBar';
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
import { Toolbar, type HelpChoice } from './Toolbar';
import { useLevelRoom } from './useLevelRoom';
import { useSubscribe } from './useSubscribe';
import { Tour, WhatsNew } from './WhatsNew';
import { StartScreen, startScreen } from './StartScreen';

export function App(props: {
  editor: Editor;
  prefs: PrefsStore;
  session: ProjectSession;
  presence?: TabPresence;
  /** When the autosaved world was last saved (shown on the start menu). */
  lastEdited?: number | null;
  onView: (v: CanvasView | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useSubscribe(props.prefs);
  const { leftPanel, rightPanel: inspectorOpen, presetsOpen, characterInLevel, characterInPlay } = props.prefs.get();
  // While a level is open, everything that acts on the map is put away.
  const levelRoom = useLevelRoom(props.editor);
  const showLeft = leftPanel && levelRoom === null;
  const [view, setView] = useState<CanvasView | null>(null);
  // While a level is played, everything for editing is put away.
  useSubscribe(view?.play ?? null);
  const playing = view !== null && view.play.active;
  // In a level, the character panel takes the place of the inspector.
  const characterOpen = levelRoom !== null && (playing ? characterInPlay : characterInLevel);
  const rightPanel = characterOpen || (inspectorOpen && !playing);
  // Each time Omnia opens, the start screen (splash, then menu) comes first
  // (tests turn it off). The tour opens by itself the first time the map is
  // shown in a browser, and What's new the first time after each new build
  // step; both are also in the ? menu.
  const [popup, setPopup] = useState<HelpChoice | null>(null);
  const firstRun = () => {
    const { tourSeen, whatsNewSeen } = props.prefs.get();
    if (!tourSeen) setPopup('tour');
    else if (unseenWhatsNew(whatsNewSeen).length > 0) setPopup('whatsNew');
  };
  useEffect(() => {
    if ((window as unknown as { __omniaNoSplash?: boolean }).__omniaNoSplash) firstRun();
    else startScreen.start(props.prefs.get().splash);
  }, []);
  const closePopup = () => {
    if (popup === 'tour' || popup === 'shortcuts') {
      // Someone new to Omnia has nothing to catch up on.
      const { tourSeen } = props.prefs.get();
      props.prefs.set(tourSeen ? { tourSeen } : { tourSeen: true, whatsNewSeen: LATEST_WHATS_NEW.id });
    }
    if (popup === 'whatsNew') props.prefs.set({ whatsNewSeen: LATEST_WHATS_NEW.id });
    setPopup(null);
    if (startScreen.open) document.querySelector<HTMLButtonElement>('[data-testid=start-menu] button')?.focus();
    else view?.canvas.focus();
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
    <div class={`app ${showLeft || playing ? '' : 'no-left'} ${rightPanel ? '' : 'no-right'} ${playing ? 'playing' : ''}`}>
      {playing && <PlayBar view={view} prefs={props.prefs} />}
      {!playing && <Toolbar editor={props.editor} view={view} prefs={props.prefs} session={props.session} onHelp={setPopup} />}
      {showLeft && (
        <aside class="side-panel" aria-label="Layers and outliner">
          <LayersPanel editor={props.editor} />
          <Outliner editor={props.editor} view={view} />
        </aside>
      )}
      <main class="stage">
        <canvas ref={canvasRef} class="map-canvas" tabIndex={0} aria-label="Map canvas" data-testid="canvas" />
        {playing ? (
          <PlayPaused view={view} />
        ) : levelRoom === null ? (
          <>
            <DoorToolBar editor={props.editor} view={view} />
            <IconToolBar editor={props.editor} view={view} />
            <TextToolBar editor={props.editor} view={view} />
            <MinimapPanel view={view} prefs={props.prefs} />
          </>
        ) : (
          <>
            <LevelBar editor={props.editor} prefs={props.prefs} view={view} roomId={levelRoom} />
            <GroundToolBar editor={props.editor} view={view} />
            <LevelItemToolBar editor={props.editor} view={view} />
            <MovingToolBar editor={props.editor} view={view} />
            <ObstacleToolBar editor={props.editor} view={view} />
            <MarkupToolBar editor={props.editor} view={view} />
            <LogicToolBar editor={props.editor} view={view} />
            <CameraToolBar editor={props.editor} view={view} />
            <SlopeToolBar editor={props.editor} view={view} />
            <EraserToolBar editor={props.editor} view={view} />
          </>
        )}
        {props.presence && <OtherTabWarning presence={props.presence} />}
        {levelRoom === null && (
          <button
            type="button"
            class="panel-toggle left"
            data-testid="toggle-left"
            title={leftPanel ? 'Hide layers and outliner' : 'Show layers and outliner'}
            onClick={() => props.prefs.set({ leftPanel: !leftPanel })}
          >
            {leftPanel ? '‹' : '›'}
          </button>
        )}
        {!playing && (
          <button
            type="button"
            class="panel-toggle right"
            data-testid="toggle-right"
            title={rightPanel ? 'Hide inspector' : 'Show inspector'}
            onClick={() => props.prefs.set({ rightPanel: !rightPanel, characterInLevel: levelRoom === null && characterInLevel })}
          >
            {rightPanel ? '›' : '‹'}
          </button>
        )}
      </main>
      {!playing && (
        <div class="bottom-bar">
          {presetsOpen && <PresetsDrawer editor={props.editor} view={view} />}
          {levelRoom === null && <SheetTabs editor={props.editor} prefs={props.prefs} />}
        </div>
      )}
      {characterOpen && <CharacterPanel editor={props.editor} view={view} onClose={() => view?.toggleCharacter()} />}
      {rightPanel && !characterOpen && <Inspector editor={props.editor} prefs={props.prefs} view={view} />}
      {!playing && <StatusBar editor={props.editor} view={view} />}
      <ExportDialog editor={props.editor} view={view} />
      <StartScreen
        editor={props.editor}
        session={props.session}
        prefs={props.prefs}
        lastEdited={props.lastEdited ?? null}
        onHelp={setPopup}
        onEnter={() => {
          view?.canvas.focus();
          firstRun();
        }}
      />
      {popup === 'whatsNew' && <WhatsNew seen={props.prefs.get().whatsNewSeen} onClose={closePopup} />}
      {(popup === 'tour' || popup === 'shortcuts') && <Tour start={popup === 'shortcuts' ? 'shortcuts' : undefined} onClose={closePopup} />}
    </div>
  );
}
