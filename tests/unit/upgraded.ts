import { DEFAULT_SCALE } from '../../src/model/project';
import { CURRENT_SCHEMA_VERSION } from '../../src/model/schema';

/** What a file from schema 9 to 13 becomes when it is opened: nothing in it changes, but it gains the camera size and a place for pictures. */
export function upgraded(text: string): unknown {
  const data = JSON.parse(text);
  const { cameraWidth, cameraHeight } = DEFAULT_SCALE;
  return { ...data, schemaVersion: CURRENT_SCHEMA_VERSION, pictures: [], settings: { ...data.settings, scale: { cameraWidth, cameraHeight, ...data.settings.scale } } };
}
