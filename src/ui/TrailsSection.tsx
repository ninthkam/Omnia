import type { CanvasView } from '../view/canvasView';
import { Section } from './fields';

/** The lines of the last go, while there are any: in the open level if it is given, or else on the map. */
export function TrailsSection(props: { view: CanvasView | null; roomId?: string }) {
  const { view, roomId } = props;
  const trails = view?.play.trails;
  if (!view || !trails || (roomId !== undefined && !trails.rooms.has(roomId))) return null;
  const { size } = trails.rooms;
  const inOthers = roomId !== undefined && size > 1;
  return (
    <Section title="Run trails">
      <p class="hint" data-testid="level-trails">
        The lines show where you went when you last played, the newest the clearest. A cross is where you died. They are not saved.
        {inOthers && ` You were in ${size} rooms: the map shows the whole way.`}
        {!view.showsMarkup() && ' They are hidden now (H shows them).'}
      </p>
      <div class="button-row">
        <button type="button" class="btn" data-testid="level-trails-clear" onClick={() => view.play.clearTrails()}>
          Clear (X)
        </button>
      </div>
    </Section>
  );
}
