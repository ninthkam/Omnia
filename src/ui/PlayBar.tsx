import { PLAY_HINTS } from '../input/playControls';
import type { CanvasView } from '../view/canvasView';
import { useSubscribe } from './useSubscribe';

/** Over a level while it is played: which one, the controls, and Stop. */
export function PlayBar(props: { view: CanvasView }) {
  const { play } = props.view;
  useSubscribe(play);
  return (
    <header class="play-bar" data-testid="play-bar" role="group" aria-label="Playing">
      <button type="button" class="btn primary" data-testid="play-stop" title="Back to editing (Esc)" onClick={() => play.stop()}>
        ■ Stop
      </button>
      <strong>{play.roomName || 'Unnamed room'}</strong>
      <span class="play-hints" data-testid="play-hints">
        {PLAY_HINTS.map((h) => (
          <span key={h.label}>
            <kbd>{play.usingPad ? h.pad : h.keys}</kbd> {h.label}
          </span>
        ))}
        <span class="muted">Click to start from another spot</span>
      </span>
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
