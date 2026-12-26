import { Fragment } from 'preact';
import { copyCharacter, deleteCharacter, pickCharacter, renameCharacter, resetCharacter, setAbility, setCharacterNumber, setFallDamage, setInfiniteStamina, setPlayerHas } from '../commands/characters';
import type { Editor } from '../editor/editor';
import { ABILITIES, canUse, CHARACTER_NUMBERS, currentCharacter, listedForPlayer, playerHas, type CharacterNumber } from '../model/characters';
import type { CharacterProfile } from '../model/types';
import type { CanvasView } from '../view/canvasView';
import { NumberField, Row, Section, TextField, Toggle } from './fields';
import { RequirementField } from './RequirementField';
import { useSubscribe } from './useSubscribe';

/** A number of the character: a slider to drag, live, and a box to type in. */
function TuneField(props: { editor: Editor; character: CharacterProfile; name: CharacterNumber }) {
  const { editor, character, name } = props;
  const spec = CHARACTER_NUMBERS[name];
  const change = (v: number) => setCharacterNumber(editor.doc, character.id, name, v);
  return (
    <div class="tune" title={spec.hint}>
      <span class="tune-label">{spec.label}</span>
      <NumberField testId={`character-${name}`} value={character[name]} min={spec.min} max={spec.max} step={spec.step} suffix={spec.unit} onCommit={(v) => v !== null && editor.dispatch(change(v))} />
      <input
        type="range"
        aria-label={spec.label}
        data-testid={`character-${name}-slider`}
        min={spec.min}
        max={spec.max}
        step={spec.step}
        value={character[name]}
        onInput={(e) => editor.setPreview(change(Number((e.currentTarget as HTMLInputElement).value)))}
        onChange={() => editor.commitPreview()}
      />
    </div>
  );
}

/**
 * The test character: its numbers, abilities and profiles, and what the
 * player has. The same panel opens in a level and while playing it, where
 * the character changes under the player.
 */
export function CharacterPanel(props: { editor: Editor; view: CanvasView | null; onClose: () => void }) {
  const { editor, view } = props;
  useSubscribe(editor);
  const doc = editor.displayDoc;
  const character = currentCharacter(doc);
  const player = listedForPlayer(doc);
  const tune = (name: CharacterNumber) => <TuneField key={name} editor={editor} character={character} name={name} />;
  // Once something is picked the keys go back to the canvas. Boxes to type in keep them until Enter.
  const giveBack = (e: Event) => {
    const el = e.target as HTMLElement;
    if (el.tagName === 'SELECT' || (el instanceof HTMLInputElement && (el.type === 'range' || el.type === 'checkbox')) || (e.type === 'click' && el.closest('button'))) view?.canvas.focus({ preventScroll: true });
  };

  return (
    <aside class="inspector character-panel" aria-label="Character" data-testid="character-panel" onChange={giveBack} onClick={(e) => (e.target as HTMLElement).closest('button') && giveBack(e)}>
      <div class="inspector-head">
        <h2>Character</h2>
        <button type="button" class="link" data-testid="character-close" title="Close (K)" onClick={props.onClose}>
          Close
        </button>
      </div>
      <Section title="Profile">
        <select class="select" data-testid="character-pick" aria-label="Profile" value={character.id} onChange={(e) => editor.dispatch(pickCharacter(editor.doc, (e.currentTarget as HTMLSelectElement).value))}>
          {doc.characters.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <Row label="Name">
          <TextField key={character.id} testId="character-name" value={character.name} onCommit={(v) => editor.dispatch(renameCharacter(editor.doc, character.id, v))} />
        </Row>
        <div class="character-buttons">
          <button type="button" class="btn" data-testid="character-copy" title="Add a copy of this profile to change" onClick={() => editor.dispatch(copyCharacter(editor.doc, character.id))}>
            Copy
          </button>
          <button type="button" class="btn" data-testid="character-reset" title="Put every number back to where it started" onClick={() => editor.dispatch(resetCharacter(editor.doc, character.id))}>
            Reset numbers
          </button>
          <button type="button" class="btn" data-testid="character-delete" disabled={doc.characters.length === 1} title={doc.characters.length === 1 ? 'A world always has one profile' : 'Delete this profile'} onClick={() => editor.dispatch(deleteCharacter(editor.doc, character.id))}>
            Delete
          </button>
        </div>
      </Section>
      <Section title="Movement">{(['walkSpeed', 'runSpeed', 'jumpHeight', 'jumpDistance', 'acceleration', 'friction'] as const).map(tune)}</Section>
      <Section title="Abilities">
        {ABILITIES.map(({ id, label, hint, numbers }) => {
          const { on, requirementId } = character.abilities[id];
          return (
            <Fragment key={id}>
              <div class={`ability ${canUse(doc, character, id) ? '' : 'off'}`} title={hint}>
                <label>
                  <Toggle checked={on} testId={`ability-${id}`} onChange={(v) => editor.dispatch(setAbility(editor.doc, character.id, id, { on: v }))} />
                  {label}
                </label>
                <RequirementField editor={editor} value={requirementId} mixed={false} prefer="ability" none="Not linked" testId={`ability-${id}-link`} assign={(d, req) => setAbility(d, character.id, id, { requirementId: req })} />
              </div>
              {on && numbers.length > 0 && <div class="ability-numbers">{numbers.map(tune)}</div>}
            </Fragment>
          );
        })}
        <p class="hint">Link a move to an ability of your world, and the character only has it when the player does.</p>
      </Section>
      <Section title="Stamina">
        <Row label="Infinite stamina" hint="Never tires, for testing.">
          <Toggle checked={character.infiniteStamina} testId="character-infiniteStamina" onChange={(v) => editor.dispatch(setInfiniteStamina(editor.doc, character.id, v))} />
        </Row>
        {!character.infiniteStamina && (['stamina', 'runDrain', 'climbDrain', 'airDrain', 'refill'] as const).map(tune)}
        <p class="hint">Running and climbing use it up, and under water it is air. It comes back on the ground, or with the head out of water.</p>
      </Section>
      <Section title="Player has">
        {player.length === 0 && <p class="hint">Your world has no abilities or keys yet. Add one from a link above, a door or an item.</p>}
        <ul class="player-has" data-testid="player-has">
          {player.map((r) => (
            <li key={r.id}>
              <label>
                <Toggle checked={playerHas(doc, r.id)} onChange={(v) => editor.dispatch(setPlayerHas(editor.doc, r.id, v))} />
                <span class="req-dot" style={{ background: r.color }} />
                {r.name}
              </label>
            </li>
          ))}
        </ul>
        {player.some((r) => r.kind === 'key') && <p class="hint">A key that lies in the level you play has to be picked up there first.</p>}
      </Section>
      <Section title="Weight">
        {(['weight', 'breakHeight'] as const).map(tune)}
        <p class="hint">Weight changes bumpers, crumbling ground and floating. A long fall, or a dash, breaks breakable ground.</p>
      </Section>
      <Section title="Damage">
        <Row label="Fall damage" hint="A long fall takes away health. With none left, the character respawns.">
          <Toggle checked={character.fallDamage} testId="character-fallDamage" onChange={(v) => editor.dispatch(setFallDamage(editor.doc, character.id, v))} />
        </Row>
        {character.fallDamage && (['safeFall', 'deadlyFall'] as const).map(tune)}
      </Section>
    </aside>
  );
}

/** Opens and closes the panel, from the bar over a level or while playing. */
export function CharacterToggle(props: { view: CanvasView | null; open: boolean; shortcut: string }) {
  const { view, open } = props;
  return (
    <button
      type="button"
      class={`btn ${open ? 'on' : ''}`}
      data-testid="character-toggle"
      aria-pressed={open}
      title={`${open ? 'Hide' : 'Show'} the test character's settings (${props.shortcut})`}
      onClick={() => {
        view?.toggleCharacter();
        view?.canvas.focus({ preventScroll: true });
      }}
    >
      Character
    </button>
  );
}
