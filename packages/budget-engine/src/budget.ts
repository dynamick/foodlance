import type { MealType } from './types';

/**
 * Relative weight of each meal in the daily budget. Hypothesis to be calibrated:
 * the design doc's 25/35/30/10 split, with the 10% snack share divided between
 * the morning snack and the afternoon one.
 */
export const DEFAULT_MEAL_WEIGHTS: Readonly<Record<MealType, number>> = {
  colazione: 0.2,
  spuntino: 0.075,
  pranzo: 0.35,
  merenda: 0.075,
  cena: 0.3,
};

export interface MealBudgetInput {
  dailyTargetKcal: number;
  consumedTodayKcal: number;
  /** Kcal the user has already committed to future meals (e.g. "dinner out tonight"). */
  declaredPlannedKcal?: number;
  currentMeal: MealType;
  /** Meals still to be eaten today, including the current one. */
  remainingMeals: readonly MealType[];
  weights?: Readonly<Record<MealType, number>>;
}

function assertNonNegative(name: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative finite number`);
  }
}

/** Daily kcal still available after what was eaten and what was declared for later. */
export function remainingDailyKcal(input: Pick<MealBudgetInput, 'dailyTargetKcal' | 'consumedTodayKcal' | 'declaredPlannedKcal'>): number {
  const declared = input.declaredPlannedKcal ?? 0;
  assertNonNegative('dailyTargetKcal', input.dailyTargetKcal);
  assertNonNegative('consumedTodayKcal', input.consumedTodayKcal);
  assertNonNegative('declaredPlannedKcal', declared);
  return input.dailyTargetKcal - input.consumedTodayKcal - declared;
}

/**
 * Per-meal budget: the positive remainder of the day, split across the remaining
 * meals proportionally to their weights. A negative remainder yields 0, never a penalty.
 */
export function computeMealBudget(input: MealBudgetInput): number {
  const weights = input.weights ?? DEFAULT_MEAL_WEIGHTS;
  if (!input.remainingMeals.includes(input.currentMeal)) {
    throw new Error('remainingMeals must include currentMeal');
  }
  const remaining = Math.max(0, remainingDailyKcal(input));
  const totalWeight = input.remainingMeals.reduce((sum, m) => sum + weights[m], 0);
  if (totalWeight <= 0) return 0;
  return Math.round((remaining * weights[input.currentMeal]) / totalWeight);
}
