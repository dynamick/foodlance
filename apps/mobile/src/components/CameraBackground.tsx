import { StyleSheet, Text, View } from 'react-native';
// The native view takes an already loaded Image directly (no async loading needed).
import { NativeNitroImage, type Image } from 'react-native-nitro-image';
import { Camera, useCameraDevice, type CameraPhotoOutput } from 'react-native-vision-camera';
import { colors } from '../theme';

interface Props {
  /** Whether frames should stream. Keep false in background, when idle or when frozen. */
  isActive: boolean;
  /** Output used to capture the plate when the user taps "Fatto". */
  photoOutput: CameraPhotoOutput;
  /**
   * When set, this still is shown instead of the live preview (decision state).
   * The camera stays mounted underneath so it resumes without a cold start.
   */
  frozen?: Image | null;
}

/**
 * Full-screen back-camera preview, rendered behind the overlays.
 * Falls back to a dark surface when no camera exists (e.g. the iOS simulator).
 */
export function CameraBackground({ isActive, photoOutput, frozen }: Props) {
  const device = useCameraDevice('back');

  if (device == null) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.fallback]}>
        <Text style={styles.fallbackText}>Fotocamera non disponibile su questo dispositivo</Text>
      </View>
    );
  }

  return (
    <>
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={isActive}
        outputs={[photoOutput]}
        resizeMode="cover"
        enableNativeTapToFocusGesture
        onError={(error) => {
          // Never log frames or user data; the error message is enough for diagnosis.
          console.warn('[camera]', error.message);
        }}
      />
      {frozen ? (
        <View style={StyleSheet.absoluteFill} accessible accessibilityLabel="Foto del piatto">
          {/* Same "cover" framing as the live preview, so the still matches what the user aimed at. */}
          <NativeNitroImage image={frozen} resizeMode="cover" style={StyleSheet.absoluteFill} />
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  fallback: { backgroundColor: colors.camera, alignItems: 'center', justifyContent: 'center', padding: 32 },
  fallbackText: { color: 'rgba(255,255,255,0.7)', fontSize: 15, textAlign: 'center' },
});
