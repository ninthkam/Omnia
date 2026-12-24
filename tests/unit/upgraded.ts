import { DEFAULT_SCALE } from '../../src/model/project';
import { CURRENT_SCHEMA_VERSION } from '../../src/model/schema';

/** What a file from schema 9 to 14 becomes when it is opened: nothing in it changes, but it gains the camera size and places for pictures and level presets. */
export function upgraded(text: string): unknown {
  const data = JSON.parse(text);
  const { cameraWidth, cameraHeight } = DEFAULT_SCALE;
  return { ...data, schemaVersion: CURRENT_SCHEMA_VERSION, pictures: data.pictures ?? [], levelPresets: [], settings: { ...data.settings, scale: { cameraWidth, cameraHeight, ...data.settings.scale } } };
}
