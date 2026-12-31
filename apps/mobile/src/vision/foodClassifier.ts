import { loadTensorflowModel, type TfliteModel } from 'react-native-fast-tflite';
import type { Image } from 'react-native-nitro-image';
import { toModelInput, toScores, topK, type InputKind } from './preprocess';

/**
 * Google AIY "vision-classifier-food-v1" (Apache 2.0, see THIRD_PARTY_NOTICES.md):
 * 2023 dishes + background. The LiteRT variant is quantized: uint8 RGB 192x192 in,
 * uint8 scores out (the card of the TF1 variant says 224x224 float). Size and types
 * are read from the model, so both variants work.
 * It names the dish only; kcal come from dishTable.ts (the model card says not to
 * use the model for nutrition information).
 */
/** Centre squares analysed, as a fraction of the photo's shorter side. */
const CROP_FRACTIONS = [1, 0.6];

export interface Prediction {
  /** Class id of the model labelmap (0 is background). */
  labelId: number;
  score: number;
}

let loading: Promise<TfliteModel> | null = null;

function getModel(): Promise<TfliteModel> {
  if (!loading) {
    loading = loadTensorflowModel(require('../../assets/models/aiy_food_v1.tflite'), []);
    // A failed load can be retried on the next plate.
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

/** Starts loading the model early, so the first "Fatto" does not wait for it. */
export function preloadFoodModel(): void {
  getModel().catch(() => console.warn('[vision] model load failed'));
}

function kindOf(dataType: string): InputKind {
  if (dataType === 'float32' || dataType === 'uint8') return dataType;
  throw new Error(`Unsupported tensor type: ${dataType}`);
}

/**
 * Classifies the dish in the centre of the photo. The photo is only read in memory:
 * the cropped and resized copies are dropped right after (garbage collected).
 */
export async function classifyDish(photo: Image, k = 5): Promise<Prediction[]> {
  const model = await getModel();
  const inKind = kindOf(model.inputs[0].dataType);
  // Input shape is [1, height, width, 3].
  const [, inH, inW] = model.inputs[0].shape;
  const outKind = kindOf(model.outputs[0].dataType);

  // The model wants a well-cropped dish, but people frame the whole table. Average
  // the full centre square with a tighter centre crop (simple test-time augmentation).
  let sum: Float32Array | null = null;
  for (const fraction of CROP_FRACTIONS) {
    const side = Math.min(photo.width, photo.height) * fraction;
    const x0 = (photo.width - side) / 2;
    const y0 = (photo.height - side) / 2;
    const square = await photo.cropAsync(x0, y0, x0 + side, y0 + side);
    const small = await square.resizeAsync(inW, inH);
    const raw = await small.toRawPixelDataAsync();

    const [output] = await model.run([toModelInput(raw, inKind)]);
    const scores = toScores(output, outKind);
    if (!sum) sum = new Float32Array(scores.length);
    for (let i = 0; i < scores.length; i++) sum[i] += scores[i] / CROP_FRACTIONS.length;
  }
  return topK(sum ?? new Float32Array(0), k).map(({ index, score }) => ({ labelId: index, score }));
}
