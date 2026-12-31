import { loadTensorflowModel, type TfliteModel } from 'react-native-fast-tflite';
import type { Image } from 'react-native-nitro-image';
import { softmax, toModelInput, toScores, topK, type InputKind } from './preprocess';

/** Centre squares analysed, as a fraction of the photo's shorter side. */
const CROP_FRACTIONS = [1, 0.6];

export interface Prediction {
  /** Class id of the model's label file (0 is background in both models). */
  labelId: number;
  score: number;
}

interface ModelSpec {
  name: string;
  source: number;
  /** True when the model outputs logits instead of probabilities. */
  logits: boolean;
}

/**
 * Two on-device models, both Apache 2.0 (see THIRD_PARTY_NOTICES.md). They only
 * name what is in the photo; kcal come from dishTable.ts.
 * - Google AIY food V1: 2023 dishes. LiteRT variant: uint8 RGB 192x192 in, uint8
 *   probabilities out (the TF1 card says 224x224 float, so sizes are read from the model).
 * - Google MobileNet V3 Large 0.75 (ImageNet): 1000 general classes, including single
 *   foods and drinks the food model lacks (apple, banana, bread, red wine, espresso).
 *   float32 RGB 224x224 in [0, 1], logits out.
 */
const FOOD: ModelSpec = { name: 'aiy-food', source: require('../../assets/models/aiy_food_v1.tflite'), logits: false };
const GENERAL: ModelSpec = {
  name: 'mobilenet-v3',
  source: require('../../assets/models/mobilenet_v3_large_075_224.tflite'),
  logits: true,
};

const loading = new Map<string, Promise<TfliteModel>>();

function getModel(spec: ModelSpec): Promise<TfliteModel> {
  let p = loading.get(spec.name);
  if (!p) {
    p = loadTensorflowModel(spec.source, []);
    loading.set(spec.name, p);
    // A failed load can be retried on the next plate.
    p.catch(() => loading.delete(spec.name));
  }
  return p;
}

/** Starts loading both models early, so the first "Fatto" does not wait for them. */
export function preloadFoodModel(): void {
  for (const spec of [FOOD, GENERAL]) {
    getModel(spec).catch(() => console.warn('[vision] model load failed'));
  }
}

function kindOf(dataType: string): InputKind {
  if (dataType === 'float32' || dataType === 'uint8') return dataType;
  throw new Error(`Unsupported tensor type: ${dataType}`);
}

/**
 * Runs one model on the centre of the photo. The model wants a well-cropped dish,
 * but people frame the whole table, so the full centre square is averaged with a
 * tighter centre crop (simple test-time augmentation). The photo is only read in
 * memory: cropped and resized copies are dropped right after (garbage collected).
 */
async function classify(spec: ModelSpec, photo: Image, k: number): Promise<Prediction[]> {
  const model = await getModel(spec);
  const inKind = kindOf(model.inputs[0].dataType);
  const outKind = kindOf(model.outputs[0].dataType);
  // Input shape is [1, height, width, 3].
  const [, inH, inW] = model.inputs[0].shape;

  let sum: Float32Array | null = null;
  for (const fraction of CROP_FRACTIONS) {
    const side = Math.min(photo.width, photo.height) * fraction;
    const x0 = (photo.width - side) / 2;
    const y0 = (photo.height - side) / 2;
    const square = await photo.cropAsync(x0, y0, x0 + side, y0 + side);
    const small = await square.resizeAsync(inW, inH);
    const raw = await small.toRawPixelDataAsync();

    const [output] = await model.run([toModelInput(raw, inKind)]);
    const scores = spec.logits ? softmax(new Float32Array(output)) : toScores(output, outKind);
    if (!sum) sum = new Float32Array(scores.length);
    for (let i = 0; i < scores.length; i++) sum[i] += scores[i] / CROP_FRACTIONS.length;
  }
  return topK(sum ?? new Float32Array(0), k).map(({ index, score }) => ({ labelId: index, score }));
}

export interface PhotoPredictions {
  food: Prediction[];
  general: Prediction[];
}

/** Top predictions of both models. A failing model gives an empty list, not an error. */
export async function classifyPhoto(photo: Image, k = 5): Promise<PhotoPredictions> {
  const [food, general] = await Promise.allSettled([classify(FOOD, photo, k), classify(GENERAL, photo, k)]);
  if (food.status === 'rejected' && general.status === 'rejected') throw food.reason;
  return {
    food: food.status === 'fulfilled' ? food.value : [],
    general: general.status === 'fulfilled' ? general.value : [],
  };
}
