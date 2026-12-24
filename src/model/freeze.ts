/**
 * Deep-freezes a document so any direct mutation throws. Objects that are
 * already frozen are skipped, so after the first freeze only the new objects
 * a command created are visited (unchanged subtrees are shared and frozen).
 */
export function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  // No list of keys is made: a drag freezes thousands of new objects a frame.
  if (Array.isArray(value)) for (let i = 0; i < value.length; i++) deepFreeze(value[i]);
  else for (const key in value) deepFreeze(value[key]);
  return value;
}
