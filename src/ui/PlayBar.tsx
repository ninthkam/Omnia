import { PLAY_HINTS } from '../input/playControls';
import type { PrefsStore } from '../editor/prefs';
import { DEFAULT_KEYMAP, shortcutLabel } from '../input/keymap';
import { IS_MAC } from '../input/platform';
import type { CanvasView } from '../view/canvasView';
import { CharacterToggle } from './CharacterPanel';
import { useSubscribe } from './useSubscribe';

/** Over a level while it is played: which one, the controls, the character's settings, and Stop. */
export function PlayBar(props: { view: CanvasView; prefs: PrefsStore }) {
  const { play } = props.view;
  useSubscribe(play);
  useSubscribe(props.prefs);
  return (
    <header class="play-bar" data-testid="play-bar" role="group" aria-label="Playing">
      <button type="button" class="btn primary" data-testid="play-stop" title="Back to editing (Esc)" onClick={() => play.stop()}>
        ■ Stop
      </button>
      <strong>{play.roomName || 'Unnamed room'}</strong>
      <span class="play-hints" data-testid="play-hints">
        {PLAY_HINTS.filter((h) => !h.needs || play.session?.uses[h.needs]).map((h) => (
          <span key={h.label}>
            <kbd>{play.usingPad ? h.pad : h.keys}</kbd> {h.label}
          </span>
        ))}
        <span class="muted">Click to start from another spot</span>
      </span>
      <CharacterToggle view={props.view} open={props.prefs.get().characterInPlay} shortcut={shortcutLabel(DEFAULT_KEYMAP, 'view.character', IS_MAC)} />
    </header>
  );
}

/** Shown when the window lost the keyboard while playing. */
export function PlayPaused(props: { view: CanvasView }) {
  useSubscribe(props.view.play);
  if (!props.view.play.paused) return null;
  return (
    <div class="play-paused" data-testid="play-paused">
      <strong>Paused</strong>
      <span>Click, or press a key, to carry on</span>
    </div>
  );
}
