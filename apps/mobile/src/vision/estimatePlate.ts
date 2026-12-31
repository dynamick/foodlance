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

/**
 * - recognized: a dish of the kcal table, confident enough to show its estimate;
 * - unsure: maybe food, but no dish is confident enough;
 * - notFood: nothing in the photo looks like a dish of the table.
 * Only 'recognized' carries kcal: an unknown object never gets a made-up estimate.
 */
export type EstimateStatus = 'recognized' | 'unsure' | 'notFood';

export interface PlateEstimate {
  status: EstimateStatus;
  /** Dish name; empty unless recognized. */
  name: string;
  /** Range of the whole plate; null unless recognized (the user must pick a dish first). */
  kcal: KcalRange | null;
  /** Other plausible dishes, best first, for a one-tap correction. Never includes the main one. */
  candidates: DishOption[];
  question?: QuickQuestion;
}

/**
 * Minimum model score to trust a dish. Product assumption, tuned on a first handful
 * of real photos (a plate of spaghetti scored 0.85, a whole apple came out as
 * "apple pie" at 0.33 in the food model): below it there is no estimate: the user
 * picks the dish (candidates or the full list). To revisit with more photos.
 */
export const MIN_CONFIDENCE = 0.4;

/** Minimum score for a dish to be offered as a one-tap candidate. Product assumption. */
export const MIN_CANDIDATE = 0.05;

/** At most this many candidates, so the chips fit on one or two lines. */
export const MAX_CANDIDATES = 4;

/**
 * Score of the food model's background class (label 0) above which the photo is
 * treated as "not food" when no dish is confident. Product assumption, to tune
 * with real photos.
 */
export const BACKGROUND_MIN = 0.5;

function option(key: DishKey): DishOption {
  const entry = DISH_TABLE[key];
  return { key, name: entry.name, kcal: { min: entry.kcal.min, max: entry.kcal.max } };
}

/** Every dish of the kcal table, by name: the manual choice when the photo is not enough. */
export function allDishes(): DishOption[] {
  return (Object.keys(DISH_TABLE) as DishKey[]).map(option).sort((a, b) => a.name.localeCompare(b.name, 'it'));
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

/**
 * Main dish if confident enough, plus the other plausible ones as candidates.
 * Otherwise no estimate at all: "unsure" with candidates to tap, or "notFood"
 * when no dish of the table is plausible or the food model sees background.
 */
export function pickDish(p: PhotoPredictions): PlateEstimate {
  const ranked = rankDishes(p).filter((d) => d.score >= MIN_CANDIDATE);
  const [top] = ranked;
  if (top && top.score >= MIN_CONFIDENCE) {
    const main = option(top.key);
    return {
      status: 'recognized',
      name: main.name,
      kcal: main.kcal,
      candidates: ranked.slice(1, 1 + MAX_CANDIDATES).map((d) => option(d.key)),
    };
  }
  const background = p.food.find((x) => x.labelId === 0)?.score ?? 0;
  if (ranked.length === 0 || background >= BACKGROUND_MIN) {
    return { status: 'notFood', name: '', kcal: null, candidates: [] };
  }
  return {
    status: 'unsure',
    name: '',
    kcal: null,
    candidates: ranked.slice(0, MAX_CANDIDATES).map((d) => option(d.key)),
  };
}

const UNKNOWN: PlateEstimate = { status: 'unsure', name: '', kcal: null, candidates: [] };

/**
 * On-device estimate of the captured still: what it is from two models, kcal range
 * from the USDA-based table. `photo` is null when the capture failed; that and any
 * inference error give "unsure" with no estimate, so the user picks the dish.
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
