import { updateObstacles } from '../commands/levels';
import type { Editor } from '../editor/editor';
import { tileSize } from '../model/levels';
import { isMine, isStillObstacle, isWind, OBSTACLE_KINDS, OBSTACLE_LABELS, WIND_SPEED, windSpeed, windWay, withMineSize, withToggle, withWind, type ObstacleKind } from '../model/obstacles';
import type { LevelElement, MineElement, Side, WindElement } from '../model/types';
import type { CanvasView } from '../view/canvasView';
import { NumberField, Row, Section } from './fields';
import { Choice } from './MovingSection';
import { useSubscribe } from './useSubscribe';

const MINES = [['mine', 'Always deadly'], ['toggle', 'Arms when touched']] as const;
const WAYS: readonly (readonly [Side, string])[] = [['n', 'Up'], ['s', 'Down'], ['w', 'Left'], ['e', 'Right']];

const HOW: Record<ObstacleKind, string> = {
  mine: 'Click to place it.',
  drone: 'Drag from where it starts to where it goes.',
  wind: 'Drag a box.',
};

/** While the Obstacles tool is active: which one it draws (keys 1 to 3), and what kind. */
export function ObstacleToolBar(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(view);
  if (view?.toolId !== 'obstacle') return null;
  const { obstacleKind } = editor;
  return (
    <div class="tool-options" data-testid="obstacle-toolbar" role="group" aria-label="Obstacles">
      {OBSTACLE_KINDS.map((k, i) => (
        <button
          type="button"
          aria-pressed={obstacleKind === k}
          class={`ground-kind ${obstacleKind === k ? 'on' : ''}`}
          data-testid={`obstacle-${k}`}
          title={`${OBSTACLE_LABELS[k]} (${i + 1})`}
          onClick={() => {
            editor.obstacleKind = k;
            view.canvas.focus();
          }}
        >
          <kbd>{i + 1}</kbd> {OBSTACLE_LABELS[k]}
        </button>
      ))}
      {obstacleKind === 'mine' && (
        <Choice
          label="Mine"
          testId="mine-draws"
          value={editor.mineToggle ? 'toggle' : 'mine'}
          options={MINES}
          onPick={(v) => {
            editor.mineToggle = v === 'toggle';
            view.canvas.focus();
          }}
        />
      )}
      {obstacleKind === 'wind' && (
        <Choice<Side>
          label="Wind blows"
          testId="wind-draws"
          value={editor.windWay}
          options={WAYS}
          onPick={(v) => {
            editor.windWay = v;
            view.canvas.focus();
          }}
        />
      )}
      <span class="muted">{HOW[obstacleKind]}</span>
    </div>
  );
}

/** What all of a list share, or null. */
function shared<E, T>(list: readonly E[], of: (e: E) => T): T | null {
  return list.length > 0 && list.every((e) => of(e) === of(list[0]!)) ? of(list[0]!) : null;
}

/** The selected mines and wind. Patrol drones are with the moving things, as they have a path. */
export function ObstacleSection(props: { editor: Editor; roomId: string; selected: readonly LevelElement[] }) {
  const { editor, roomId, selected } = props;
  const all = selected.filter(isStillObstacle);
  if (all.length === 0) return null;
  const mines = all.filter(isMine);
  const winds = all.filter(isWind);
  const ids = new Set(all.map((e) => e.id));
  const tile = tileSize(editor.displayDoc.settings);
  const change = (label: string, fn: (e: MineElement | WindElement) => MineElement | WindElement) => editor.dispatch(updateObstacles(editor.doc, editor.activeSheetId, roomId, ids, fn, label));
  const size = shared(mines, (e) => e.size);
  const toggle = shared(mines, (e) => e.toggle === true);
  const count = (n: number) => (n > 1 ? ` (${n})` : '');
  return (
    <>
      {mines.length > 0 && (
        <Section title={mines.length > 1 ? `Mines${count(mines.length)}` : 'Mine'}>
          <Row label="Kind">
            <Choice label="Kind of mine" testId="mine-kind" value={toggle === null ? null : toggle ? 'toggle' : 'mine'} options={MINES} onPick={(v) => change('Change mine', (e) => (isMine(e) ? withToggle(e, v === 'toggle') : e))} />
          </Row>
          <Row label="Size">
            <NumberField testId="mine-size" value={size === null ? null : Math.round((size / tile) * 100) / 100} min={0.25} max={64} suffix="tiles" onCommit={(v) => v && change('Resize', (e) => (isMine(e) ? withMineSize(e, v * tile) : e))} />
          </Row>
          {toggle && <p class="hint">Safe until the player has touched it and moved off. From then on it is deadly.</p>}
        </Section>
      )}
      {winds.length > 0 && (
        <Section title={`Wind${count(winds.length)}`}>
          <Row label="Blows">
            <Choice<Side> label="Wind blows" testId="wind-way" value={shared(winds, windWay)} options={WAYS} onPick={(way) => change('Change wind', (e) => (isWind(e) ? withWind(e, { way }) : e))} />
          </Row>
          <Row label="Strength" hint="How fast the air moves. More lines mean a stronger wind.">
            <NumberField testId="wind-speed" value={shared(winds, windSpeed)} min={WIND_SPEED.min} max={WIND_SPEED.max} step={WIND_SPEED.step} suffix="tiles/s" onCommit={(speed) => speed !== null && change('Change wind', (e) => (isWind(e) ? withWind(e, { speed }) : e))} />
          </Row>
          <p class="hint">It pushes much more in the air than on the ground, and a heavy character less.</p>
        </Section>
      )}
    </>
  );
}
