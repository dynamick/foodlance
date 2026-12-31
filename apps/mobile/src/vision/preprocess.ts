import type { RawPixelData } from 'react-native-nitro-image';

/** Byte offsets of R, G and B inside one 4-byte pixel, per memory layout. */
const CHANNEL_OFFSETS: Partial<Record<RawPixelData['pixelFormat'], [number, number, number, number]>> = {
  // [r, g, b, bytesPerPixel]
  RGBA: [0, 1, 2, 4],
  RGBX: [0, 1, 2, 4],
  BGRA: [2, 1, 0, 4],
  BGRX: [2, 1, 0, 4],
  ARGB: [1, 2, 3, 4],
  XRGB: [1, 2, 3, 4],
  ABGR: [3, 2, 1, 4],
  XBGR: [3, 2, 1, 4],
  RGB: [0, 1, 2, 3],
  BGR: [2, 1, 0, 3],
};

export type InputKind = 'float32' | 'uint8';

/**
 * Packs raw pixels into the model input: RGB, row-major, no alpha.
 * float32 inputs are scaled to [0, 1] as the AIY food model card requires.
 */
export function toModelInput(raw: RawPixelData, kind: InputKind): ArrayBuffer {
  const offsets = CHANNEL_OFFSETS[raw.pixelFormat];
  if (!offsets) throw new Error(`Unsupported pixel format: ${raw.pixelFormat}`);
  const [r, g, b, bpp] = offsets;
  const src = new Uint8Array(raw.buffer);
  const pixels = raw.width * raw.height;
  // Rows may be padded: derive the stride from the buffer length.
  const rowBytes = Math.floor(src.length / raw.height);

  const out = kind === 'float32' ? new Float32Array(pixels * 3) : new Uint8Array(pixels * 3);
  const scale = kind === 'float32' ? 1 / 255 : 1;
  let o = 0;
  for (let y = 0; y < raw.height; y++) {
    let p = y * rowBytes;
    for (let x = 0; x < raw.width; x++, p += bpp) {
      out[o++] = src[p + r] * scale;
      out[o++] = src[p + g] * scale;
      out[o++] = src[p + b] * scale;
    }
  }
  return out.buffer as ArrayBuffer;
}

/** Reads the model output as probabilities (uint8 outputs are quantized to 0..255). */
export function toScores(buffer: ArrayBuffer, kind: InputKind): Float32Array {
  if (kind === 'float32') return new Float32Array(buffer);
  const q = new Uint8Array(buffer);
  const out = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) out[i] = q[i] / 255;
  return out;
}

/** Turns logits into probabilities (numerically stable softmax). */
export function softmax(logits: Float32Array): Float32Array {
  let max = -Infinity;
  for (let i = 0; i < logits.length; i++) if (logits[i] > max) max = logits[i];
  const out = new Float32Array(logits.length);
  let sum = 0;
  for (let i = 0; i < logits.length; i++) {
    out[i] = Math.exp(logits[i] - max);
    sum += out[i];
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return out;
}

/** Indices of the `k` highest scores, best first. */
export function topK(scores: Float32Array, k: number): { index: number; score: number }[] {
  const best: { index: number; score: number }[] = [];
  for (let i = 0; i < scores.length; i++) {
    const s = scores[i];
    if (best.length < k || s > best[best.length - 1].score) {
      best.push({ index: i, score: s });
      best.sort((a, b) => b.score - a.score);
      if (best.length > k) best.pop();
    }
  }
  return best;
}
