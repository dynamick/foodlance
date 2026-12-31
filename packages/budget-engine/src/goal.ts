/*
 * Guide phase 2: daily kcal from a weight goal, safety limits and weight progress.
 *
 * Sources and assumptions (to be validated by a nutrition professional):
 * - Resting energy: Mifflin-St Jeor equation (1990), widely used in practice.
 * - Activity factors: the common 1.2 / 1.375 / 1.55 / 1.725 multipliers.
 * - ~7700 kcal per kg of body weight: a common approximation, not an exact value.
 * - Healthy BMI lower bound 18.5 (WHO underweight threshold).
 * - Minimum daily target and maximum deficit share: product hypotheses.
 */

export type Sex = 'female' | 'male' | 'unspecified';
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active';
export type Pace = 'slow' | 'normal';

export const ACTIVITY_FACTORS: Readonly<Record<Activity, number>> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
};

export const PACE_KG_PER_WEEK: Readonly<Record<Pace, number>> = { slow: 0.25, normal: 0.5 };

export const KCAL_PER_KG = 7700;
export const MIN_HEALTHY_BMI = 18.5;
/** Never suggest a daily target below this (product hypothesis). */
export const MIN_GOAL_KCAL = 1200;
/** The deficit never exceeds this share of the estimated need (product hypothesis). */
export const MAX_DEFICIT_SHARE = 0.25;

/** Accepted input ranges; outside them the app asks to check the value. */
export const LIMITS = {
  age: { min: 18, max: 100 },
  heightCm: { min: 120, max: 230 },
  weightKg: { min: 35, max: 300 },
} as const;

export interface BodyProfile {
  sex: Sex;
  age: number;
  heightCm: number;
  activity: Activity;
}

export interface WeightGoal {
  startKg: number;
  targetKg: number;
  pace: Pace;
  /** Local day the goal was set, YYYY-MM-DD. */
  startDay: string;
  /**
   * Personal adjustment accepted at a check-in (phase 3), in kcal/day: negative means
   * a slightly larger deficit. Bounded by ADJUST_LIMIT_KCAL and by the safety limits.
   */
  adjustKcal?: number;
  /** Day of the last check-in answer, so the question is not repeated too often. */
  lastCheckInDay?: string;
}

export interface WeighIn {
  /** Local day, YYYY-MM-DD; one weigh-in per day. */
  day: string;
  kg: number;
}

/** Mifflin-St Jeor resting energy, kcal/day. "unspecified" uses the midpoint of the two sex terms. */
export function restingKcal(profile: BodyProfile, weightKg: number): number {
  const sexTerm = profile.sex === 'male' ? 5 : profile.sex === 'female' ? -161 : -78;
  return 10 * weightKg + 6.25 * profile.heightCm - 5 * profile.age + sexTerm;
}

export function dailyNeedKcal(profile: BodyProfile, weightKg: number): number {
  return restingKcal(profile, weightKg) * ACTIVITY_FACTORS[profile.activity];
}

export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return weightKg / (m * m);
}

/** Lowest target weight the app accepts for this height (BMI 18.5), rounded up to 0.1 kg. */
export function minHealthyWeightKg(heightCm: number): number {
  const m = heightCm / 100;
  return Math.ceil(MIN_HEALTHY_BMI * m * m * 10) / 10;
}

export type GoalIssue =
  | 'age'
  | 'height'
  | 'weight'
  | 'targetWeight'
  | 'minor'
  | 'targetBelowHealthy';

const inRange = (v: number, r: { min: number; max: number }) => Number.isFinite(v) && v >= r.min && v <= r.max;

/** What prevents computing a goal; an empty list means the goal can be set. */
export function goalIssues(profile: BodyProfile, currentKg: number, targetKg: number): GoalIssue[] {
  const issues: GoalIssue[] = [];
  if (Number.isFinite(profile.age) && profile.age > 0 && profile.age < LIMITS.age.min) issues.push('minor');
  else if (!inRange(profile.age, LIMITS.age)) issues.push('age');
  if (!inRange(profile.heightCm, LIMITS.heightCm)) issues.push('height');
  if (!inRange(currentKg, LIMITS.weightKg)) issues.push('weight');
  if (!inRange(targetKg, LIMITS.weightKg)) issues.push('targetWeight');
  else if (inRange(profile.heightCm, LIMITS.heightCm) && targetKg < minHealthyWeightKg(profile.heightCm)) {
    issues.push('targetBelowHealthy');
  }
  return issues;
}

export interface GoalKcal {
  /** Estimated daily need at the current weight. */
  needKcal: number;
  /** Daily deficit actually applied (0 when maintaining). */
  deficitKcal: number;
  /** Suggested daily target, rounded to 10 kcal. */
  targetKcal: number;
  /** Which safety limit, if any, reduced the deficit. */
  limitedBy: 'minimum' | 'maxDeficit' | null;
  maintaining: boolean;
}

/**
 * Daily target for a weight-loss goal: need minus the deficit of the chosen pace,
 * reduced by the safety limits. At or below the target weight it is the need itself.
 */
export function goalDailyKcal(
  profile: BodyProfile,
  currentKg: number,
  goal: Pick<WeightGoal, 'targetKg' | 'pace' | 'adjustKcal'>,
): GoalKcal {
  const need = dailyNeedKcal(profile, currentKg);
  const maintaining = currentKg <= goal.targetKg;
  const wanted = maintaining ? 0 : (PACE_KG_PER_WEEK[goal.pace] * KCAL_PER_KG) / 7 - (goal.adjustKcal ?? 0);

  let deficit = Math.max(0, wanted);
  let limitedBy: GoalKcal['limitedBy'] = null;
  if (deficit > need * MAX_DEFICIT_SHARE) {
    deficit = need * MAX_DEFICIT_SHARE;
    limitedBy = 'maxDeficit';
  }
  if (need - deficit < MIN_GOAL_KCAL) {
    deficit = Math.max(0, need - MIN_GOAL_KCAL);
    limitedBy = 'minimum';
  }
  const round10 = (v: number) => Math.round(v / 10) * 10;
  return {
    needKcal: round10(need),
    deficitKcal: round10(deficit),
    targetKcal: round10(need - deficit),
    limitedBy,
    maintaining,
  };
}

/** Whole days from a to b (YYYY-MM-DD), b - a. */
export function daysBetween(a: string, b: string): number {
  const t = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
  return Math.round((t(b) - t(a)) / 86_400_000);
}

export interface WeightProgress {
  latest: WeighIn | null;
  /** Start weight minus latest weight (positive = lost). */
  lostKg: number;
  /** What the chosen pace would have lost by today. */
  expectedLostKg: number;
  /** Latest weight minus target, never negative. */
  leftKg: number;
  /** Weeks to the target at the chosen pace, rounded up; 0 when reached. */
  weeksLeft: number;
  reached: boolean;
  /** No weigh-in in the last 7 days. */
  weighInDue: boolean;
}

/** Weekly check: weigh-ins sorted or not, the latest one counts. */
export function weightProgress(goal: WeightGoal, weighIns: readonly WeighIn[], today: string): WeightProgress {
  const latest = weighIns.reduce<WeighIn | null>((best, w) => (!best || w.day > best.day ? w : best), null);
  const current = latest?.kg ?? goal.startKg;
  const leftKg = Math.max(0, Math.round((current - goal.targetKg) * 10) / 10);
  const weeks = Math.max(0, daysBetween(goal.startDay, today)) / 7;
  return {
    latest,
    lostKg: Math.round((goal.startKg - current) * 10) / 10,
    expectedLostKg: Math.round(Math.min(goal.startKg - goal.targetKg, PACE_KG_PER_WEEK[goal.pace] * weeks) * 10) / 10,
    leftKg,
    weeksLeft: leftKg === 0 ? 0 : Math.ceil(leftKg / PACE_KG_PER_WEEK[goal.pace]),
    reached: leftKg === 0,
    weighInDue: !latest || daysBetween(latest.day, today) >= 7,
  };
}
