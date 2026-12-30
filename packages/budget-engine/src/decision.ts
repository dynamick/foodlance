import { assertValidRange, recommendPortion, type PortionRecommendation } from './portion';
import type { KcalRange } from './types';

/**
 * Smallest share ever suggested. When the meal budget is used up the app does not
 * say "don't eat": it suggests a small portion in a neutral tone (design doc §3.1).
 */
export const MIN_PORTION_PERCENT = 25;

export interface PlateDecision extends PortionRecommendation {
  /** Budget still available for this meal when the decision was made. */
  budgetKcal: number;
  /** True when the budget was too small and the minimum portion was applied. */
  minimal: boolean;
  /** Estimate of what the user eats by following the advice. */
  portionKcal: KcalRange;
}

export function scaleRange(range: KcalRange, share: number): KcalRange {
  return { min: Math.round(range.min * share), max: Math.round(range.max * share) };
}

/**
 * Decision shown in state 2: recommended share of the plate and the kcal it
 * implies. `budgetKcal` is what is left for the current meal (planned - eaten).
 */
export function decidePlate(budgetKcal: number, plate: KcalRange): PlateDecision {
  assertValidRange(plate);
  const budget = Math.max(0, Number.isFinite(budgetKcal) ? budgetKcal : 0);
  const rec = recommendPortion(budget, plate);

  if (rec.message !== 'fits' && rec.percent < MIN_PORTION_PERCENT) {
    const share = MIN_PORTION_PERCENT / 100;
    return {
      ...rec,
      ratio: share,
      percent: MIN_PORTION_PERCENT,
      budgetKcal: budget,
      minimal: true,
      portionKcal: scaleRange(plate, share),
    };
  }

  return { ...rec, budgetKcal: budget, minimal: false, portionKcal: scaleRange(plate, rec.percent / 100) };
}

/** Applies a quick-question answer (e.g. "Senza parmigiano?") to the estimate. */
export function adjustRange(range: KcalRange, delta: KcalRange): KcalRange {
  const min = Math.max(0, range.min + delta.min);
  const max = Math.max(min, range.max + delta.max);
  return { min, max };
}
