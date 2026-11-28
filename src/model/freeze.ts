/**
 * Deep-freezes a document so any direct mutation throws. Objects that are
 * already frozen are skipped, so after the first freeze only the new objects
 * a command created are visited (unchanged subtrees are shared and frozen).
 */
export function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) {
    deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
}
