import { updateMarkup } from '../commands/levels';
import type { Editor } from '../editor/editor';
import { deleteBeat, deletePoints, setRounded, setRouteKind } from '../editor/levelActions';
import { tileSize } from '../model/levels';
import { arcText, beatsOf, isArc, isCallout, isMarkup, isRoute, routeKind, ROUTE_KINDS, ROUTE_LABELS } from '../model/markup';
import { withoutPoints } from '../model/points';
import { ABILITIES } from '../model/characters';
import type { ArcElement, Beat, LevelElement, MarkupElement, RouteElement, RouteKind } from '../model/types';
import { getTheme } from '../themes';
import type { CanvasView } from '../view/canvasView';
import { NumberField, Row, Section, TextArea, TextField, Toggle } from './fields';
import { Choice } from './MovingSection';
import { useSubscribe } from './useSubscribe';

const round2 = (v: number) => Math.round(v * 100) / 100;
const KINDS = ROUTE_KINDS.map((k) => [k, ROUTE_LABELS[k]] as const);

/** The line a kind of route is drawn with. */
function RouteSwatch(props: { editor: Editor; kind: RouteKind }) {
  const color = getTheme(props.editor.displayDoc.settings.themeId).level.markup.routes[props.kind];
  const dash = { intended: undefined, secret: '0.1 5', return: '6 4' }[props.kind];
  return (
    <svg width="22" height="8" viewBox="0 0 22 8" aria-hidden="true">
      <path d="M2 4h18" stroke={color} stroke-width="3" stroke-linecap="round" stroke-dasharray={dash} fill="none" />
    </svg>
  );
}

/** While a markup tool is active: what it does, and for the Route tool the kind it draws (keys 1 to 3). */
export function MarkupToolBar(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(view);
  const tool = view?.toolId;
  if (!view || (tool !== 'arc' && tool !== 'route' && tool !== 'callout')) return null;
  return (
    <div class="tool-options" data-testid="markup-toolbar" role="group" aria-label="Markup">
      {tool === 'route' &&
        ROUTE_KINDS.map((k, i) => (
          <button
            type="button"
            aria-pressed={editor.routeKind === k}
            class={`ground-kind ${editor.routeKind === k ? 'on' : ''}`}
            data-testid={`route-${k}`}
            title={`${ROUTE_LABELS[k]} (${i + 1})`}
            onClick={() => {
              editor.routeKind = k;
              view.canvas.focus();
            }}
          >
            <kbd>{i + 1}</kbd> <RouteSwatch editor={editor} kind={k} /> {ROUTE_LABELS[k]}
          </button>
        ))}
      <span class="muted">
        {tool === 'arc' ? 'Drag from take-off to landing' : tool === 'route' ? 'Drag to draw, click a route to add a beat' : 'Press on the spot you mean, drag to where the text goes'}
      </span>
    </div>
  );
}

/** The selected jumps, routes and callouts. */
export function MarkupSection(props: { editor: Editor; view: CanvasView | null; roomId: string; selected: readonly LevelElement[] }) {
  const { editor, view, roomId, selected } = props;
  const marks = selected.filter(isMarkup);
  if (marks.length === 0) return null;
  const change = (label: string, list: readonly MarkupElement[], fn: (e: MarkupElement) => MarkupElement) =>
    editor.dispatch(updateMarkup(editor.doc, editor.activeSheetId, roomId, new Set(list.map((e) => e.id)), fn, label));
  const tile = tileSize(editor.displayDoc.settings);
  const routes = marks.filter(isRoute);
  const callouts = marks.filter(isCallout);
  const single = selected.length === 1 ? marks[0]! : null;
  const kinds = new Set(routes.map(routeKind));
  const sizes = new Set(callouts.map((e) => e.size));
  return (
    <>
      {single && isArc(single) && (
        <Section title="Jump arc">
          <p data-testid="arc-size">{arcText(single, tile)}</p>
          <JumpCheck view={view} arc={single} />
          <p class="hint">Drag either end to move it, or the point at the top to change how it looks. Only the two ends count for the check, not the shape of the line.</p>
        </Section>
      )}

      {routes.length > 0 && (
        <Section title={routes.length === 1 ? 'Route' : `Routes (${routes.length})`}>
          <Row label="Kind">
            <Choice label="Kind of route" testId="route-kind" value={kinds.size === 1 ? [...kinds][0]! : null} options={KINDS} onPick={(v) => setRouteKind(editor, v)} />
          </Row>
          {single && isRoute(single) && (
            <Row label="Name">
              <TextField testId="route-name" value={single.name} placeholder="optional" onCommit={(v) => change('Name route', [single], (e) => ({ ...e, name: v }))} />
            </Row>
          )}
        </Section>
      )}
      {single && isRoute(single) && <Beats editor={editor} route={single} change={(label, fn) => change(label, [single], (e) => (isRoute(e) ? fn(e) : e))} />}
      {single && isRoute(single) && <RoutePoints editor={editor} route={single} />}

      {callouts.length > 0 && (
        <Section title={callouts.length === 1 ? 'Callout' : `Callouts (${callouts.length})`}>
          {single && isCallout(single) && (
            <TextArea testId="callout-text" value={single.text} placeholder="What to say about this spot" onCommit={(v) => v.trim() && change('Edit callout', [single], (e) => ({ ...e, text: v.replace(/\s+$/, '') }))} />
          )}
          <Row label="Idea" hint="An alternative, not how the level is now">
            <Toggle
              testId="callout-idea"
              checked={callouts.every((e) => e.idea === true)}
              onChange={(on) =>
                change(on ? 'Mark as idea' : 'Not an idea', callouts, (e) => {
                  if (!isCallout(e) || (e.idea === true) === on) return e;
                  const { idea: _, ...rest } = e;
                  return (on ? { ...rest, idea: true } : rest) as MarkupElement;
                })
              }
            />
          </Row>
          <Row label="Text size">
            <NumberField
              testId="callout-size"
              value={sizes.size === 1 ? round2(callouts[0]!.size / tile) : null}
              min={0.1}
              max={16}
              suffix="tiles"
              onCommit={(v) => v && change('Text size', callouts, (e) => (isCallout(e) && e.size !== v * tile ? { ...e, size: v * tile } : e))}
            />
          </Row>
          <p class="hint">Double-click a callout to type in place. Drag either end of its line to move the spot or the text.</p>
        </Section>
      )}
    </>
  );
}

/** Whether the character can make a jump, and if not, why. */
function JumpCheck(props: { view: CanvasView | null; arc: ArcElement }) {
  const { view, arc } = props;
  const verdict = view?.jumps.shown(arc) ?? null;
  const labels = verdict?.kind === 'needs' ? ABILITIES.filter((a) => verdict.abilities.includes(a.id)).map((a) => a.label) : [];
  const any = labels.length < 2 ? labels.join('') : `${labels.slice(0, -1).join(', ')} or ${labels.at(-1)}`;
  const [text, more] = !verdict
    ? ['Checking…', '']
    : {
        yes: ['Possible', 'The character made this jump with the moves it has now.'],
        needs: [`Needs ${any}`, labels.length < 2 ? 'The character cannot make it now, but could with this ability.' : 'The character cannot make it now, but could with any one of these.'],
        no: ['Not possible', 'The character tried it in many ways and never made it, not with one more ability either. That is not proof: moving things stand still during a check.'],
        noStart: ['No ground to take off from', 'Move the start of the arc to where the character can stand.'],
        noEnd: ['No room to land', 'The end of the arc is inside the ground, or the character does not fit there.'],
      }[verdict.kind];
  const state = !verdict ? '' : verdict.kind === 'yes' ? 'ok' : 'bad';
  return (
    <>
      <p class={`jump-check ${state}`} data-testid="arc-check" data-state={verdict?.kind ?? 'checking'}>
        {state && <span aria-hidden="true">{state === 'ok' ? '✓' : '✕'}</span>} {text}
      </p>
      {more && <p class="hint">{more}</p>}
    </>
  );
}

/** The beats of the selected route, in order, with what happens at each. */
function Beats(props: { editor: Editor; route: RouteElement; change: (label: string, fn: (e: RouteElement) => RouteElement) => void }) {
  const { editor, route, change } = props;
  const picked = editor.selectedBeat?.beat.id;
  const say = (b: Beat, text: string) => change('Edit beat', (e) => ({ ...e, beats: e.beats.map((x) => (x.id === b.id ? { ...x, text } : x)) }));
  return (
    <Section title={`Beats (${route.beats.length})`}>
      <ol class="beat-list" data-testid="beat-list">
        {beatsOf(route).map((b, i) => (
          <li key={b.id} class={b.id === picked ? 'on' : ''} onFocusCapture={() => editor.selectBeat(b.id)}>
            <button type="button" class="beat-number" title="Select this beat" aria-label={`Beat ${i + 1}`} onClick={() => editor.selectBeat(b.id)}>
              {i + 1}
            </button>
            <TextField testId={`beat-text-${i + 1}`} value={b.text} placeholder="What happens here" onCommit={(v) => say(b, v)} />
          </li>
        ))}
      </ol>
      {picked && (
        <div class="button-row">
          <button type="button" class="btn danger" data-testid="beat-delete" onClick={() => deleteBeat(editor)}>
            Delete beat
          </button>
        </div>
      )}
      <p class="hint" data-testid="beats-hint">
        With the Route tool (R), click the route to add a beat. Drag a beat to slide it along. They number themselves in the order the player meets them.
      </p>
    </Section>
  );
}

function RoutePoints(props: { editor: Editor; route: RouteElement }) {
  const { editor, route } = props;
  const at = editor.pointSelection;
  // The two ends are always sharp.
  const middle = route.points.filter((_, i) => i > 0 && i < route.points.length - 1 && (at.size === 0 || at.has(i)));
  return (
    <Section title={`Points (${route.points.length})`}>
      <div class="button-row">
        <button type="button" class="btn" data-testid="route-round" disabled={middle.every((p) => p.smooth)} onClick={() => setRounded(editor, true)}>
          {at.size > 0 ? 'Round' : 'Round all'}
        </button>
        <button type="button" class="btn" data-testid="route-sharpen" disabled={!middle.some((p) => p.smooth)} onClick={() => setRounded(editor, false)}>
          {at.size > 0 ? 'Sharpen' : 'Sharpen all'}
        </button>
        {at.size > 0 && (
          <button type="button" class="btn danger" data-testid="route-points-delete" disabled={withoutPoints(route, at) === null} onClick={() => deletePoints(editor)}>
            Delete {at.size === 1 ? 'point' : `${at.size} points`}
          </button>
        )}
      </div>
      <p class="hint">Drag a point to reshape the route, or a small dot to add one. Double-click a point to make it rounded or sharp.</p>
    </Section>
  );
}
