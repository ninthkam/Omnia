import { useEffect, useRef, useState } from 'preact/hooks';
import type { PrefsStore } from '../editor/prefs';
import { IS_MAC } from '../input/platform';
import type { WheelMode } from '../input/wheel';
import { Row, Segmented, Toggle } from './fields';
import { useSubscribe } from './useSubscribe';

/**
 * App settings: preferences for this computer, kept in this browser and
 * never saved in a world file. The map's own settings stay in the inspector.
 */
export function SettingsDialog(props: { prefs: PrefsStore; onClose: () => void }) {
  const { prefs } = props;
  useSubscribe(prefs);
  const p = prefs.get();
  const ref = useRef<HTMLDialogElement>(null);
  const [tourReset, setTourReset] = useState(false);
  const mod = IS_MAC ? '⌘' : 'Ctrl';

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      class="settings"
      data-testid="settings"
      aria-labelledby="settings-title"
      onCancel={(e) => {
        e.preventDefault();
        props.onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) props.onClose();
      }}
    >
      <header>
        <h2 id="settings-title">Settings</h2>
        <button type="button" class="icon-btn" aria-label="Close" data-testid="settings-close" onClick={props.onClose}>
          ×
        </button>
      </header>
      <p class="settings-note">For this computer only. Map settings live in the inspector (click an empty part of the map).</p>
      <div class="settings-body">
        <h3>Input</h3>
        <Row label="Scroll" hint="Pinch always zooms. Auto: trackpad scroll pans, a mouse wheel zooms.">
          <Segmented<WheelMode>
            testId="wheel-mode"
            value={p.wheelMode}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'pan', label: 'Pan' },
              { value: 'zoom', label: 'Zoom' },
            ]}
            onChange={(v) => prefs.set({ wheelMode: v })}
          />
        </Row>
        <p class="hint">Pinch zooms. Space+drag or middle-drag pans. {mod}+scroll zooms.</p>

        <h3>Map view</h3>
        <Row label="Show the minimap">
          <Toggle testId="settings-minimap" checked={p.minimap} onChange={(v) => prefs.set({ minimap: v })} />
        </Row>
        <Row label="Show levels" hint="The ground and platforms inside each room, on the world map">
          <Toggle testId="settings-levels" checked={p.showLevels} onChange={(v) => prefs.set({ showLevels: v })} />
        </Row>
        <Row label="Show markup in levels" hint="Jump arcs, routes, callouts, wires, trigger areas and camera zones">
          <Toggle testId="settings-markup" checked={p.showMarkup} onChange={(v) => prefs.set({ showMarkup: v })} />
        </Row>
        <Row label="Show trace photos in levels" hint="Photos of sketches to draw over">
          <Toggle testId="settings-photos" checked={p.showPhotos} onChange={(v) => prefs.set({ showPhotos: v })} />
        </Row>
        <Row label="Show neighbouring levels" hint="Round an open level: the levels its doors lead to">
          <Toggle testId="settings-neighbours" checked={p.showNeighbours} onChange={(v) => prefs.set({ showNeighbours: v })} />
        </Row>
        <Row label="Show every tether" hint="Off: only the tethers of selected doors and icons">
          <Toggle testId="settings-tethers" checked={p.showTethers} onChange={(v) => prefs.set({ showTethers: v })} />
        </Row>

        <h3>Starting Omnia</h3>
        <Row label="Play the splash animation" hint="Off: the start menu appears straight away">
          <Toggle testId="settings-splash" checked={p.splash} onChange={(v) => prefs.set({ splash: v })} />
        </Row>
        <Row label="Tour of Omnia">
          <button
            type="button"
            class="btn"
            data-testid="settings-tour-reset"
            disabled={!p.tourSeen}
            onClick={() => {
              prefs.set({ tourSeen: false });
              setTourReset(true);
            }}
          >
            Show it again
          </button>
        </Row>
        {tourReset && <p class="hint">The tour will open the next time you go to the map.</p>}
      </div>
    </dialog>
  );
}
