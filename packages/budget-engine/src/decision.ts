import { assertValidRange, recommendPortion, type PortionRecommendation } from './portion';
import type { KcalRange } from './types';

/**
 * Smallest share ever suggested. When the meal budget is used up the app does not
 * say "don't eat": it suggests a small portion in a neutral tone (design doc §3.1).
 */
export const MIN_PORTION_PERCENT = 25;

/**
 * A share of the plate that can be served without measuring: a fraction people
 * can eyeball with a spoon or a knife. `key` is stable for the UI; the wording
 * belongs to the app.
 */
export type PortionKey = 'all' | 'mostly' | 'threeQuarters' | 'twoThirds' | 'half' | 'third' | 'quarter';

export interface PracticalPortion {
  key: PortionKey;
  /** Share of the plate, 0..1. */
  share: number;
}

/**
 * Practical fractions, largest first. 'mostly' covers "a few forkfuls less"
 * (product hypothesis: 90% is close enough to the whole plate to say it so).
 */
const PRACTICAL_PORTIONS: readonly PracticalPortion[] = [
  { key: 'mostly', share: 0.9 },
  { key: 'threeQuarters', share: 0.75 },
  { key: 'twoThirds', share: 2 / 3 },
  { key: 'half', share: 0.5 },
  { key: 'third', share: 1 / 3 },
  { key: 'quarter', share: 0.25 },
];

/**
 * Snaps an exact share to the largest practical fraction that does not exceed
 * it, so following the advice never goes over the budget. Never below a quarter.
 */
export function practicalPortion(ratio: number): PracticalPortion {
  if (!Number.isFinite(ratio)) throw new RangeError('ratio must be a finite number');
  if (ratio >= 1) return { key: 'all', share: 1 };
  // Small epsilon so 2/3 computed from kcal values still counts as two thirds.
  const match = PRACTICAL_PORTIONS.find((p) => ratio + 1e-9 >= p.share);
  return match ?? { key: 'quarter', share: 0.25 };
}

export interface PlateDecision extends PortionRecommendation {
  /** The advice as a fraction that can be served by eye. */
  portion: PracticalPortion;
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
 * Decision shown in state 2: recommended share of the plate, snapped to a
 * practical fraction, and the kcal it implies. `budgetKcal` is what is left for the current meal (planned - eaten).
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
      portion: { key: 'quarter', share },
      budgetKcal: budget,
      minimal: true,
      portionKcal: scaleRange(plate, share),
    };
  }

  // The logged kcal follow the practical fraction the user is told to serve,
  // not the exact ratio, so what is recorded matches what was suggested.
  const portion = rec.message === 'fits' ? { key: 'all' as const, share: 1 } : practicalPortion(rec.ratio);
  return {
    ...rec,
    percent: Math.round(portion.share * 100),
    portion,
    budgetKcal: budget,
    minimal: false,
    portionKcal: scaleRange(plate, portion.share),
  };
}

/** Applies a quick-question answer (e.g. "Senza parmigiano?") to the estimate. */
export function adjustRange(range: KcalRange, delta: KcalRange): KcalRange {
  const min = Math.max(0, range.min + delta.min);
  const max = Math.max(min, range.max + delta.max);
  return { min, max };
}
