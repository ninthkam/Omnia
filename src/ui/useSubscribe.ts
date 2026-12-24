import { useLayoutEffect, useReducer } from 'preact/hooks';

/** Re-renders the component whenever the given source notifies. */
export function useSubscribe(source: { subscribe(l: () => void): () => void } | null): void {
  const [, force] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => (source ? source.subscribe(() => force(undefined)) : undefined), [source]);
}
