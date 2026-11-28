import type { Id } from './types';

/** Permanent, globally unique id for any item. */
export function newId(): Id {
  return crypto.randomUUID();
}
