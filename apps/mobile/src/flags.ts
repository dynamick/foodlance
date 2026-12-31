/**
 * Feature flags: functions that can be switched on and off remotely from the
 * admin panel, without a new build (docs/piano-pannello-admin.md, phase 2).
 *
 * Safety rules:
 * - every flag has a default in code, and the default is always OFF;
 * - with no backend configured, no network, an error or a stale cache, the app
 *   uses the defaults and behaves exactly as without flags;
 * - only known keys with boolean values are accepted from the server.
 */

export const FLAG_DEFINITIONS = {
  ads_banner: {
    defaultValue: false,
    label: 'Banner pubblicitari',
    description: 'Banner AdMob in fondo a "Oggi" e ad "Andamento".',
  },
} as const satisfies Record<string, { defaultValue: false; label: string; description: string }>;

export type FlagKey = keyof typeof FLAG_DEFINITIONS;
export type FlagValues = Record<FlagKey, boolean>;

export const FLAG_KEYS = Object.keys(FLAG_DEFINITIONS) as FlagKey[];

/** Last values read from the server, kept in the encrypted settings. */
export interface CachedFlags {
  values: Partial<FlagValues>;
  /** Epoch ms of the successful fetch. */
  fetchedAt: number;
}

/** A cache older than this is ignored: a long offline device falls back to the defaults. */
export const FLAG_CACHE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** At most one fetch in this interval (app start and return to foreground). */
export const FLAG_REFRESH_INTERVAL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;

export function defaultFlags(): FlagValues {
  const out = {} as FlagValues;
  for (const key of FLAG_KEYS) out[key] = FLAG_DEFINITIONS[key].defaultValue;
  return out;
}

function isFlagKey(value: unknown): value is FlagKey {
  return typeof value === 'string' && (FLAG_KEYS as string[]).includes(value);
}

/** Keeps only known keys with boolean values. */
export function sanitizeFlagValues(raw: unknown): Partial<FlagValues> {
  const out: Partial<FlagValues> = {};
  if (typeof raw !== 'object' || raw === null) return out;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (isFlagKey(key) && typeof value === 'boolean') out[key] = value;
  }
  return out;
}

export function sanitizeCachedFlags(raw: unknown): CachedFlags | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.fetchedAt !== 'number' || !Number.isFinite(v.fetchedAt)) return null;
  return { values: sanitizeFlagValues(v.values), fetchedAt: v.fetchedAt };
}

/** A cache counts only if it is recent and not from the future (clock changes). */
export function isCacheFresh(cache: CachedFlags | null, now: number): cache is CachedFlags {
  return cache !== null && now - cache.fetchedAt <= FLAG_CACHE_MAX_AGE_MS && cache.fetchedAt <= now + 60_000;
}

/** Defaults, overridden by a cache that is fresh enough. */
export function resolveFlags(cache: CachedFlags | null, now: number): FlagValues {
  const flags = defaultFlags();
  return isCacheFresh(cache, now) ? { ...flags, ...cache.values } : flags;
}

interface RemoteConfig {
  url: string;
  publishableKey: string;
}

/**
 * Backend for the flags: the Supabase project URL and its publishable key
 * (public by design; row level security decides what it can do). Both come
 * from EXPO_PUBLIC_ variables at build time. Unset means no remote flags and
 * no network request at all.
 */
export function remoteFlagsConfig(): RemoteConfig | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !publishableKey || !url.startsWith('https://')) return null;
  return { url: url.replace(/\/+$/, ''), publishableKey };
}

/**
 * Reads the `feature_flags` table (key, enabled) through the Supabase REST API.
 * Rows with unknown keys or non-boolean values are dropped. Throws on any error.
 */
export async function fetchRemoteFlags(config: RemoteConfig): Promise<Partial<FlagValues>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${config.url}/rest/v1/feature_flags?select=key,enabled`, {
      // Publishable keys are not JWTs: they go only in `apikey`, never as Bearer.
      headers: { apikey: config.publishableKey, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows: unknown = await res.json();
    if (!Array.isArray(rows)) throw new Error('Unexpected response');
    const values: Record<string, unknown> = {};
    for (const row of rows) {
      if (typeof row === 'object' && row !== null) {
        const r = row as Record<string, unknown>;
        if (typeof r.key === 'string') values[r.key] = r.enabled;
      }
    }
    return sanitizeFlagValues(values);
  } finally {
    clearTimeout(timer);
  }
}
