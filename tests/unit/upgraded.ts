import { createCharacter, FIRST_CHARACTER } from '../../src/model/characters';
import { DEFAULT_SCALE } from '../../src/model/project';
import { CURRENT_SCHEMA_VERSION } from '../../src/model/schema';

/** What a file from schema 9 to 15 becomes when it is opened: nothing in it changes, but it gains the camera size, places for pictures and level presets, and a test character. */
export function upgraded(text: string): unknown {
  const data = JSON.parse(text);
  const { cameraWidth, cameraHeight } = DEFAULT_SCALE;
  return { ...data, schemaVersion: CURRENT_SCHEMA_VERSION, pictures: data.pictures ?? [], levelPresets: data.levelPresets ?? [], characters: [createCharacter(FIRST_CHARACTER)], play: { characterId: FIRST_CHARACTER, lacks: [] }, settings: { ...data.settings, scale: { cameraWidth, cameraHeight, ...data.settings.scale } } };
}
