import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../theme';

interface Props {
  /** True when the OS can still show the permission prompt. */
  canRequest: boolean;
  onRequest: () => void;
  onVoiceOnly: () => void;
  /** "Passo 3 di 3" when shown right after the onboarding. */
  stepLabel?: string;
}

/**
 * Pre-permission rationale (Figma screen 03). The system prompt is shown only
 * after the user taps "Consenti fotocamera". When the permission was denied,
 * the only way back is the system Settings.
 */
export function CameraPermissionScreen({ canRequest, onRequest, onVoiceOnly, stepLabel }: Props) {
  return (
    <View style={styles.screen}>
      <View style={styles.illustration}>
        <Text style={styles.illustrationText}>Il piatto, dall'alto</Text>
      </View>

      <View style={styles.texts}>
        {stepLabel ? <Text style={styles.step}>{stepLabel}</Text> : null}
        <Text style={styles.title} accessibilityRole="header">Ci serve la fotocamera</Text>
        <Text style={styles.body}>
          {canRequest
            ? 'Serve solo per vedere il piatto. Non riprendiamo persone.'
            : "L'accesso alla fotocamera è disattivato. Puoi attivarlo dalle Impostazioni del telefono."}
        </Text>
      </View>

      <View style={styles.actions}>
        <Pressable
          style={[styles.button, styles.primary]}
          accessibilityRole="button"
          onPress={canRequest ? onRequest : () => Linking.openSettings()}
        >
          <Text style={styles.primaryText}>{canRequest ? 'Consenti fotocamera' : 'Apri Impostazioni'}</Text>
        </Pressable>
        <Pressable style={[styles.button, styles.secondary]} accessibilityRole="button" onPress={onVoiceOnly}>
          <Text style={styles.secondaryText}>Usa solo la voce</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white, paddingHorizontal: 24, paddingTop: 96, paddingBottom: 48 },
  illustration: {
    height: 300,
    borderRadius: 28,
    backgroundColor: '#E4F0EA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  illustrationText: { color: colors.muted, fontSize: 15 },
  texts: { marginTop: 32, gap: 12 },
  step: { color: colors.muted, fontSize: 14, fontWeight: '500' },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  body: { color: colors.muted, fontSize: 17, lineHeight: 22 },
  actions: { marginTop: 'auto', gap: 10 },
  button: { height: 56, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: colors.primary },
  primaryText: { color: colors.white, fontSize: 17, fontWeight: '600' },
  secondary: { backgroundColor: colors.white, borderWidth: 1.5, borderColor: colors.primary },
  secondaryText: { color: colors.primary, fontSize: 17, fontWeight: '600' },
});
