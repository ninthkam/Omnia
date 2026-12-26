import { ICON_LABELS, iconKindLabel, ITEM_KINDS } from '../commands/items';
import { setFlow, setFlowSpeed, setOnMap, setSurface, updateLevelItems } from '../commands/levels';
import type { Editor } from '../editor/editor';
import { currentCharacter } from '../model/characters';
import { isOnMap } from '../model/levelContents';
import { tileSize } from '../model/levels';
import { FLOW_SPEED, flowSpeedOf, GROUND_KINDS, GROUND_LABELS, groundKind, kindsFor } from '../model/surfaces';
import { isItem, isTerrain } from '../model/terrain';
import type { ItemElement, LevelElement, Side, Surfaced } from '../model/types';
import { NumberField, Row, Section, TextField, Toggle } from './fields';
import { GroundSwatch } from './GroundToolBar';
import { IconGlyph } from './IconGlyph';
import { RequirementField } from './RequirementField';

const round2 = (v: number) => Math.round(v * 100) / 100;

const FLOWS: readonly { value: Side | null; label: string; title: string }[] = [
  { value: null, label: 'Still', title: 'No current' },
  { value: 'w', label: '←', title: 'Current to the left' },
  { value: 'e', label: '→', title: 'Current to the right' },
  { value: 'n', label: '↑', title: 'Current upward' },
  { value: 's', label: '↓', title: 'Current downward' },
];

/** What the selected ground and platforms are made of, and the current of selected water. */
export function GroundSection(props: { editor: Editor; roomId: string; selected: readonly LevelElement[] }) {
  const { editor, roomId } = props;
  const ground = props.selected.filter(isTerrain);
  if (ground.length === 0) return null;
  const ids = new Set(ground.map((e) => e.id));
  const kinds = new Set(ground.map(groundKind));
  // A type is offered when at least one selected piece can be it.
  const offered = GROUND_KINDS.filter((k) => ground.some((e) => kindsFor(e).includes(k)));
  const water = ground.filter((e) => groundKind(e) === 'water') as (LevelElement & Surfaced)[];
  const flows = new Set(water.map((e) => e.flow ?? null));
  const speeds = new Set(water.map(flowSpeedOf).filter((v) => v > 0));
  const speed = Math.max(...speeds);
  const { swimSpeed } = currentCharacter(editor.displayDoc);
  return (
    <Section title="Type">
      <div class="kind-grid" role="radiogroup" aria-label="Ground type" data-testid="surface-kind">
        {offered.map((k) => (
          <button
            type="button"
            role="radio"
            aria-checked={kinds.size === 1 && kinds.has(k)}
            class={kinds.size === 1 && kinds.has(k) ? 'on' : ''}
            data-testid={`surface-${k}`}
            title={`${GROUND_LABELS[k]} (${GROUND_KINDS.indexOf(k) + 1})`}
            onClick={() => editor.dispatch(setSurface(editor.doc, editor.activeSheetId, roomId, ids, k))}
          >
            <GroundSwatch editor={editor} kind={k} /> {GROUND_LABELS[k]}
          </button>
        ))}
      </div>
      {kinds.size > 1 && <p class="hint">Several types selected.</p>}
      {water.length > 0 && (
        <Row label="Current">
          <div class="segmented" role="radiogroup" aria-label="Current" data-testid="water-flow">
            {FLOWS.map((f) => (
              <button
                type="button"
                role="radio"
                aria-checked={flows.size === 1 && flows.has(f.value)}
                class={flows.size === 1 && flows.has(f.value) ? 'on' : ''}
                title={f.title}
                aria-label={f.title}
                data-testid={`flow-${f.value ?? 'none'}`}
                onClick={() => editor.dispatch(setFlow(editor.doc, editor.activeSheetId, roomId, ids, f.value))}
              >
                {f.label}
              </button>
            ))}
          </div>
        </Row>
      )}
      {speeds.size > 0 && (
        <>
          <Row label="Strength" hint="How fast the current runs. More arrows mean a stronger one.">
            <NumberField testId="flow-speed" value={speeds.size === 1 ? speed : null} min={FLOW_SPEED.min} max={FLOW_SPEED.max} step={FLOW_SPEED.step} suffix="tiles/s" onCommit={(v) => v !== null && editor.dispatch(setFlowSpeed(editor.doc, editor.activeSheetId, roomId, ids, v))} />
          </Row>
          <p class="hint" data-testid="flow-hint">
            {speed >= swimSpeed ? `Too strong to swim against: the character swims at ${swimSpeed}.` : `The character swims at ${swimSpeed}, so it can swim against this.`}
          </p>
        </>
      )}
    </Section>
  );
}

/** The selected items: what they are, what they give or need, and whether they are on the map. */
export function ItemSection(props: { editor: Editor; roomId: string; selected: readonly LevelElement[] }) {
  const { editor, roomId } = props;
  const items = props.selected.filter(isItem);
  const [first] = items;
  if (!first) return null;
  const sheetId = editor.activeSheetId;
  const ids = new Set(items.map((e) => e.id));
  const same = <K extends keyof ItemElement>(k: K) => items.every((e) => e[k] === first[k]);
  const set = (patch: Partial<Omit<ItemElement, 'id' | 'type'>>, label: string) => editor.dispatch(updateLevelItems(editor.doc, sheetId, roomId, ids, patch, label));
  const kind = same('kind') ? first.kind : null;
  const tile = tileSize(editor.displayDoc.settings);
  const mapped = items.filter(isOnMap).length;
  const lock = kind === 'lock';
  const field = lock ? 'requirementId' : 'givesRequirementId';
  return (
    <Section title={items.length === 1 ? 'Item' : `Items (${items.length})`}>
      <div class="icon-grid" data-testid="level-item-kind" role="radiogroup" aria-label="Item">
        {ITEM_KINDS.map((k) => (
          <button
            type="button"
            role="radio"
            aria-checked={kind === k}
            class={kind === k ? 'on' : ''}
            title={ICON_LABELS[k]}
            aria-label={ICON_LABELS[k]}
            data-testid={`level-item-${k}`}
            onClick={() => set({ kind: k }, 'Change item')}
          >
            <IconGlyph kind={k} size={18} />
          </button>
        ))}
      </div>
      <p class="hint">{kind ? iconKindLabel(kind) : 'Several kinds'}</p>
      <Row label="Name">
        <TextField testId="level-item-label" value={same('label') ? first.label : ''} placeholder={same('label') ? 'optional' : '(several)'} onCommit={(v) => set({ label: v.trim() }, 'Name item')} />
      </Row>
      <Row label="Size">
        <NumberField testId="level-item-size" value={same('size') ? round2(first.size / tile) : null} min={0.25} max={64} suffix="tiles" onCommit={(v) => v && set({ size: v * tile }, 'Item size')} />
      </Row>
      <Row label={lock ? 'Needs' : 'Gives'} hint={lock ? 'The key or ability this lock asks for.' : 'The key or ability the player gets here.'}>
        <RequirementField
          editor={editor}
          testId="level-item-requirement"
          value={same(field) ? first[field] : null}
          mixed={!same(field)}
          prefer={lock || kind === 'key' ? 'key' : 'ability'}
          assign={(d, id) => updateLevelItems(d, sheetId, roomId, ids, { [field]: id }, lock ? 'Set what it needs' : 'Set what it gives')}
        />
      </Row>
      <Row label="Show on the map">
        <Toggle testId="level-item-on-map" checked={mapped === items.length} onChange={(on) => editor.dispatch(setOnMap(editor.doc, sheetId, roomId, ids, on))} />
      </Row>
      <p class="hint" data-testid="level-item-map-hint">
        {mapped === 0
          ? 'Only in this level. Turn it on to make it an icon on the map as well.'
          : 'One icon with two places: moving it here does not move it on the map. Deleting it, or turning this off, takes it off the map.'}
      </p>
    </Section>
  );
}
