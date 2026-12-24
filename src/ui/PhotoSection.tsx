import { useRef } from 'preact/hooks';
import { removeElements } from '../commands/levels';
import { turnPhoto, updateTrace } from '../commands/photos';
import { addPhotoFiles } from '../editor/photos';
import type { Editor } from '../editor/editor';
import type { PrefsStore } from '../editor/prefs';
import { isTrace, MIN_OPACITY, traceOpacity } from '../model/photos';
import type { CanvasView } from '../view/canvasView';
import { Row, Section, SliderField, Toggle } from './fields';
import { useSubscribe } from './useSubscribe';

/** The open level's trace photos: add one, line it up, and set how strongly it shows. */
export function PhotoSection(props: { editor: Editor; roomId: string; prefs: PrefsStore; view: CanvasView | null }) {
  const { editor, roomId, prefs, view } = props;
  useSubscribe(prefs);
  const file = useRef<HTMLInputElement>(null);
  const photos = editor.levelContents.filter(isTrace);
  const names = new Map(editor.displayDoc.pictures.map((p) => [p.id, p.name]));
  const sheetId = editor.activeSheetId;
  return (
    <Section title={photos.length ? `Trace photos (${photos.length})` : 'Trace photos'}>
      {photos.map((e) => {
        const adjusting = editor.elementSelection.has(e.id);
        const name = names.get(e.pictureId) ?? 'Missing photo';
        return (
          <div class={`photo-row ${adjusting ? 'on' : ''}`} data-testid="photo-row" key={e.id}>
            <Row label={name}>
              <button type="button" class="btn" data-testid="photo-adjust" aria-pressed={adjusting} onClick={() => editor.setElementSelection(adjusting ? [] : [e.id])}>
                {adjusting ? 'Done' : 'Adjust'}
              </button>
            </Row>
            <Row label="Opacity">
              <SliderField
                testId="photo-opacity"
                value={traceOpacity(e)}
                min={MIN_OPACITY}
                max={1}
                step={0.05}
                format={(v) => `${Math.round(v * 100)}%`}
                onPreview={(opacity) => editor.setPreview(updateTrace(editor.doc, sheetId, roomId, e.id, { opacity }, 'Photo opacity'))}
                onCommit={() => editor.commitPreview()}
              />
            </Row>
            {adjusting && (
              <>
                <Row label="In front of the ground">
                  <Toggle testId="photo-front" checked={e.front === true} onChange={(front) => editor.dispatch(updateTrace(editor.doc, sheetId, roomId, e.id, { front }, front ? 'Photo in front' : 'Photo behind'))} />
                </Row>
                <div class="button-row">
                  <button type="button" class="btn" data-testid="photo-turn" onClick={() => editor.dispatch(turnPhoto(editor.doc, sheetId, roomId, e.id))}>
                    Turn
                  </button>
                  <button type="button" class="btn danger" data-testid="photo-delete" onClick={() => editor.dispatch(removeElements(editor.doc, sheetId, roomId, new Set([e.id]), 'Delete photo'))}>
                    Delete
                  </button>
                </div>
                <p class="hint">Drag the photo to move it, or a corner to resize it. Press Done or Esc when it is lined up.</p>
              </>
            )}
          </div>
        );
      })}
      <div class="button-row">
        <button type="button" class="btn" data-testid="photo-add" onClick={() => file.current?.click()}>
          Add photo…
        </button>
        <input
          ref={file}
          type="file"
          accept="image/*"
          multiple
          hidden
          data-testid="photo-file"
          onChange={(ev) => {
            const input = ev.currentTarget;
            const files = [...(input.files ?? [])];
            input.value = '';
            if (files.length) void addPhotoFiles(editor, files);
          }}
        />
      </div>
      {photos.length === 0 && <p class="hint">Draw over a photo of a paper sketch. You can also drag one onto the level, or paste it.</p>}
      {photos.length > 0 && (
        <Row label="Show photos" hint="U">
          <Toggle testId="photos-shown" checked={prefs.get().showPhotos} onChange={() => view?.togglePhotos()} />
        </Row>
      )}
    </Section>
  );
}
