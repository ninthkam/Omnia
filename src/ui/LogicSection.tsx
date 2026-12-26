import type { ComponentChildren } from 'preact';
import { iconKindLabel } from '../commands/items';
import { removeElements, setTriggerKind, setWireText } from '../commands/levels';
import type { Editor } from '../editor/editor';
import { openingsOf } from '../geometry/openings';
import { isTrigger, isWire, triggerKind, TRIGGER_KINDS, TRIGGER_LABELS } from '../model/logic';
import { isMoving, MOVING_LABELS } from '../model/moving';
import { isStillObstacle, OBSTACLE_LABELS } from '../model/obstacles';
import { isItem } from '../model/terrain';
import type { LevelElement, TriggerKind, WireElement } from '../model/types';
import type { CanvasView } from '../view/canvasView';
import { Row, Section, TextField } from './fields';
import { Choice } from './MovingSection';
import { roleOf, type ItemRole } from '../play/items';
import { useSubscribe } from './useSubscribe';

const KINDS = TRIGGER_KINDS.map((k) => [k, k === 'plate' ? 'Plate' : TRIGGER_LABELS[k]] as const);

/** While the Logic tool is active: the trigger it places (keys 1 to 3), and how to draw a wire. */
export function LogicToolBar(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(view);
  if (view?.toolId !== 'logic') return null;
  return (
    <div class="tool-options" data-testid="logic-toolbar" role="group" aria-label="Logic">
      {TRIGGER_KINDS.map((k, i) => (
        <button
          type="button"
          aria-pressed={editor.triggerKind === k}
          class={`ground-kind ${editor.triggerKind === k ? 'on' : ''}`}
          data-testid={`trigger-${k}`}
          title={`${TRIGGER_LABELS[k]} (${i + 1})`}
          onClick={() => {
            editor.triggerKind = k;
            view.canvas.focus();
          }}
        >
          <kbd>{i + 1}</kbd> {TRIGGER_LABELS[k]}
        </button>
      ))}
      <span class="muted">{editor.triggerKind === 'area' ? 'Drag a box to place it' : 'Click to place it'}. Drag from a trigger or item to what it sets off.</span>
    </div>
  );
}

/** When an item sets off what it is wired to, while the level is played. */
const SETS_OFF: Record<ItemRole, string> = {
  pickup: 'It works when it is picked up.',
  save: 'It works when the player saves here.',
  lock: 'It works when the player touches it with its key.',
  foe: 'It works when it is touched, which counts as beaten until there is combat.',
  hazard: 'Touching it is deadly, so it never gets to set anything off.',
  other: 'It works when it is touched.',
};

interface End {
  name: string;
  /** What a wire does to it. */
  effect: string;
  /** Doors belong to the map, so they cannot be selected in a level. */
  selectable: boolean;
}

/** What is at the end of a wire, in words. */
export function wireEnd(editor: Editor, roomId: string, id: string): End {
  const e = editor.levelIndex.element(id);
  if (e && isTrigger(e)) return { name: TRIGGER_LABELS[triggerKind(e)], effect: '', selectable: true };
  if (e && isItem(e)) return { name: e.label || iconKindLabel(e.kind), effect: 'appears', selectable: true };
  if (e && isMoving(e)) return { name: MOVING_LABELS[e.type], effect: e.type === 'trapDoor' ? 'opens' : e.type === 'launchPad' ? 'switches on' : 'starts moving', selectable: true };
  if (e && isStillObstacle(e)) return { name: OBSTACLE_LABELS[e.type], effect: e.type === 'mine' ? 'becomes dangerous' : e.type === 'wind' ? 'starts blowing' : 'wakes up', selectable: true };
  const o = openingsOf(roomId, editor.index.doorsOfRoom(roomId)).find((x) => x.door.id === id);
  if (o) return { name: o.toRoomId ? `Door to ${editor.index.room(o.toRoomId)?.name || 'unnamed room'}` : 'Exit door', effect: 'opens', selectable: false };
  // On a hidden layer, or in another room since the rooms were split.
  const icon = editor.activeSheet.icons.find((i) => i.id === id);
  return { name: icon ? icon.label || iconKindLabel(icon.kind) : 'Something in another room', effect: '', selectable: false };
}

/** The selected triggers and wires, what the one selected thing sets off, and what sets it off. */
export function LogicSection(props: { editor: Editor; roomId: string; selected: readonly LevelElement[] }) {
  const { editor, roomId, selected } = props;
  const triggers = selected.filter(isTrigger);
  const kinds = new Set(triggers.map(triggerKind));
  const single = selected.length === 1 ? selected[0]! : null;
  const wires = editor.levelIndex.allWires;
  const out = single ? wires.filter((w) => w.from === single.id) : [];
  const into = single ? wires.filter((w) => w.to === single.id) : [];
  const starts = !!single && (isTrigger(single) || isItem(single));
  return (
    <>
      {triggers.length > 0 && (
        <Section title={triggers.length === 1 ? 'Trigger' : `Triggers (${triggers.length})`}>
          <Row label="Kind">
            <Choice<TriggerKind>
              label="Kind of trigger"
              testId="trigger-kind"
              value={kinds.size === 1 ? [...kinds][0]! : null}
              options={KINDS}
              onPick={(k) => editor.dispatch(setTriggerKind(editor.doc, editor.activeSheetId, roomId, new Set(triggers.map((e) => e.id)), k))}
            />
          </Row>
        </Section>
      )}

      {starts && (out.length > 0 || isTrigger(single)) && (
        <Section title={`Sets off (${out.length})`}>
          <WireList editor={editor} roomId={roomId} testId="sets-off" wires={out} other={(w) => w.to} />
          {isItem(single) && <p class="hint" data-testid="item-sets-off">{SETS_OFF[roleOf(single.kind)]}</p>}
          <p class="hint">With the Logic tool (W), drag from here to something that moves, an obstacle, an item, or a door in the wall.</p>
        </Section>
      )}

      {into.length > 0 && (
        <Section title={`Set off by (${into.length})`}>
          <WireList editor={editor} roomId={roomId} testId="set-off-by" wires={into} other={(w) => w.from} />
        </Section>
      )}

      {single && isWire(single) && <WireFields editor={editor} roomId={roomId} wire={single} />}
    </>
  );
}

function EndButton(props: { editor: Editor; roomId: string; id: string; testId: string }): ComponentChildren {
  const end = wireEnd(props.editor, props.roomId, props.id);
  if (!end.selectable) return <span data-testid={props.testId}>{end.name}</span>;
  return (
    <button type="button" class="link" data-testid={props.testId} title="Select it" onClick={() => props.editor.setElementSelection([props.id])}>
      {end.name}
    </button>
  );
}

function WireList(props: { editor: Editor; roomId: string; testId: string; wires: readonly WireElement[]; other: (w: WireElement) => string }) {
  const { editor, roomId, testId, wires, other } = props;
  if (wires.length === 0) return <p class="hint">Nothing yet.</p>;
  return (
    <ul class="wire-list" data-testid={testId}>
      {wires.map((w, i) => (
        <li key={w.id}>
          <div class="wire-end">
            <EndButton editor={editor} roomId={roomId} id={other(w)} testId={`${testId}-${i + 1}`} />
            <span class="muted">{wireEnd(editor, roomId, w.to).effect}</span>
            <button type="button" class="link danger" title="Delete this wire" aria-label="Delete this wire" data-testid={`${testId}-delete-${i + 1}`} onClick={() => editor.dispatch(removeElements(editor.doc, editor.activeSheetId, roomId, new Set([w.id]), 'Delete wire'))}>
              ×
            </button>
          </div>
          <TextField testId={`${testId}-text-${i + 1}`} value={w.text} placeholder="When or how (optional)" onCommit={(v) => editor.dispatch(setWireText(editor.doc, editor.activeSheetId, roomId, w.id, v))} />
        </li>
      ))}
    </ul>
  );
}

function WireFields(props: { editor: Editor; roomId: string; wire: WireElement }) {
  const { editor, roomId, wire } = props;
  const loose = editor.levelIndex.wirePath(wire.id)?.loose;
  return (
    <Section title="Wire">
      <div class="wire-end" data-testid="wire-ends">
        <EndButton editor={editor} roomId={roomId} id={wire.from} testId="wire-from" />
        <span aria-hidden="true">→</span>
        <EndButton editor={editor} roomId={roomId} id={wire.to} testId="wire-to" />
        <span class="muted">{wireEnd(editor, roomId, wire.to).effect}</span>
      </div>
      <Row label="When">
        <TextField testId="wire-text" value={wire.text} placeholder="after 3 seconds" onCommit={(v) => editor.dispatch(setWireText(editor.doc, editor.activeSheetId, roomId, wire.id, v))} />
      </Row>
      {loose && <p class="hint warn">What this led to is in another room now. Merge the rooms to join it up again, or delete the wire.</p>}
    </Section>
  );
}
