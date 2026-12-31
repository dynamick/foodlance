import type { KcalRange } from '@foodlance/budget-engine';
import type { Image } from 'react-native-nitro-image';
import { DISH_TABLE } from './dishTable';
import { classifyDish, type Prediction } from './foodClassifier';

/** One answer of a quick question, with its effect on the estimate. */
export interface QuickAnswer {
  label: string;
  delta: KcalRange;
}

/**
 * At most one quick question per plate (design doc §4). It never blocks the flow:
 * if ignored, the estimate stays as it is.
 */
export interface QuickQuestion {
  text: string;
  answers: QuickAnswer[];
}

export interface PlateEstimate {
  name: string;
  kcal: KcalRange;
  /** False when the model is unsure or the dish is not in the kcal table. */
  recognized: boolean;
  question?: QuickQuestion;
}

/**
 * Minimum model score to trust a dish. Product assumption, tuned on a first handful
 * of real photos (a plate of spaghetti scored 0.85, a whole apple came out as
 * "apple pie" at 0.33): below it the user gets the generic estimate instead of a
 * confident wrong name. To revisit with more photos.
 */
export const MIN_CONFIDENCE = 0.4;

/**
 * Generic range when the dish is not recognized. Product assumption (not from a
 * dataset): a wide single-plate range, so the advice stays cautious.
 */
export const UNKNOWN_PLATE: KcalRange = { min: 300, max: 700 };

const UNKNOWN: PlateEstimate = { name: 'Piatto non riconosciuto', kcal: UNKNOWN_PLATE, recognized: false };

/** Picks the best prediction that is confident enough and has kcal data. */
export function pickDish(predictions: Prediction[]): PlateEstimate {
  for (const p of predictions) {
    if (p.score < MIN_CONFIDENCE) break;
    const entry = DISH_TABLE[p.labelId];
    if (entry) return { name: entry.name, kcal: entry.kcal, recognized: true };
  }
  return UNKNOWN;
}

/**
 * On-device estimate of the captured still: dish name from the food model, kcal
 * range from the USDA-based table. `photo` is null in voice-only mode or when the
 * capture failed; any inference error also falls back to the generic estimate.
 */
export async function estimatePlate(photo: Image | null): Promise<PlateEstimate> {
  if (!photo) return UNKNOWN;
  try {
    return pickDish(await classifyDish(photo));
  } catch {
    // Only the error kind: the photo and the dish are never logged.
    console.warn('[vision] inference failed');
    return UNKNOWN;
  }
}
