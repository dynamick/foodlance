import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { randomUUID } from 'expo-crypto';
import appJson from '../../app.json';
import { remoteFlagsConfig } from '../flags';
import {
  BATCH_SIZE,
  FLUSH_AT,
  enqueue,
  eventsBody,
  forgetBody,
  postUsage,
  pruneQueue,
  usageDay,
  usageLocale,
  usageVersion,
  type DishSource,
  type QueuedEvent,
  type UsageAppInfo,
  type UsageEventName,
} from '../usage';
import { useSettings } from './settingsStore';

interface UsageStore {
  /** True when this build has a backend to send statistics to. */
  available: boolean;
  /** Records an event if the user opted in; does nothing otherwise. */
  track: (name: UsageEventName, detail?: DishSource) => void;
  /** Turns the statistics on (new random id) or off (server data deleted, queue dropped). */
  setConsent: (on: boolean) => void;
  /**
   * For "Cancella i miei dati": call before wiping, then pass the result to
   * `afterErase` once settings were reset, so the old id is still forgotten.
   */
  beforeErase: () => string | null;
  afterErase: (oldId: string | null) => void;
}

const UsageContext = createContext<UsageStore | null>(null);

/** Development builds only: counts and outcomes, never event contents or ids. */
function debug(message: string): void {
  if (__DEV__) console.log(`[usage] ${message}`);
}

function appInfo(): UsageAppInfo | null {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  let locale: string | undefined;
  try {
    locale = Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    locale = undefined;
  }
  return {
    platform: Platform.OS,
    version: usageVersion(appJson.expo.version),
    os: usageVersion(Platform.Version),
    locale: usageLocale(locale),
  };
}

/** Must sit inside SettingsProvider: consent, id and queue live in the encrypted settings. */
export function UsageProvider({ children }: { children: ReactNode }) {
  const { settings, ready, setSetting } = useSettings();
  const config = useMemo(remoteFlagsConfig, []);
  const app = useMemo(appInfo, []);
  const available = config !== null && app !== null;

  // Refs mirror the stored values so several events in one tick never overwrite each other.
  const consent = useRef(false);
  const installId = useRef<string | null>(null);
  const queue = useRef<QueuedEvent[]>([]);
  const forgetIds = useRef<string[]>([]);
  const lastOpenDay = useRef<string | null>(null);
  const loaded = useRef(false);
  const flushing = useRef(false);

  // Once, when stored settings are read.
  useEffect(() => {
    if (!ready || loaded.current) return;
    loaded.current = true;
    consent.current = settings.statsConsent;
    installId.current = settings.installId;
    queue.current = settings.usageQueue;
    forgetIds.current = settings.forgetIds;
    lastOpenDay.current = settings.lastOpenDay;
  }, [ready, settings]);

  const saveQueue = useCallback(
    (next: QueuedEvent[]) => {
      queue.current = next;
      setSetting('usageQueue', next);
    },
    [setSetting],
  );
  const saveForget = useCallback(
    (next: string[]) => {
      forgetIds.current = next;
      setSetting('forgetIds', next);
    },
    [setSetting],
  );

  const flush = useCallback(async () => {
    if (!config || !app) return;
    if (flushing.current) {
      debug('flush skipped: already sending');
      return;
    }
    flushing.current = true;
    debug(`flush: ${queue.current.length} queued, ${forgetIds.current.length} to forget`);
    try {
      // Deletion requests first: they matter more than new events.
      for (const id of [...forgetIds.current]) {
        const result = await postUsage(config, forgetBody(id));
        debug(`forget: ${result}`);
        if (result === 'failed') return;
        saveForget(forgetIds.current.filter((x) => x !== id));
      }
      if (!consent.current || !installId.current) return;
      const pruned = pruneQueue(queue.current, new Date());
      if (pruned.length !== queue.current.length) saveQueue(pruned);
      while (queue.current.length > 0 && consent.current && installId.current) {
        const batch = queue.current.slice(0, BATCH_SIZE);
        const result = await postUsage(config, eventsBody(installId.current, app, batch));
        debug(`batch of ${batch.length}: ${result}`);
        if (result === 'failed') return;
        // Sent or refused for good: either way these events leave the queue.
        // New events are only appended, so the first `batch.length` are still these.
        saveQueue(queue.current.slice(batch.length));
      }
    } finally {
      flushing.current = false;
    }
  }, [config, app, saveQueue, saveForget]);

  const track = useCallback(
    (name: UsageEventName, detail?: DishSource) => {
      if (!available || !loaded.current || !consent.current || !installId.current) {
        debug(`not tracked (available ${available}, loaded ${loaded.current}, consent ${consent.current}, id ${!!installId.current})`);
        return;
      }
      saveQueue(enqueue(queue.current, name, new Date(), detail));
      debug(`queued ${name}: ${queue.current.length} in queue`);
      if (queue.current.length >= FLUSH_AT) void flush();
    },
    [available, saveQueue, flush],
  );

  const countOpen = useCallback(() => {
    if (!consent.current) return;
    const today = usageDay(new Date());
    if (lastOpenDay.current === today) return;
    lastOpenDay.current = today;
    setSetting('lastOpenDay', today);
    track('app_open');
  }, [setSetting, track]);

  const setConsent = useCallback(
    (on: boolean) => {
      if (on === consent.current) return;
      consent.current = on;
      setSetting('statsConsent', on);
      if (on) {
        const id = randomUUID();
        installId.current = id;
        setSetting('installId', id);
        lastOpenDay.current = null;
        countOpen();
        void flush();
        return;
      }
      // Off: nothing more is collected, pending events are dropped and the
      // server is asked to delete what it has for this id.
      const old = installId.current;
      installId.current = null;
      setSetting('installId', null);
      saveQueue([]);
      if (old) saveForget([...forgetIds.current, old]);
      void flush();
    },
    [setSetting, saveQueue, saveForget, countOpen, flush],
  );

  const beforeErase = useCallback(() => {
    const old = installId.current;
    consent.current = false;
    installId.current = null;
    queue.current = [];
    lastOpenDay.current = null;
    return old;
  }, []);

  const afterErase = useCallback(
    (oldId: string | null) => {
      // Settings are back to defaults (statistics off); only the deletion request survives.
      const pending = oldId ? [...forgetIds.current, oldId] : forgetIds.current;
      if (pending.length > 0) saveForget(pending);
      void flush();
    },
    [saveForget, flush],
  );

  // On start and on every return to the foreground; send what is left when leaving.
  useEffect(() => {
    if (!ready || !available) return;
    countOpen();
    void flush();
    const sub = AppState.addEventListener('change', (state) => {
      debug(`app state ${state}`);
      if (state === 'active') {
        countOpen();
        if (queue.current.length > 0 || forgetIds.current.length > 0) void flush();
      } else if (state === 'background') {
        void flush();
      }
    });
    return () => sub.remove();
  }, [ready, available, countOpen, flush]);

  const value = useMemo<UsageStore>(
    () => ({ available, track, setConsent, beforeErase, afterErase }),
    [available, track, setConsent, beforeErase, afterErase],
  );
  return <UsageContext.Provider value={value}>{children}</UsageContext.Provider>;
}

export function useUsage(): UsageStore {
  const store = useContext(UsageContext);
  if (!store) throw new Error('useUsage must be used inside UsageProvider');
  return store;
}
