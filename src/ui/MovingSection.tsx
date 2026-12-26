import type { ComponentChildren } from 'preact';
import { updateMoving } from '../commands/levels';
import type { Editor } from '../editor/editor';
import { deletePoints } from '../editor/levelActions';
import { tileSize } from '../model/levels';
import { bodyBox, hasPath, isDrone, isLaunchPad, isMover, isMoving, isRoller, isTrapDoor, MOVING_KINDS, MOVING_LABELS, resizeMoving, speedOf, TRAVEL_SPEED, withSpeed } from '../model/moving';
import { withoutPoints } from '../model/points';
import type { LevelElement, MovingElement } from '../model/types';
import type { CanvasView } from '../view/canvasView';
import { NumberField, Row, Section } from './fields';
import { useSubscribe } from './useSubscribe';

const round2 = (v: number) => Math.round(v * 100) / 100;

/** A few choices side by side; `value` is null when several are selected. */
export function Choice<T extends string>(props: { label: string; testId: string; value: T | null; options: readonly (readonly [T, string])[]; onPick: (v: T) => void }): ComponentChildren {
  return (
    <div class="segmented" role="radiogroup" aria-label={props.label} data-testid={props.testId}>
      {props.options.map(([v, text]) => (
        <button type="button" role="radio" aria-checked={props.value === v} class={props.value === v ? 'on' : ''} data-testid={`${props.testId}-${v}`} onClick={() => props.onPick(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

const BODIES = [['platform', 'Platform'], ['block', 'Block']] as const;

/** While the Moving things tool is active: which one it draws (keys 1 to 4). */
export function MovingToolBar(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(view);
  if (view?.toolId !== 'moving') return null;
  return (
    <div class="tool-options" data-testid="moving-toolbar" role="group" aria-label="Moving things">
      {MOVING_KINDS.map((k, i) => (
        <button
          type="button"
          aria-pressed={editor.movingKind === k}
          class={`ground-kind ${editor.movingKind === k ? 'on' : ''}`}
          data-testid={`moving-${k}`}
          title={`${MOVING_LABELS[k]} (${i + 1})`}
          onClick={() => {
            editor.movingKind = k;
            view.canvas.focus();
          }}
        >
          <kbd>{i + 1}</kbd> {MOVING_LABELS[k]}
        </button>
      ))}
      {editor.movingKind === 'mover' && (
        <Choice
          label="Mover"
          testId="mover-draws"
          value={editor.moverBody}
          options={BODIES}
          onPick={(v) => {
            editor.moverBody = v;
            view.canvas.focus();
          }}
        />
      )}
    </div>
  );
}

/** The selected moving things: their size, and how they go. */
export function MovingSection(props: { editor: Editor; roomId: string; selected: readonly LevelElement[] }) {
  const { editor, roomId } = props;
  const things = props.selected.filter(isMoving);
  if (things.length === 0) return null;
  const ids = new Set(things.map((e) => e.id));
  const tile = tileSize(editor.displayDoc.settings);
  const change = (label: string, fn: (e: MovingElement) => MovingElement) => editor.dispatch(updateMoving(editor.doc, editor.activeSheetId, roomId, ids, fn, label));
  /** What all of a list share, or null. */
  const shared = <E, T>(list: readonly E[], of: (e: E) => T): T | null => (list.length > 0 && list.every((e) => of(e) === of(list[0]!)) ? of(list[0]!) : null);
  const movers = things.filter(isMover);
  const drones = things.filter(isDrone);
  const loopers = [...movers, ...drones];
  const doors = things.filter(isTrapDoor);
  const travellers = things.filter(hasPath);
  const blocks = movers.filter((e) => e.height > 0);
  const kind = shared(things, (e) => e.type);
  const width = shared(things, (e) => bodyBox(e).width);
  const height = shared(blocks, (e) => e.height);
  const single = things.length === 1 && props.selected.length === 1 ? things[0]! : null;
  const points = editor.pointSelection;
  return (
    <>
      <Section title={kind ? `${MOVING_LABELS[kind]}${things.length > 1 ? ` (${things.length})` : ''}` : `Moving things (${things.length})`}>
        {movers.length > 0 && (
          <Row label="Moves a">
            <Choice
              label="Moves a"
              testId="mover-body"
              value={shared(movers, (e) => (e.height > 0 ? 'block' : 'platform'))}
              options={BODIES}
              onPick={(v) => change('Change mover', (e) => (!isMover(e) || e.height > 0 === (v === 'block') ? e : resizeMoving(e, { ...bodyBox(e), height: v === 'block' ? tile : 0 })))}
            />
          </Row>
        )}
        <Row label={kind === 'roller' || kind === 'drone' ? 'Size' : 'Width'}>
          <NumberField
            testId="moving-width"
            value={width === null ? null : round2(width / tile)}
            min={0.25}
            max={256}
            suffix="tiles"
            onCommit={(v) => v && change('Resize', (e) => (bodyBox(e).width === v * tile ? e : resizeMoving(e, isRoller(e) || isDrone(e) ? centred(e, v * tile) : { ...bodyBox(e), width: v * tile })))}
          />
        </Row>
        {blocks.length > 0 && (
          <Row label="Height">
            <NumberField
              testId="moving-height"
              value={height === null ? null : round2(height / tile)}
              min={0.25}
              max={256}
              suffix="tiles"
              onCommit={(v) => v && change('Resize', (e) => (isMover(e) && e.height > 0 && e.height !== v * tile ? resizeMoving(e, { ...bodyBox(e), height: v * tile }) : e))}
            />
          </Row>
        )}
        {loopers.length > 0 && (
          <Row label="Goes">
            <Choice
              label="Goes"
              testId="mover-goes"
              value={shared(loopers, (e) => (e.loop === true ? 'loop' : 'back'))}
              options={[['back', 'Back and forth'], ['loop', 'In a loop']] as const}
              onPick={(v) =>
                change('Change path', (e) => {
                  if (!(isMover(e) || isDrone(e)) || (e.loop === true) === (v === 'loop')) return e;
                  const { loop: _, ...rest } = e;
                  return (v === 'loop' ? { ...rest, loop: true } : rest) as MovingElement;
                })
              }
            />
          </Row>
        )}
        {travellers.length > 0 && (
          <Row label="Speed" hint="How fast it goes while you play.">
            <NumberField testId="moving-speed" value={shared(travellers, speedOf)} min={TRAVEL_SPEED.min} max={TRAVEL_SPEED.max} step={TRAVEL_SPEED.step} suffix="tiles/s" onCommit={(v) => v !== null && change('Change speed', (e) => withSpeed(e, v))} />
          </Row>
        )}
        {loopers.some((e) => e.loop === true && e.path.length < 3) && <p class="hint">A loop needs three stops. Until then it goes back and forth.</p>}
        {doors.length > 0 && (
          <Row label="Hinge">
            <Choice
              label="Hinge"
              testId="trap-hinge"
              value={shared(doors, (e) => (e.hinge === 'right' ? 'right' : 'left'))}
              options={[['left', 'Left'], ['right', 'Right']] as const}
              onPick={(v) => change('Change hinge', (e) => (isTrapDoor(e) && (e.hinge === 'right') !== (v === 'right') ? { ...e, hinge: v } : e))}
            />
          </Row>
        )}
        {single && isLaunchPad(single) && <p class="hint">Drag the point at the end of the arrow to aim it.</p>}
      </Section>
      {single && hasPath(single) && (
        <Section title={`Path (${single.path.length} ${single.path.length === 1 ? 'stop' : 'stops'})`}>
          {points.size > 0 && (
            <div class="button-row">
              <button type="button" class="btn danger" data-testid="stops-delete" disabled={withoutPoints(single, points) === null} onClick={() => deletePoints(editor)}>
                Delete {points.size === 1 ? 'stop' : `${points.size} stops`}
              </button>
            </div>
          )}
          <p class="hint" data-testid="path-hint">
            Drag a square point to move one stop, or a small dot to add one. Click a stop (Shift+click for more), then press Delete to remove it. Drag anywhere else on it to move the whole thing.
          </p>
        </Section>
      )}
    </>
  );
}

/** The box of a ball or drone grown or shrunk about its middle, so its route stays put. */
function centred(e: MovingElement, size: number) {
  const b = bodyBox(e);
  return { x: b.x + (b.width - size) / 2, y: b.y + (b.height - size) / 2, width: size, height: size };
}
