import { updateZones } from '../commands/levels';
import { setCameraSize } from '../commands/settings';
import type { Editor } from '../editor/editor';
import { cameraSize, MAX_CAMERA, MIN_CAMERA } from '../model/levels';
import { isTooSmall, isZone, zoneKind, ZONE_KINDS, ZONE_LABELS } from '../model/zones';
import type { LevelElement, ZoneKind } from '../model/types';
import type { CanvasView } from '../view/canvasView';
import { NumberField, Row, Section, TextField } from './fields';
import { Choice } from './MovingSection';
import { useSubscribe } from './useSubscribe';

const KINDS = ZONE_KINDS.map((k) => [k, ZONE_LABELS[k]] as const);

const WHAT: Record<ZoneKind, string> = {
  follow: 'The camera follows the player and never shows past this box.',
  fixed: 'The camera holds one still view, on the middle of this box, while the player is in it.',
};

/** While the Camera tool is active: the kind of zone it makes (keys 1 and 2). */
export function CameraToolBar(props: { editor: Editor; view: CanvasView | null }) {
  const { editor, view } = props;
  useSubscribe(editor);
  useSubscribe(view);
  if (view?.toolId !== 'camera') return null;
  return (
    <div class="tool-options" data-testid="camera-toolbar" role="group" aria-label="Camera zones">
      {ZONE_KINDS.map((k, i) => (
        <button
          type="button"
          aria-pressed={editor.zoneKind === k}
          class={`ground-kind ${editor.zoneKind === k ? 'on' : ''}`}
          data-testid={`zone-${k}`}
          title={`${WHAT[k]} (${i + 1})`}
          onClick={() => {
            editor.zoneKind = k;
            view.canvas.focus();
          }}
        >
          <kbd>{i + 1}</kbd> {ZONE_LABELS[k]}
        </button>
      ))}
      <span class="muted">Drag a box, or click for exactly one screen.</span>
    </div>
  );
}

/** How much one camera view shows, in every level (in Map settings, and in an open level). */
export function CameraSizeField(props: { editor: Editor; testId: string }) {
  const { editor, testId } = props;
  const { cameraWidth, cameraHeight } = editor.displayDoc.settings.scale;
  return (
    <Row label="Camera view" hint="How much of a level the player sees at once. Press Z in a level to draw camera zones.">
      <NumberField testId={`${testId}-w`} value={cameraWidth} min={MIN_CAMERA} max={MAX_CAMERA} step={1} onCommit={(v) => v && editor.dispatch(setCameraSize(editor.doc, { cameraWidth: v }))} />
      <span class="times">×</span>
      <NumberField testId={`${testId}-h`} value={cameraHeight} min={MIN_CAMERA} max={MAX_CAMERA} step={1} suffix="tiles" onCommit={(v) => v && editor.dispatch(setCameraSize(editor.doc, { cameraHeight: v }))} />
    </Row>
  );
}

/** The selected camera zones. */
export function ZoneSection(props: { editor: Editor; roomId: string; selected: readonly LevelElement[] }) {
  const { editor, roomId, selected } = props;
  const zones = selected.filter(isZone);
  if (zones.length === 0) return null;
  const ids = new Set(zones.map((e) => e.id));
  const kinds = new Set(zones.map(zoneKind));
  const kind = kinds.size === 1 ? [...kinds][0]! : null;
  const { cameraWidth, cameraHeight } = editor.displayDoc.settings.scale;
  const screen = cameraSize(editor.displayDoc.settings);
  const small = zones.filter((e) => isTooSmall(e, screen)).length;
  const one = zones.length === 1 ? zones[0]! : null;
  return (
    <Section title={one ? 'Camera zone' : `Camera zones (${zones.length})`}>
      <Row label="Kind">
        <Choice<ZoneKind>
          label="Kind of camera zone"
          testId="zone-kind"
          value={kind}
          options={KINDS}
          onPick={(k) => editor.dispatch(updateZones(editor.doc, editor.activeSheetId, roomId, ids, { kind: k }, 'Change camera zone'))}
        />
      </Row>
      {one && (
        <Row label="Name">
          <TextField testId="zone-name" value={one.name} placeholder="optional" onCommit={(name) => editor.dispatch(updateZones(editor.doc, editor.activeSheetId, roomId, ids, { name }, 'Name camera zone'))} />
        </Row>
      )}
      {kind && <p class="hint">{WHAT[kind]}</p>}
      {small > 0 && (
        <p class="hint warn" data-testid="zone-small">
          {one ? 'This is' : `${small} of these ${small === 1 ? 'is' : 'are'}`} smaller than one screen ({cameraWidth} × {cameraHeight} tiles), so the camera would show past {small === 1 ? 'it' : 'them'}. Make {small === 1 ? 'it' : 'them'} larger, or use a Fixed zone.
        </p>
      )}
    </Section>
  );
}
