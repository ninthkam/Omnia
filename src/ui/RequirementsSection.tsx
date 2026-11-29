import { addRequirement, createRequirement, deleteRequirement, nextRequirementName, updateRequirement } from '../commands/doors';
import type { Editor } from '../editor/editor';
import type { Requirement } from '../model/types';
import { getTheme } from '../themes';
import { Section, Segmented, TextField } from './fields';

/** Map settings: the project's keys and abilities. */
export function RequirementsSection(props: { editor: Editor }) {
  const { editor } = props;
  const doc = editor.displayDoc;
  const reqs = doc.requirements;
  const uses = new Map<string, number>();
  for (const sheet of doc.sheets) for (const d of sheet.doors) if (d.requirementId) uses.set(d.requirementId, (uses.get(d.requirementId) ?? 0) + 1);

  const add = (kind: Requirement['kind']) => {
    const theme = getTheme(doc.settings.themeId);
    const used = new Set(reqs.map((r) => r.color.toLowerCase()));
    const color = theme.regionPalette.find((c) => !used.has(c.toLowerCase())) ?? theme.regionPalette[reqs.length % theme.regionPalette.length]!;
    editor.dispatch(addRequirement(editor.doc, createRequirement(nextRequirementName(reqs, kind), color, kind)));
  };

  return (
    <Section title="Keys and abilities">
      {reqs.length === 0 && <p class="hint">Locked doors ask for a key and ability gates for an ability. Add them here or from a door.</p>}
      <ul class="req-list" data-testid="requirements">
        {reqs.map((r) => (
          <li class="req-row" data-testid="requirement-row">
            <input
              type="color"
              class="req-color"
              value={r.color}
              title="Colour"
              onInput={(e) => editor.setPreview(updateRequirement(editor.doc, r.id, { color: (e.currentTarget as HTMLInputElement).value }, 'Requirement colour'))}
              onChange={() => editor.commitPreview()}
            />
            <TextField value={r.name} onCommit={(v) => v && editor.dispatch(updateRequirement(editor.doc, r.id, { name: v }, 'Rename requirement'))} />
            <Segmented
              value={r.kind}
              options={[
                { value: 'key', label: 'Key' },
                { value: 'ability', label: 'Ability' },
              ]}
              onChange={(kind) => editor.dispatch(updateRequirement(editor.doc, r.id, { kind }, 'Change requirement kind'))}
            />
            <button
              type="button"
              class="mini-btn danger"
              title={uses.get(r.id) ? `Delete (${uses.get(r.id)} door${uses.get(r.id) === 1 ? '' : 's'} will need nothing)` : 'Delete'}
              data-testid="requirement-delete"
              onClick={() => editor.dispatch(deleteRequirement(editor.doc, r.id))}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <div class="button-row">
        <button type="button" class="btn" data-testid="add-key" onClick={() => add('key')}>
          + Key
        </button>
        <button type="button" class="btn" data-testid="add-ability" onClick={() => add('ability')}>
          + Ability
        </button>
      </div>
    </Section>
  );
}
