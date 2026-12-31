import { daysBetween, weightProgress, type WeighIn, type WeightGoal } from './goal';
import { addDays, dayVerdict, type DayTotal, type WeekDayVerdict } from './week';

/*
 * Long view: past weeks (Monday to Sunday) and the journey to the weight goal.
 * As in the weekly balance, past days are judged against today's target.
 */

export type HistoryDayVerdict = WeekDayVerdict | 'future';

export interface WeekHistory {
  /** Monday and Sunday of the week, YYYY-MM-DD. */
  start: string;
  end: string;
  days: { day: string; verdict: HistoryDayVerdict }[];
  /** Past days with something logged (today excluded), and how many were in line. */
  loggedDays: number;
  inLineDays: number;
  /** Average kcal per logged day; null when nothing was logged. */
  avgKcal: number | null;
  /** Latest weigh-in of the week, and its change from the previous week with one. */
  weightKg: number | null;
  weightChangeKg: number | null;
}

/** Monday of the week containing `day`. */
export function mondayOf(day: string): string {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(day, -((weekday + 6) % 7));
}

/**
 * The last `count` weeks, newest first (the current week first, partial). Older weeks
 * with neither meals nor weigh-ins are dropped from the end.
 */
export function summarizeWeeks(
  pastTotals: readonly DayTotal[],
  todayEatenKcal: number,
  today: string,
  targetKcal: number,
  weighIns: readonly WeighIn[],
  count = 12,
): WeekHistory[] {
  const eaten = new Map(pastTotals.map((d) => [d.day, d.eatenKcal]));
  const weeks: WeekHistory[] = [];
  const thisMonday = mondayOf(today);

  for (let w = 0; w < count; w++) {
    const start = addDays(thisMonday, -7 * w);
    const end = addDays(start, 6);
    const days: WeekHistory['days'] = [];
    let logged = 0;
    let inLine = 0;
    let total = 0;
    for (let i = 0; i < 7; i++) {
      const day = addDays(start, i);
      if (day > today) {
        days.push({ day, verdict: 'future' });
        continue;
      }
      if (day === today) {
        days.push({ day, verdict: 'today' });
        continue;
      }
      const kcal = eaten.get(day) ?? 0;
      const verdict = dayVerdict(kcal, targetKcal);
      days.push({ day, verdict });
      if (verdict === 'none') continue;
      logged++;
      total += kcal;
      if (verdict === 'inLine') inLine++;
    }
    const inWeek = weighIns.filter((x) => x.day >= start && x.day <= end);
    const latest = inWeek.reduce<WeighIn | null>((b, x) => (!b || x.day > b.day ? x : b), null);
    weeks.push({
      start,
      end,
      days,
      loggedDays: logged,
      inLineDays: inLine,
      avgKcal: logged > 0 ? Math.round(total / logged / 10) * 10 : null,
      weightKg: latest?.kg ?? null,
      weightChangeKg: null,
    });
  }

  // Change from the previous (older) week that has a weigh-in.
  for (let i = 0; i < weeks.length; i++) {
    const week = weeks[i]!;
    if (week.weightKg === null) continue;
    const older = weeks.slice(i + 1).find((x) => x.weightKg !== null);
    if (older?.weightKg != null) week.weightChangeKg = Math.round((week.weightKg - older.weightKg) * 10) / 10;
  }

  // Drop empty weeks at the old end (keep the current week even if empty).
  let last = weeks.length - 1;
  while (last > 0 && weeks[last]!.loggedDays === 0 && weeks[last]!.weightKg === null) last--;
  return weeks.slice(0, last + 1);
}

export interface GoalJourney {
  startKg: number;
  targetKg: number;
  currentKg: number;
  /** Share of the way done and expected by now at the chosen pace, 0..1. */
  doneShare: number;
  expectedShare: number;
  lostKg: number;
  totalKg: number;
  /** Weeks since the goal was set. */
  weeksSinceStart: number;
  /** Estimated day of arrival at the chosen pace; null when already reached. */
  etaDay: string | null;
  reached: boolean;
}

export function goalJourney(goal: WeightGoal, weighIns: readonly WeighIn[], today: string): GoalJourney {
  const p = weightProgress(goal, weighIns, today);
  const totalKg = Math.round((goal.startKg - goal.targetKg) * 10) / 10;
  const share = (kg: number) => (totalKg > 0 ? Math.min(1, Math.max(0, kg / totalKg)) : 1);
  return {
    startKg: goal.startKg,
    targetKg: goal.targetKg,
    currentKg: p.latest?.kg ?? goal.startKg,
    doneShare: p.reached ? 1 : share(p.lostKg),
    expectedShare: share(p.expectedLostKg),
    lostKg: p.lostKg,
    totalKg,
    weeksSinceStart: Math.floor(Math.max(0, daysBetween(goal.startDay, today)) / 7),
    etaDay: p.reached ? null : addDays(today, p.weeksLeft * 7),
    reached: p.reached,
  };
}
