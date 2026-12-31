import type { KcalRange } from '@foodlance/budget-engine';
import type { Image } from 'react-native-nitro-image';
import { AIY_FOOD_DISHES, DISH_TABLE, IMAGENET_DISHES, type DishKey } from './dishTable';
import { classifyPhoto, type PhotoPredictions, type Prediction } from './foodClassifier';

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

/** A dish the user can pick with one tap. */
export interface DishOption {
  key: DishKey;
  name: string;
  kcal: KcalRange;
}

export interface PlateEstimate {
  name: string;
  kcal: KcalRange;
  /** False when the models are unsure or nothing they see is in the kcal table. */
  recognized: boolean;
  /** Other plausible dishes, best first, for a one-tap correction. Never includes the main one. */
  candidates: DishOption[];
  question?: QuickQuestion;
}

/**
 * Minimum model score to trust a dish. Product assumption, tuned on a first handful
 * of real photos (a plate of spaghetti scored 0.85, a whole apple came out as
 * "apple pie" at 0.33 in the food model): below it the user gets the generic
 * estimate and the candidates to tap. To revisit with more photos.
 */
export const MIN_CONFIDENCE = 0.4;

/** Minimum score for a dish to be offered as a one-tap candidate. Product assumption. */
export const MIN_CANDIDATE = 0.05;

/** At most this many candidates, so the chips fit on one or two lines. */
export const MAX_CANDIDATES = 4;

/**
 * Generic range when the dish is not recognized. Product assumption (not from a
 * dataset): a wide single-plate range, so the advice stays cautious.
 */
export const UNKNOWN_PLATE: KcalRange = { min: 300, max: 700 };

const UNKNOWN_NAME = 'Piatto non riconosciuto';

function option(key: DishKey): DishOption {
  const entry = DISH_TABLE[key];
  return { key, name: entry.name, kcal: { min: entry.kcal.min, max: entry.kcal.max } };
}

/**
 * Maps both models' predictions to dishes of the kcal table, keeping the best score
 * per dish, best first. Classes without kcal data are dropped.
 */
export function rankDishes(p: PhotoPredictions): { key: DishKey; score: number }[] {
  const best = new Map<DishKey, number>();
  const add = (list: Prediction[], map: Readonly<Record<number, DishKey>>) => {
    for (const { labelId, score } of list) {
      const key = map[labelId];
      if (key && score > (best.get(key) ?? 0)) best.set(key, score);
    }
  };
  add(p.food, AIY_FOOD_DISHES);
  add(p.general, IMAGENET_DISHES);
  return [...best.entries()].map(([key, score]) => ({ key, score })).sort((a, b) => b.score - a.score);
}

/** Main dish if confident enough, plus the other plausible ones as candidates. */
export function pickDish(p: PhotoPredictions): PlateEstimate {
  const ranked = rankDishes(p).filter((d) => d.score >= MIN_CANDIDATE);
  const [top] = ranked;
  if (top && top.score >= MIN_CONFIDENCE) {
    const main = option(top.key);
    return {
      name: main.name,
      kcal: main.kcal,
      recognized: true,
      candidates: ranked.slice(1, 1 + MAX_CANDIDATES).map((d) => option(d.key)),
    };
  }
  return {
    name: UNKNOWN_NAME,
    kcal: UNKNOWN_PLATE,
    recognized: false,
    candidates: ranked.slice(0, MAX_CANDIDATES).map((d) => option(d.key)),
  };
}

const UNKNOWN: PlateEstimate = { name: UNKNOWN_NAME, kcal: UNKNOWN_PLATE, recognized: false, candidates: [] };

/**
 * On-device estimate of the captured still: what it is from two models, kcal range
 * from the USDA-based table. `photo` is null in voice-only mode or when the capture
 * failed; any inference error also falls back to the generic estimate.
 */
export async function estimatePlate(photo: Image | null): Promise<PlateEstimate> {
  if (!photo) return UNKNOWN;
  try {
    return pickDish(await classifyPhoto(photo));
  } catch {
    // Only the error kind: the photo and the dish are never logged.
    console.warn('[vision] inference failed');
    return UNKNOWN;
  }
}
