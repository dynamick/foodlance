import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import {
  FLAG_REFRESH_INTERVAL_MS,
  defaultFlags,
  fetchRemoteFlags,
  isCacheFresh,
  remoteFlagsConfig,
  resolveFlags,
  type FlagKey,
  type FlagValues,
} from '../flags';
import { useSettings } from './settingsStore';

interface FlagsStore {
  flags: FlagValues;
  /** Epoch ms of the last successful fetch in use, or null when running on defaults. */
  fetchedAt: number | null;
  /** True when a backend is configured in this build. */
  remoteEnabled: boolean;
  /** Fetches now, ignoring the interval (admin panel, pull to refresh). */
  refresh: () => Promise<boolean>;
}

const FlagsContext = createContext<FlagsStore | null>(null);

/** Must sit inside SettingsProvider: the last fetched values live in the encrypted settings. */
export function FlagsProvider({ children }: { children: ReactNode }) {
  const { settings, ready, setSetting } = useSettings();
  const config = useMemo(remoteFlagsConfig, []);
  const cache = settings.remoteFlags;
  // Re-resolve when the cache changes or the app comes back, so an old cache expires.
  const [now, setNow] = useState(() => Date.now());
  const lastAttempt = useRef(0);
  const inFlight = useRef(false);

  const fetchNow = useCallback(async (): Promise<boolean> => {
    if (!config || inFlight.current) return false;
    inFlight.current = true;
    lastAttempt.current = Date.now();
    try {
      const values = await fetchRemoteFlags(config);
      setSetting('remoteFlags', { values, fetchedAt: Date.now() });
      return true;
    } catch {
      // Only the kind of failure is logged; the cache or the defaults stay in use.
      console.warn('[flags] refresh failed');
      return false;
    } finally {
      inFlight.current = false;
      setNow(Date.now());
    }
  }, [config, setSetting]);

  const maybeFetch = useCallback(() => {
    const t = Date.now();
    setNow(t);
    const fetchedAt = cache?.fetchedAt ?? 0;
    if (t - Math.max(fetchedAt, lastAttempt.current) < FLAG_REFRESH_INTERVAL_MS) return;
    void fetchNow();
  }, [cache, fetchNow]);

  // On start, once stored settings are read, and on every return to the foreground.
  useEffect(() => {
    if (!ready) return;
    maybeFetch();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') maybeFetch();
    });
    return () => sub.remove();
  }, [ready, maybeFetch]);

  const value = useMemo<FlagsStore>(() => {
    const fresh = ready && isCacheFresh(cache, now);
    return {
      flags: ready ? resolveFlags(cache, now) : defaultFlags(),
      fetchedAt: fresh && cache ? cache.fetchedAt : null,
      remoteEnabled: config !== null,
      refresh: fetchNow,
    };
  }, [ready, cache, now, config, fetchNow]);

  return <FlagsContext.Provider value={value}>{children}</FlagsContext.Provider>;
}

export function useFlags(): FlagsStore {
  const store = useContext(FlagsContext);
  if (!store) throw new Error('useFlags must be used inside FlagsProvider');
  return store;
}

/** True when the flag is on. Off by default, offline and on any error. */
export function useFlag(key: FlagKey): boolean {
  return useFlags().flags[key];
}
