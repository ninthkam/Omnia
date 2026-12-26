import { compound, type Command } from '../commands/command';
import { addRequirement, createRequirement, nextRequirementName } from '../commands/doors';
import type { Editor } from '../editor/editor';
import type { Project, Requirement } from '../model/types';
import { getTheme } from '../themes';

/**
 * Picks a requirement for locked doors and gates. Keys are listed first for
 * locked doors and abilities first for gates; "New key" and "New ability"
 * make one and pick it in the same undo step.
 */
export function RequirementField(props: {
  editor: Editor;
  value: string | null;
  mixed: boolean;
  prefer: Requirement['kind'];
  testId?: string;
  /** What picking nothing is called. */
  none?: string;
  /** Builds the command that sets the doors' requirement, against `doc`. */
  assign: (doc: Project, id: string | null) => Command | null;
}) {
  const { editor, prefer } = props;
  const reqs = editor.doc.requirements;
  const other: Requirement['kind'] = prefer === 'key' ? 'ability' : 'key';
  const group = (kind: Requirement['kind']) => reqs.filter((r) => r.kind === kind);
  const label = (kind: Requirement['kind']) => (kind === 'key' ? 'Keys' : 'Abilities');

  const create = (kind: Requirement['kind']) => {
    const theme = getTheme(editor.doc.settings.themeId);
    const used = new Set(reqs.map((r) => r.color.toLowerCase()));
    const color = theme.regionPalette.find((c) => !used.has(c.toLowerCase())) ?? theme.regionPalette[reqs.length % theme.regionPalette.length]!;
    const req = createRequirement(nextRequirementName(reqs, kind), color, kind);
    const add = addRequirement(editor.doc, req)!;
    const set = props.assign(add.apply(editor.doc), req.id);
    editor.dispatch(set ? compound(kind === 'key' ? 'New key' : 'New ability', [add, set]) : add);
  };

  return (
    <select
      class="select"
      data-testid={props.testId}
      value={props.mixed ? '__mixed' : (props.value ?? '')}
      onChange={(e) => {
        const v = (e.currentTarget as HTMLSelectElement).value;
        if (v === '__new_key') create('key');
        else if (v === '__new_ability') create('ability');
        else if (v !== '__mixed') editor.dispatch(props.assign(editor.doc, v || null));
      }}
    >
      {props.mixed && <option value="__mixed">(several)</option>}
      <option value="">{props.none ?? 'None'}</option>
      {[prefer, other].map((kind) =>
        group(kind).length ? (
          <optgroup label={label(kind)}>
            {group(kind).map((r) => (
              <option value={r.id}>{r.name}</option>
            ))}
          </optgroup>
        ) : null,
      )}
      <option value={prefer === 'key' ? '__new_key' : '__new_ability'}>{prefer === 'key' ? 'New key…' : 'New ability…'}</option>
      <option value={prefer === 'key' ? '__new_ability' : '__new_key'}>{prefer === 'key' ? 'New ability…' : 'New key…'}</option>
    </select>
  );
}
