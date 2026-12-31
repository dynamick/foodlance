import { DEFAULT_MEAL_WEIGHTS } from './budget';
import type { DaySummary } from './summary';
import type { MealType } from './types';

/*
 * Guidance (phase 1): a verdict per meal and an assessment of the day, built on the
 * budgets the engine already computes. Every threshold below is a product
 * hypothesis, to be validated by a nutrition professional before release.
 */

/** A meal up to 10% over its plan still counts as "in line": estimates are ±20%. */
export const MEAL_TOLERANCE = 0.1;
/** The day counts as over target only beyond 5% of the daily target. */
export const DAY_TOLERANCE = 0.05;
/** With dinner logged, a day below 75% of the target counts as "ate little". */
export const LOW_DAY_RATIO = 0.75;
/** The current meal has "extra room" when its plan is 30% above its usual share. */
export const EXTRA_ROOM_RATIO = 1.3;

/**
 * - none: nothing logged in the meal yet.
 * - good: within the plan, tolerance included (thumbs up).
 * - over: beyond the plan. Never a penalty: the guidance suggests the next step.
 */
export type MealVerdict = 'none' | 'good' | 'over';

export function mealVerdict(eatenKcal: number, plannedKcal: number): MealVerdict {
  if (eatenKcal <= 0) return 'none';
  // With no budget left for the meal, anything eaten in it is over.
  if (plannedKcal <= 0) return 'over';
  return eatenKcal <= plannedKcal * (1 + MEAL_TOLERANCE) ? 'good' : 'over';
}

/**
 * - start: nothing logged today.
 * - onTrack: within the daily target so far.
 * - over: beyond the daily target (tolerance included).
 * - low: dinner logged and the day is well below the target: eating a bit more is fine.
 */
export type DayVerdict = 'start' | 'onTrack' | 'over' | 'low';

export interface DayGuidance {
  verdict: DayVerdict;
  /** What is left of the daily target, never negative. */
  remainingKcal: number;
  /** How far the day is above the target, never negative. */
  overKcal: number;
  /** Meals so far (past and current) with something logged, and how many were "good". */
  ratedMeals: number;
  goodMeals: number;
  /** The current meal, when something was logged in it and it went over its plan. */
  overMeal: { meal: MealType; overKcal: number } | null;
  /** The next meal with a budget, to plan around after an over meal. */
  next: { meal: MealType; plannedKcal: number } | null;
  /** Earlier meals were light: the current one can be fuller than usual. */
  extraRoom: boolean;
}

export function dayGuidance(
  day: DaySummary,
  dailyTargetKcal: number,
  weights: Readonly<Record<MealType, number>> = DEFAULT_MEAL_WEIGHTS,
): DayGuidance {
  const rated = day.meals.filter((m) => (m.status === 'done' || m.status === 'current') && m.eatenKcal > 0);
  const goodMeals = rated.filter((m) => mealVerdict(m.eatenKcal, m.plannedKcal) === 'good').length;
  const current = day.meals.find((m) => m.status === 'current');
  const upcoming = day.meals.filter((m) => m.status === 'upcoming');
  const nextMeal = upcoming.find((m) => m.plannedKcal > 0);

  const overKcal = Math.max(0, day.eatenKcal - dailyTargetKcal);
  let verdict: DayVerdict;
  if (day.eatenKcal === 0) verdict = 'start';
  else if (day.eatenKcal > dailyTargetKcal * (1 + DAY_TOLERANCE)) verdict = 'over';
  else if (
    current?.meal === 'cena' &&
    current.eatenKcal > 0 &&
    upcoming.length === 0 &&
    day.eatenKcal < dailyTargetKcal * LOW_DAY_RATIO
  )
    verdict = 'low';
  else verdict = 'onTrack';

  const overMeal =
    current && mealVerdict(current.eatenKcal, current.plannedKcal) === 'over'
      ? { meal: current.meal, overKcal: Math.max(0, current.eatenKcal - current.plannedKcal) }
      : null;

  const extraRoom =
    !!current &&
    current.eatenKcal === 0 &&
    current.plannedKcal >= dailyTargetKcal * weights[current.meal] * EXTRA_ROOM_RATIO;

  return {
    verdict,
    remainingKcal: day.remainingKcal,
    overKcal,
    ratedMeals: rated.length,
    goodMeals,
    overMeal,
    next: nextMeal ? { meal: nextMeal.meal, plannedKcal: nextMeal.plannedKcal } : null,
    extraRoom,
  };
}
