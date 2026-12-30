import { useCallback } from 'react';
import type { Image } from 'react-native-nitro-image';
import { CommonResolutions, usePhotoOutput } from 'react-native-vision-camera';

/**
 * Captures the framed plate as an in-memory image. Nothing is written to disk:
 * photo retention is off by default (design doc, privacy), so the caller drops
 * its reference when the decision is over and the image is garbage collected.
 */
export function usePlateCapture() {
  // 4:3 around 720p is plenty for display and for a future on-device model.
  const photoOutput = usePhotoOutput({ targetResolution: CommonResolutions.HD_4_3 });

  const capture = useCallback(async (): Promise<Image | null> => {
    try {
      const photo = await photoOutput.capturePhoto({ flashMode: 'off', enableShutterSound: false }, {});
      try {
        // Applies orientation and mirroring, so the still matches the preview.
        return await photo.toImageAsync();
      } finally {
        photo.dispose();
      }
    } catch (error) {
      // E.g. camera paused after the idle timeout: the decision is shown without a still.
      console.warn('[camera] capture failed:', error instanceof Error ? error.message : 'unknown');
      return null;
    }
  }, [photoOutput]);

  return { photoOutput, capture };
}
