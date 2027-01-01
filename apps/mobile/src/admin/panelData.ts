// Admin panel data (admin plan phase 5). Pure module, tested with Node.
//
// Parses what public.admin_stats / public.admin_flag_history / feature_flags
// return, defensively: anything unexpected becomes "no data", never a crash.
// The server hides counts from 1 to 4 (null); the panel shows them as "meno di 5".

/** A count as sent by the server: null means hidden (1–4) or not available. */
export type Count = number | null;

export interface DailyRow {
  day: string;
  active: Count;
  newInstalls: Count;
  events: Record<string, Count>;
  recognition: Record<string, Count>;
}

export interface Retention {
  cohort: Count;
  returnedPct: number | null;
}

export interface AdminStats {
  generatedAt: string | null;
  active: { day: Count; week: Count; month: Count };
  installsTotal: Count;
  daily: DailyRow[];
  retention: { d1: Retention; d7: Retention; d30: Retention };
  platforms: Record<string, Count>;
  versions: Record<string, Count>;
}

export interface FlagRow {
  key: string;
  enabled: boolean;
  description: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface FlagChange {
  flagKey: string;
  oldEnabled: boolean | null;
  newEnabled: boolean;
  changedBy: string | null;
  changedAt: string;
}

function obj(v: unknown): Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function count(v: unknown): Count {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
}

function str(v: unknown): string | null {
  return typeof v === 'string' ? v : null;
}

function counts(v: unknown): Record<string, Count> {
  const out: Record<string, Count> = {};
  for (const [k, value] of Object.entries(obj(v))) out[k] = count(value);
  return out;
}

function retention(v: unknown): Retention {
  const o = obj(v);
  const pct = count(o.returned_pct);
  return { cohort: count(o.cohort), returnedPct: pct === null ? null : Math.min(100, pct) };
}

export function parseAdminStats(raw: unknown): AdminStats {
  const o = obj(raw);
  const active = obj(o.active);
  const ret = obj(o.retention);
  const daily = Array.isArray(o.daily) ? o.daily : [];
  return {
    generatedAt: str(o.generated_at),
    active: { day: count(active.day), week: count(active.week), month: count(active.month) },
    installsTotal: count(o.installs_total),
    daily: daily
      .map(obj)
      .filter((d) => typeof d.day === 'string')
      .map((d) => ({
        day: d.day as string,
        active: count(d.active),
        newInstalls: count(d.new),
        events: counts(d.events),
        recognition: counts(d.recognition),
      }))
      .sort((a, b) => a.day.localeCompare(b.day)),
    retention: { d1: retention(ret.d1), d7: retention(ret.d7), d30: retention(ret.d30) },
    platforms: counts(o.platforms),
    versions: counts(o.versions),
  };
}

export function parseFlags(raw: unknown): FlagRow[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(obj)
    .filter((f) => typeof f.key === 'string' && typeof f.enabled === 'boolean')
    .map((f) => ({
      key: f.key as string,
      enabled: f.enabled as boolean,
      description: str(f.description) ?? '',
      updatedAt: str(f.updated_at),
      updatedBy: str(f.updated_by),
    }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

export function parseFlagHistory(raw: unknown): FlagChange[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(obj)
    .filter((c) => typeof c.flag_key === 'string' && typeof c.new_enabled === 'boolean' && typeof c.changed_at === 'string')
    .map((c) => ({
      flagKey: c.flag_key as string,
      oldEnabled: typeof c.old_enabled === 'boolean' ? c.old_enabled : null,
      newEnabled: c.new_enabled as boolean,
      changedBy: str(c.changed_by),
      changedAt: c.changed_at as string,
    }));
}

/** Thousands with a dot, as in Italian, independent of the device's Intl data. */
export function formatInt(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** "12" or "meno di 5". */
export function formatCount(n: Count, zeroWhenMissing = false): string {
  if (n === null) return zeroWhenMissing ? '0' : 'meno di 5';
  return formatInt(n);
}

/**
 * Sum of a series where hidden values stay unknown: returns the known total and
 * whether some days were hidden (so the total is a lower bound).
 */
export function sumCounts(values: Count[]): { total: number; partial: boolean } {
  let total = 0;
  let partial = false;
  for (const v of values) {
    if (v === null) partial = true;
    else total += v;
  }
  return { total, partial };
}

export function formatSum(values: Count[]): string {
  const { total, partial } = sumCounts(values);
  if (partial && total === 0) return 'meno di 5 al giorno';
  return partial ? `almeno ${formatInt(total)}` : formatInt(total);
}

/** Totals per event name over the rows (see sumCounts for hidden values). */
export function eventTotals(rows: DailyRow[]): Record<string, { total: number; partial: boolean }> {
  const names = new Set(rows.flatMap((r) => Object.keys(r.events)));
  const out: Record<string, { total: number; partial: boolean }> = {};
  for (const name of names) out[name] = sumCounts(rows.map((r) => (name in r.events ? r.events[name]! : 0)));
  return out;
}

/**
 * Share of logged dishes recognized by the models, in percent, over the rows.
 * Null when any part is hidden or there are no dishes: no guessing.
 */
export function recognitionRate(rows: DailyRow[]): number | null {
  let recognized = 0;
  let all = 0;
  for (const r of rows) {
    for (const [detail, n] of Object.entries(r.recognition)) {
      if (n === null) return null;
      all += n;
      if (detail === 'recognized') recognized += n;
    }
  }
  return all === 0 ? null : Math.round((100 * recognized) / all);
}

/** Bar heights 0..1 for a series; hidden values are drawn as a stub, not as zero. */
export function barScale(values: Count[]): { ratio: number; hidden: boolean }[] {
  const max = Math.max(0, ...values.map((v) => v ?? 0));
  return values.map((v) => (v === null ? { ratio: 0, hidden: true } : { ratio: max === 0 ? 0 : v / max, hidden: false }));
}

/** "1 gen", Italian short date from YYYY-MM-DD. */
export function shortDay(day: string): string {
  const months = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  if (!m) return day;
  return `${Number(m[3])} ${months[Number(m[2]) - 1] ?? ''}`.trim();
}

/** "1 gen, 14:05" in local time from an ISO timestamp. */
export function shortDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const day = shortDay(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  return `${day}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Who changed a flag, without showing ids: "tu", "un altro admin" or "sistema". */
export function authorLabel(userId: string | null, me: string | null): string {
  if (!userId) return 'sistema';
  return userId === me ? 'tu' : 'un altro admin';
}

export const EVENT_LABELS: Record<string, string> = {
  app_open: 'Aperture dell’app',
  dish_logged: 'Piatti registrati',
  eaten_updated: '“Ne hai mangiato meno?”',
  goal_set: 'Obiettivi impostati',
  weigh_in: 'Pesate',
  reminder_enabled: 'Promemoria attivati',
};

export const RECOGNITION_LABELS: Record<string, string> = {
  recognized: 'Riconosciuti',
  candidate: 'Scelti tra le proposte',
  list: 'Scelti dalla lista',
};
