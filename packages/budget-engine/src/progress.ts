import type { KcalRange, TrafficLight } from './types';
import { assertValidRange } from './portion';

/** The progress bar scale is 140% of the planned kcal, so an overshoot stays visible. */
export const PROGRESS_SCALE = 1.4;

export type MealProgressStatus = 'notStarted' | 'under' | 'onPlan' | 'over';

export interface MealProgress {
  status: MealProgressStatus;
  /** eaten - planned; negative means under plan. */
  deltaKcal: number;
  /** Width of the filled bar, 0..1 of the bar length. */
  fillRatio: number;
  /** Position of the "planned" tick, 0..1 of the bar length. */
  plannedTickRatio: number;
  light: TrafficLight;
}

export function mealProgress(eatenKcal: number, plannedKcal: number): MealProgress {
  if (!Number.isFinite(eatenKcal) || eatenKcal < 0) throw new RangeError('eatenKcal must be >= 0');
  if (!Number.isFinite(plannedKcal) || plannedKcal <= 0) throw new RangeError('plannedKcal must be > 0');

  const scaleMax = plannedKcal * PROGRESS_SCALE;
  const deltaKcal = Math.round(eatenKcal - plannedKcal);
  let status: MealProgressStatus;
  if (eatenKcal === 0) status = 'notStarted';
  else if (deltaKcal > 0) status = 'over';
  else if (deltaKcal === 0) status = 'onPlan';
  else status = 'under';

  return {
    status,
    deltaKcal,
    fillRatio: Math.min(1, eatenKcal / scaleMax),
    plannedTickRatio: plannedKcal / scaleMax,
    light: status === 'over' ? 'amber' : 'green',
  };
}

/**
 * "Before vs after" reconciliation: kcal actually eaten given the served estimate
 * and the fraction left on the plate (0 = nothing left, 1 = untouched).
 */
export function ingestedKcal(served: KcalRange, residualFraction: number): KcalRange {
  assertValidRange(served);
  if (!Number.isFinite(residualFraction) || residualFraction < 0 || residualFraction > 1) {
    throw new RangeError('residualFraction must be between 0 and 1');
  }
  const eatenShare = 1 - residualFraction;
  return { min: Math.round(served.min * eatenShare), max: Math.round(served.max * eatenShare) };
}
