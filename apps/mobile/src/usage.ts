// Opt-in anonymous usage statistics (admin plan, phase 3).
//
// Off by default. When the user turns them on, the app keeps a small queue of
// coarse events (name, local day and, for a logged dish, how it was identified)
// and sends it in batches to the `ingest` Edge Function. Never sent: dishes,
// kcal, weight, goals, photos, times of day or anything typed by the user.
//
// Pure module apart from `fetch`: no React Native imports, so the helpers can be
// tested with Node (see usage.test.ts).

export const USAGE_EVENT_NAMES = [
  'app_open',
  'dish_logged',
  'eaten_updated',
  'goal_set',
  'weigh_in',
  'reminder_enabled',
] as const;
export type UsageEventName = (typeof USAGE_EVENT_NAMES)[number];

/** How a logged dish was identified. Never the dish itself. */
export type DishSource = 'recognized' | 'candidate' | 'list';
const DISH_SOURCES: readonly DishSource[] = ['recognized', 'candidate', 'list'];

export interface QueuedEvent {
  name: UsageEventName;
  /** Local day of the device, YYYY-MM-DD. */
  day: string;
  detail?: DishSource;
}

export interface UsageAppInfo {
  platform: 'ios' | 'android';
  version: string;
  os: string;
  locale: string;
}

export interface UsageConfig {
  url: string;
  publishableKey: string;
}

/** Events kept while offline; newer ones are ignored once full (a few days of normal use). */
export const MAX_QUEUE = 200;
/** Events per request, as accepted by the server. */
export const BATCH_SIZE = 50;
/** Queue length that triggers a send without waiting for the app to go to background. */
export const FLUSH_AT = 20;
/** The server drops events older than this; the app drops them first. */
export const MAX_AGE_DAYS = 7;
const SEND_TIMEOUT_MS = 8000;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const VERSION = /^[0-9A-Za-z.\-+]{1,20}$/;

export function usageDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function isInstallId(value: unknown): value is string {
  return typeof value === 'string' && UUID_V4.test(value);
}

function isEvent(value: unknown): value is QueuedEvent {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.name === 'string' &&
    (USAGE_EVENT_NAMES as readonly string[]).includes(v.name) &&
    typeof v.day === 'string' &&
    DAY.test(v.day) &&
    (v.detail === undefined || (v.name === 'dish_logged' && DISH_SOURCES.includes(v.detail as DishSource)))
  );
}

/** Stored queue → valid events only, at most MAX_QUEUE. */
export function sanitizeQueue(value: unknown): QueuedEvent[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(isEvent)
    .slice(0, MAX_QUEUE)
    .map((e) => (e.detail ? { name: e.name, day: e.day, detail: e.detail } : { name: e.name, day: e.day }));
}

/** Stored ids still to be forgotten on the server. */
export function sanitizeIds(value: unknown): string[] {
  return Array.isArray(value) ? value.filter(isInstallId).slice(0, 10) : [];
}

/**
 * Appends an event. A full queue ignores the new one instead of dropping the
 * oldest, so a send in progress can still remove exactly the events it sent.
 */
export function enqueue(queue: QueuedEvent[], name: UsageEventName, now: Date, detail?: DishSource): QueuedEvent[] {
  if (queue.length >= MAX_QUEUE) return queue;
  const event: QueuedEvent = { name, day: usageDay(now) };
  if (name === 'dish_logged' && detail) event.detail = detail;
  return [...queue, event];
}

/** Drops events the server would refuse: older than MAX_AGE_DAYS or after tomorrow. */
export function pruneQueue(queue: QueuedEvent[], now: Date): QueuedEvent[] {
  const oldest = usageDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - MAX_AGE_DAYS));
  const latest = usageDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  return queue.filter((e) => e.day >= oldest && e.day <= latest);
}

/** "it-IT", "it_IT", "it-Latn-IT" → "it-IT"; anything unusable → "und". */
export function usageLocale(raw: string | undefined): string {
  const parts = (raw ?? '').replace(/_/g, '-').split('-');
  const lang = parts[0]?.toLowerCase() ?? '';
  if (!/^[a-z]{2,3}$/.test(lang)) return 'und';
  const region = parts.slice(1).find((p) => /^([A-Za-z]{2}|\d{3})$/.test(p));
  return region ? `${lang}-${region.toUpperCase()}` : lang;
}

/** Version strings the server accepts; anything else becomes "0". */
export function usageVersion(raw: unknown): string {
  const v = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : '';
  return VERSION.test(v) ? v : '0';
}

export type SendResult = 'sent' | 'rejected' | 'failed';

/**
 * POSTs one body to the ingest function. Only the publishable key, in the `apikey`
 * header. 'rejected' (4xx other than auth/rate limit) means the body will never be
 * accepted and should be dropped; 'failed' means retry later.
 */
export async function postUsage(
  config: UsageConfig,
  body: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const res = await fetchImpl(`${config.url}/functions/v1/ingest`, {
      method: 'POST',
      headers: { apikey: config.publishableKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (res.ok) return 'sent';
    if (res.status >= 400 && res.status < 500 && res.status !== 401 && res.status !== 403 && res.status !== 429) {
      return 'rejected';
    }
    return 'failed';
  } catch {
    return 'failed';
  } finally {
    clearTimeout(timer);
  }
}

export function eventsBody(installId: string, app: UsageAppInfo, events: QueuedEvent[]) {
  return { installId, app, events };
}

export function forgetBody(installId: string) {
  return { installId, forget: true as const };
}
