import { createProject } from '../model/project';
import type { Project } from '../model/types';
import { snapshotInfo } from './autosave';
import { parseProject } from './serialize';
import type { ProjectStore, SavedProject } from './store';

/**
 * The project to start with: the autosaved one if it can be read, otherwise
 * a new project. An autosave that cannot be read is kept as a recovery
 * snapshot rather than overwritten.
 */
export async function loadAutosave(store: ProjectStore): Promise<{ doc: Project; saved: SavedProject | null }> {
  let saved: SavedProject | null = null;
  try {
    saved = await store.loadCurrent();
  } catch {
    return { doc: createProject(), saved: null };
  }
  if (!saved) return { doc: createProject(), saved: null };
  try {
    return { doc: parseProject(saved.json), saved };
  } catch {
    const doc = createProject();
    await store
      .addSnapshot({ ...snapshotInfo(doc, 'Autosave that could not be read', saved.savedAt), name: 'Unreadable autosave' }, saved.json, 20)
      .catch(() => undefined);
    return { doc, saved: null };
  }
}
