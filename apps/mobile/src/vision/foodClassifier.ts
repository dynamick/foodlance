import { loadTensorflowModel, type TfliteModel } from 'react-native-fast-tflite';
import type { Image } from 'react-native-nitro-image';
import { toModelInput, toScores, topK, type InputKind } from './preprocess';

/**
 * Google AIY "vision-classifier-food-v1" (Apache 2.0, see THIRD_PARTY_NOTICES.md):
 * 2023 dishes + background, RGB 224x224 input scaled to [0, 1].
 * It names the dish only; kcal come from dishTable.ts (the model card says not to
 * use the model for nutrition information).
 */
const INPUT_SIZE = 224;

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
  // Centre square: the user frames the plate in the middle of the preview.
  const side = Math.min(photo.width, photo.height);
  const x0 = (photo.width - side) / 2;
  const y0 = (photo.height - side) / 2;
  const square = await photo.cropAsync(x0, y0, x0 + side, y0 + side);
  const small = await square.resizeAsync(INPUT_SIZE, INPUT_SIZE);
  const raw = await small.toRawPixelDataAsync();

  const input = toModelInput(raw, kindOf(model.inputs[0].dataType));
  const [output] = await model.run([input]);
  const scores = toScores(output, kindOf(model.outputs[0].dataType));
  return topK(scores, k).map(({ index, score }) => ({ labelId: index, score }));
}
