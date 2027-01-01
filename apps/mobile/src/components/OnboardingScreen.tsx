import { useEffect, useState } from 'react';
import { BackHandler, Linking, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { colors, radius } from '../theme';

interface Props {
  /** Called once the privacy step is answered; `accepted` is false for "Più tardi". */
  onFinish: (accepted: boolean) => void;
}

type Step = 'welcome' | 'privacy';

/**
 * First-run onboarding: Figma 01 · Benvenuto and 02 · Privacy.
 * Step 3 (camera permission) is CameraPermissionScreen, shown by App afterwards.
 */
export function OnboardingScreen({ onFinish }: Props) {
  const [step, setStep] = useState<Step>('welcome');

  // Android back on the privacy step returns to the welcome step.
  useEffect(() => {
    if (step !== 'privacy') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setStep('welcome');
      return true;
    });
    return () => sub.remove();
  }, [step]);

  if (step === 'welcome') {
    return (
      <View style={styles.screen}>
        <View style={styles.illustration} accessible accessibilityLabel="Illustrazione: un piatto visto dall'alto">
          <Text style={styles.illustrationText}>Foto del piatto</Text>
        </View>

        <View style={styles.texts}>
          <Text style={styles.step}>Passo 1 di 3</Text>
          <Text style={styles.title} accessibilityRole="header">
            Sai quanto puoi mangiare, prima di mangiare?
          </Text>
          <Text style={styles.body}>Inquadra il piatto. Ti diciamo la porzione giusta per oggi, senza giudizi.</Text>
        </View>

        <View style={styles.actions}>
          <Pressable style={[styles.button, styles.primary]} accessibilityRole="button" onPress={() => setStep('privacy')}>
            <Text style={styles.primaryText}>Inizia</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.screen, styles.privacyScreen]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.texts}>
          <Text style={styles.step}>Passo 2 di 3</Text>
          <Text style={styles.title} accessibilityRole="header">
            Le tue foto restano sul telefono
          </Text>
          <Text style={styles.body}>
            Il piatto si analizza sul dispositivo. Non salviamo nulla senza il tuo permesso.
          </Text>
        </View>

        <View style={styles.list}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>Salva le foto dei piatti</Text>
            {/* Photo saving is not implemented yet: the switch stays off and disabled. */}
            <Switch
              value={false}
              disabled
              trackColor={{ true: colors.primary, false: colors.line }}
              accessibilityLabel="Salva le foto dei piatti"
              accessibilityHint="Non ancora disponibile"
            />
          </View>
          <Text style={styles.hint}>Per ora le foto non vengono mai salvate: si scartano dopo la stima.</Text>
          <View style={[styles.row, styles.lastRow]}>
            <Text style={styles.rowLabel}>Analisi delle stime</Text>
            <Text style={styles.rowValue}>Sempre attiva</Text>
          </View>
          <Text style={styles.hint}>I pasti registrati restano sul telefono, in un archivio cifrato.</Text>
          <Text style={styles.hint}>
            Le statistiche anonime sono facoltative e spente: puoi attivarle dalle Impostazioni.
          </Text>
          <Pressable
            onPress={() => void Linking.openURL('https://dynamick.it/foodlance/privacy.html')}
            accessibilityRole="link"
            hitSlop={8}
          >
            <Text style={styles.link}>Leggi l’informativa privacy</Text>
          </Pressable>
        </View>
      </ScrollView>

      <View style={styles.actions}>
        <Pressable style={[styles.button, styles.primary]} accessibilityRole="button" onPress={() => onFinish(true)}>
          <Text style={styles.primaryText}>Accetto e continuo</Text>
        </Pressable>
        <Pressable style={[styles.button, styles.ghost]} accessibilityRole="button" onPress={() => onFinish(false)}>
          <Text style={styles.ghostText}>Più tardi</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white, paddingHorizontal: 24, paddingTop: 96, paddingBottom: 48 },
  privacyScreen: { paddingTop: 72 },
  scroll: { paddingBottom: 24 },
  illustration: {
    flexShrink: 1,
    height: 360,
    minHeight: 160,
    borderRadius: 28,
    backgroundColor: '#E4F0EA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  illustrationText: { color: colors.muted, fontSize: 15 },
  texts: { marginTop: 32, gap: 12 },
  step: { color: colors.muted, fontSize: 14, fontWeight: '500' },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700', lineHeight: 32 },
  body: { color: colors.muted, fontSize: 17, lineHeight: 22 },
  list: { marginTop: 40 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  lastRow: { marginTop: 4 },
  rowLabel: { color: colors.ink, fontSize: 17, flexShrink: 1 },
  rowValue: { color: colors.muted, fontSize: 15 },
  hint: { color: colors.muted, fontSize: 14, lineHeight: 19, paddingBottom: 12 },
  link: { color: colors.primary, fontSize: 15, fontWeight: '600', paddingBottom: 12 },
  actions: { marginTop: 'auto', gap: 10, paddingTop: 16 },
  button: { height: 56, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: colors.primary },
  primaryText: { color: colors.white, fontSize: 17, fontWeight: '600' },
  ghost: { backgroundColor: 'transparent' },
  ghostText: { color: colors.primary, fontSize: 17, fontWeight: '600' },
});
