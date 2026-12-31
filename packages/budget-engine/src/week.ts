import { daysBetween } from './goal';
import { DAY_TOLERANCE, LOW_DAY_RATIO } from './guidance';

/*
 * Guide phase 3: the week matters more than a single day. Product hypotheses, to be
 * validated by a nutrition professional:
 * - past days are judged against today's daily target (targets are not stored per day);
 * - an excess over the last days is recovered slowly: at most 100 kcal a day, spread
 *   over about 3 days. Never a fast or a skipped meal.
 */

export const RECOVERY_MAX_PER_DAY = 100;
export const RECOVERY_SPREAD_DAYS = 3;

export interface DayTotal {
  /** Local day, YYYY-MM-DD. */
  day: string;
  eatenKcal: number;
}

/** none: nothing logged that day (unknown, not counted). */
export type WeekDayVerdict = 'inLine' | 'over' | 'low' | 'none' | 'today';

export interface WeekSummary {
  /** The last 7 days, oldest first, today last. */
  days: { day: string; eatenKcal: number; verdict: WeekDayVerdict }[];
  /** Past days with something logged, and how many of them were in line. */
  loggedDays: number;
  inLineDays: number;
  /** Sum over logged past days of (eaten − target); positive means above. */
  balanceKcal: number;
  /** kcal taken off today's target to recover a positive balance, ≥ 0. */
  recoveryKcal: number;
}

export function addDays(day: string, n: number): string {
  const d = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)) + n));
  return d.toISOString().slice(0, 10);
}

export function dayVerdict(eatenKcal: number, targetKcal: number): Exclude<WeekDayVerdict, 'today'> {
  if (eatenKcal <= 0) return 'none';
  if (eatenKcal > targetKcal * (1 + DAY_TOLERANCE)) return 'over';
  if (eatenKcal < targetKcal * LOW_DAY_RATIO) return 'low';
  return 'inLine';
}

/** Rolling 7 days ending today. `past` may contain any days; only the previous 6 count. */
export function summarizeWeek(
  past: readonly DayTotal[],
  today: string,
  todayEatenKcal: number,
  targetKcal: number,
): WeekSummary {
  const byDay = new Map(past.map((d) => [d.day, d.eatenKcal]));
  const days: WeekSummary['days'] = [];
  let loggedDays = 0;
  let inLineDays = 0;
  let balanceKcal = 0;

  for (let i = 6; i >= 1; i--) {
    const day = addDays(today, -i);
    const eaten = byDay.get(day) ?? 0;
    const verdict = dayVerdict(eaten, targetKcal);
    days.push({ day, eatenKcal: eaten, verdict });
    if (verdict === 'none') continue;
    loggedDays++;
    if (verdict === 'inLine') inLineDays++;
    balanceKcal += eaten - targetKcal;
  }
  days.push({ day: today, eatenKcal: todayEatenKcal, verdict: 'today' });

  const recoveryKcal =
    balanceKcal > 0 ? Math.min(RECOVERY_MAX_PER_DAY, Math.round(balanceKcal / RECOVERY_SPREAD_DAYS / 10) * 10) : 0;
  return { days, loggedDays, inLineDays, balanceKcal: Math.round(balanceKcal), recoveryKcal };
}

/*
 * Adaptive goal: every few weeks compare the real weight trend with the expected one
 * and propose (never apply silently) a 100 kcal change. Thresholds are hypotheses.
 */

export const CHECK_IN_MIN_DAYS = 21;
export const ADJUST_STEP_KCAL = 100;
/** The total personal adjustment stays within ±200 kcal/day. */
export const ADJUST_LIMIT_KCAL = 200;

export interface CheckIn {
  kind: 'slower' | 'faster';
  /** Weight lost between the two weigh-ins compared, and what the pace expected. */
  lostKg: number;
  expectedKg: number;
  weeks: number;
}

/**
 * Compares the latest weigh-in with one at least 3 weeks older. Returns a proposal when
 * the loss is under half or over 1.5 times the expected one; null otherwise, or when
 * asked in the last 3 weeks, or when the goal is reached.
 */
export function goalCheckIn(
  goal: { targetKg: number; pace: 'slow' | 'normal'; lastCheckInDay?: string; adjustKcal?: number },
  weighIns: readonly { day: string; kg: number }[],
  today: string,
  paceKgPerWeek: number,
): CheckIn | null {
  if (goal.lastCheckInDay && daysBetween(goal.lastCheckInDay, today) < CHECK_IN_MIN_DAYS) return null;
  const sorted = [...weighIns].sort((a, b) => (a.day < b.day ? 1 : -1));
  const latest = sorted[0];
  if (!latest || latest.kg <= goal.targetKg) return null;
  const ref = sorted.find((w) => daysBetween(w.day, latest.day) >= CHECK_IN_MIN_DAYS);
  if (!ref) return null;

  const weeks = daysBetween(ref.day, latest.day) / 7;
  const lostKg = Math.round((ref.kg - latest.kg) * 10) / 10;
  const expectedKg = Math.round(paceKgPerWeek * weeks * 10) / 10;
  const adjust = goal.adjustKcal ?? 0;
  if (lostKg < expectedKg / 2 && adjust > -ADJUST_LIMIT_KCAL) return { kind: 'slower', lostKg, expectedKg, weeks };
  if (lostKg > expectedKg * 1.5 && adjust < ADJUST_LIMIT_KCAL) return { kind: 'faster', lostKg, expectedKg, weeks };
  return null;
}
