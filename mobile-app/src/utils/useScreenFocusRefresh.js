import { useCallback, useEffect, useRef } from 'react';

/**
 * Safe focus-based data refresh hook for tab and stack screens.
 * - Executes once on mount and again whenever the screen regains focus (e.g. after creating a bill/purchase/payment).
 * - Deduplicates rapid mount+focus triggers via minIntervalMs and blocks concurrent overlapping calls.
 * - Cleans up listeners on unmount and tracks mounted state to prevent memory leaks.
 */
export function useScreenFocusRefresh(
  fetchFn,
  { navigation, enabled = true, minIntervalMs = 600 } = {},
) {
  const inFlightRef = useRef(false);
  const lastTriggeredRef = useRef(0);
  const mountedRef = useRef(true);
  const fetchRef = useRef(fetchFn);

  fetchRef.current = fetchFn;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const trigger = useCallback(
    async (force = false) => {
      if (!enabled || !mountedRef.current) {
        return;
      }
      const now = Date.now();
      if (!force) {
        if (inFlightRef.current) {
          return;
        }
        if (lastTriggeredRef.current > 0 && now - lastTriggeredRef.current < minIntervalMs) {
          return;
        }
      }

      inFlightRef.current = true;
      lastTriggeredRef.current = now;
      try {
        await fetchRef.current?.();
      } finally {
        inFlightRef.current = false;
      }
    },
    [enabled, minIntervalMs],
  );

  // Initial load on mount
  useEffect(() => {
    if (enabled) {
      trigger(false);
    }
  }, [enabled, trigger]);

  // Refresh cleanly whenever screen regains focus
  useEffect(() => {
    if (!enabled || !navigation?.addListener) {
      return undefined;
    }
    const unsubscribe = navigation.addListener('focus', () => {
      trigger(false);
    });
    return unsubscribe;
  }, [navigation, enabled, trigger]);

  return {
    refreshNow: () => trigger(true),
    isMounted: () => mountedRef.current,
  };
}

export default useScreenFocusRefresh;
