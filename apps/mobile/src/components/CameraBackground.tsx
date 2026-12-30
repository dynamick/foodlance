import { StyleSheet, Text, View } from 'react-native';
import { Camera, useCameraDevice } from 'react-native-vision-camera';
import { colors } from '../theme';

interface Props {
  /** Whether frames should stream. Keep false in background or when idle. */
  isActive: boolean;
}

/**
 * Full-screen back-camera preview, rendered behind the overlays.
 * Falls back to a dark surface when no camera exists (e.g. the iOS simulator).
 */
export function CameraBackground({ isActive }: Props) {
  const device = useCameraDevice('back');

  if (device == null) {
    return (
      <View style={[StyleSheet.absoluteFill, styles.fallback]}>
        <Text style={styles.fallbackText}>Fotocamera non disponibile su questo dispositivo</Text>
      </View>
    );
  }

  return (
    <Camera
      style={StyleSheet.absoluteFill}
      device={device}
      isActive={isActive}
      resizeMode="cover"
      enableNativeTapToFocusGesture
      onError={(error) => {
        // Never log frames or user data; the error message is enough for diagnosis.
        console.warn('[camera]', error.message);
      }}
    />
  );
}

const styles = StyleSheet.create({
  fallback: { backgroundColor: colors.camera, alignItems: 'center', justifyContent: 'center', padding: 32 },
  fallbackText: { color: 'rgba(255,255,255,0.7)', fontSize: 15, textAlign: 'center' },
});
