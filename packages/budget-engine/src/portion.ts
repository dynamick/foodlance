import type { KcalRange, TrafficLight } from './types';

export type PortionMessage = 'fits' | 'near' | 'portion';

export interface PortionRecommendation {
  /** Share of the plate the user can eat, 0..1. */
  ratio: number;
  /** Ratio as a percentage, rounded down to a multiple of 5 for readability. */
  percent: number;
  light: TrafficLight;
  /**
   * 'fits': whole plate within budget.
   * 'near': budget falls inside the estimate range.
   * 'portion': even the lower estimate exceeds the budget, suggest a share.
   */
  message: PortionMessage;
}

export function assertValidRange(range: KcalRange): void {
  if (!Number.isFinite(range.min) || !Number.isFinite(range.max) || range.min < 0 || range.max < range.min) {
    throw new RangeError('Invalid kcal range: expected 0 <= min <= max');
  }
}

/**
 * Recommends the share of the plate to eat. It uses the upper bound of the estimate
 * so the suggestion never overstates the available margin.
 */
export function recommendPortion(budgetKcal: number, plate: KcalRange): PortionRecommendation {
  assertValidRange(plate);
  if (!Number.isFinite(budgetKcal) || budgetKcal < 0) {
    throw new RangeError('budgetKcal must be a non-negative finite number');
  }

  const ratio = plate.max === 0 ? 1 : Math.min(1, budgetKcal / plate.max);
  const percent = Math.floor((ratio * 100) / 5) * 5;

  if (plate.max <= budgetKcal) return { ratio: 1, percent: 100, light: 'green', message: 'fits' };
  if (plate.min <= budgetKcal) return { ratio, percent, light: 'amber', message: 'near' };
  return { ratio, percent, light: 'amber', message: 'portion' };
}
