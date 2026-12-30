import { computeMealBudget, DEFAULT_MEAL_WEIGHTS } from './budget';
import { mealProgress, type MealProgress } from './progress';
import { MEAL_TYPES, type KcalRange, type MealType } from './types';

/** A dish already logged today, tagged with the meal it belongs to. */
export interface LoggedDish {
  meal: MealType;
  kcal: KcalRange;
}

/** Single figure used for totals: the midpoint of the estimate range. */
export function kcalMidpoint(range: KcalRange): number {
  return Math.round((range.min + range.max) / 2);
}

export interface MealSummary {
  meal: MealType;
  eatenKcal: number;
  /** Budget planned for this meal, computed from what was eaten in the other meals. */
  plannedKcal: number;
  /** Null when the planned budget is 0 (day already over target). */
  progress: MealProgress | null;
}

/**
 * Summary of the current meal. The planned budget ignores the dishes of the current
 * meal itself, so it stays stable while the user keeps adding dishes to it.
 */
export function summarizeMeal(
  dishes: readonly LoggedDish[],
  currentMeal: MealType,
  dailyTargetKcal: number,
  weights: Readonly<Record<MealType, number>> = DEFAULT_MEAL_WEIGHTS,
): MealSummary {
  let eatenKcal = 0;
  let consumedElsewhere = 0;
  for (const d of dishes) {
    if (d.meal === currentMeal) eatenKcal += kcalMidpoint(d.kcal);
    else consumedElsewhere += kcalMidpoint(d.kcal);
  }

  const remainingMeals = MEAL_TYPES.slice(MEAL_TYPES.indexOf(currentMeal));
  const plannedKcal = computeMealBudget({
    dailyTargetKcal,
    consumedTodayKcal: consumedElsewhere,
    currentMeal,
    remainingMeals,
    weights,
  });

  return {
    meal: currentMeal,
    eatenKcal,
    plannedKcal,
    progress: plannedKcal > 0 ? mealProgress(eatenKcal, plannedKcal) : null,
  };
}
