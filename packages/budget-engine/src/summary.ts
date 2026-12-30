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

/**
 * - done: a past meal with something logged.
 * - skipped: a past meal with nothing logged; its share already moved to later meals.
 * - current: the meal of this moment.
 * - upcoming: a later meal, planned from what is left of the day.
 */
export type DayMealStatus = 'done' | 'skipped' | 'current' | 'upcoming';

export interface DayMeal {
  meal: MealType;
  status: DayMealStatus;
  eatenKcal: number;
  /** 0 for skipped meals: a skipped meal is not an error and has no target. */
  plannedKcal: number;
  progress: MealProgress | null;
}

export interface DaySummary {
  meals: DayMeal[];
  eatenKcal: number;
  /** What is left of the daily target, never negative. */
  remainingKcal: number;
}

/**
 * Whole-day view for the "Oggi" screen (design doc §4.1). Planned values:
 * - past meals: the budget they had at their time, i.e. computed from the meals
 *   before them only (an approximation of "fixed at decision time");
 * - current meal: exactly what the meal pill shows (summarizeMeal);
 * - later meals: what is left after the current meal (at least its plan),
 *   split by weight among the later meals.
 */
export function summarizeDay(
  dishes: readonly LoggedDish[],
  currentMeal: MealType,
  dailyTargetKcal: number,
  weights: Readonly<Record<MealType, number>> = DEFAULT_MEAL_WEIGHTS,
): DaySummary {
  const eatenBy = new Map<MealType, number>(MEAL_TYPES.map((m) => [m, 0]));
  for (const d of dishes) eatenBy.set(d.meal, (eatenBy.get(d.meal) ?? 0) + kcalMidpoint(d.kcal));
  const eatenOf = (m: MealType) => eatenBy.get(m) ?? 0;

  const currentIdx = MEAL_TYPES.indexOf(currentMeal);
  const meals: DayMeal[] = [];
  let consumedBefore = 0;

  MEAL_TYPES.forEach((meal, i) => {
    if (i >= currentIdx) return;
    const eaten = eatenOf(meal);
    if (eaten === 0) {
      meals.push({ meal, status: 'skipped', eatenKcal: 0, plannedKcal: 0, progress: null });
      return;
    }
    const planned = computeMealBudget({
      dailyTargetKcal,
      consumedTodayKcal: consumedBefore,
      currentMeal: meal,
      remainingMeals: MEAL_TYPES.slice(i),
      weights,
    });
    meals.push({
      meal,
      status: 'done',
      eatenKcal: eaten,
      plannedKcal: planned,
      progress: planned > 0 ? mealProgress(eaten, planned) : null,
    });
    consumedBefore += eaten;
  });

  const current = summarizeMeal(dishes, currentMeal, dailyTargetKcal, weights);
  meals.push({ ...current, status: 'current' });

  const later = MEAL_TYPES.slice(currentIdx + 1);
  const totalEaten = MEAL_TYPES.reduce((sum, m) => sum + eatenOf(m), 0);
  const eatenLater = later.reduce((sum, m) => sum + eatenOf(m), 0);
  // The current meal keeps at least its plan, even if not eaten yet.
  const committed = totalEaten - eatenLater - current.eatenKcal + Math.max(current.eatenKcal, current.plannedKcal);
  const leftForLater = Math.max(0, dailyTargetKcal - committed);
  const laterWeight = later.reduce((sum, m) => sum + weights[m], 0);
  for (const meal of later) {
    const planned = laterWeight > 0 ? Math.round((leftForLater * weights[meal]) / laterWeight) : 0;
    const eaten = eatenOf(meal);
    meals.push({
      meal,
      status: 'upcoming',
      eatenKcal: eaten,
      plannedKcal: planned,
      progress: planned > 0 ? mealProgress(eaten, planned) : null,
    });
  }

  return { meals, eatenKcal: totalEaten, remainingKcal: Math.max(0, dailyTargetKcal - totalEaten) };
}
