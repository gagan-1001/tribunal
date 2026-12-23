import { useEffect, useRef, useState } from 'react';
import { describeApiError } from '../api/client';

export type Resource<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly data: T }
  | { readonly status: 'error'; readonly message: string };

/**
 * Load one resource and expose a retry. The loader gets an abort signal, and a
 * late answer after unmount or reload is ignored.
 */
export function useResource<T>(
  load: (signal: AbortSignal) => Promise<T>,
  deps: readonly unknown[],
): { readonly state: Resource<T>; readonly reload: () => void } {
  const [state, setState] = useState<Resource<T>>({ status: 'loading' });
  const [generation, setGeneration] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    loadRef.current(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ status: 'ready', data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setState({ status: 'error', message: describeApiError(error) });
        }
      },
    );
    return () => controller.abort();
    // The caller owns the dependency list; generation reloads on demand.
  }, [...deps, generation]);

  return { state, reload: () => setGeneration((value) => value + 1) };
}

/** True once `active` has stayed true for `afterMs`; used for the cold-start hint. */
export function useSlowHint(active: boolean, afterMs: number): boolean {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!active) {
      setSlow(false);
      return;
    }
    const timer = setTimeout(() => setSlow(true), afterMs);
    return () => clearTimeout(timer);
  }, [active, afterMs]);

  return slow;
}
