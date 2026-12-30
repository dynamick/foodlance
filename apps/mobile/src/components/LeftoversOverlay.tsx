import { useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { ingestedKcal, kcalMidpoint, type KcalRange } from '@foodlance/budget-engine';
import { colors, radius } from '../theme';

/** The four quick answers of the reconciliation (design doc §6, step 4). */
const LEFTOVER_CHOICES: { label: string; fraction: number }[] = [
  { label: 'Niente', fraction: 0 },
  { label: 'Un quarto', fraction: 0.25 },
  { label: 'Metà', fraction: 0.5 },
  { label: 'Tre quarti', fraction: 0.75 },
];

interface Props {
  /** Estimate of the whole plate as served (the "before" snapshot). */
  served: KcalRange;
  /** Suggested fraction left, when a model can estimate it; the user always confirms. */
  suggestedFraction?: number | null;
  onConfirm: (eaten: KcalRange) => void;
  onCancel: () => void;
  /** Hide kcal figures (settings). */
  noNumbers?: boolean;
}

/**
 * "After" step of the reconciliation, over the still of the leftovers:
 * eaten = served × (1 − fraction left). Manual confirmation always wins.
 */
export function LeftoversOverlay({ served, suggestedFraction = null, onConfirm, onCancel, noNumbers = false }: Props) {
  const [fraction, setFraction] = useState<number | null>(suggestedFraction);
  const eaten = fraction === null ? null : ingestedKcal(served, fraction);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCancel();
      return true;
    });
    return () => sub.remove();
  }, [onCancel]);

  return (
    <View style={styles.layer}>
      <View style={styles.bottom}>
        <View style={styles.card} accessibilityLiveRegion="polite">
          <Text style={styles.title}>Quanto è rimasto nel piatto?</Text>
          <View style={styles.choices}>
            {LEFTOVER_CHOICES.map((c) => {
              const selected = fraction === c.fraction;
              return (
                <Pressable
                  key={c.label}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setFraction(c.fraction)}
                  style={[styles.choice, selected && styles.choiceSelected]}
                >
                  <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{c.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.muted}>
            {noNumbers
              ? 'Il pasto verrà aggiornato con quello che hai mangiato davvero.'
              : eaten
              ? `Hai mangiato circa ${kcalMidpoint(eaten)} kcal, su un piatto da circa ${kcalMidpoint(served)}`
              : `Piatto servito: circa ${kcalMidpoint(served)} kcal`}
          </Text>
        </View>

        <Pressable
          style={[styles.primary, !eaten && styles.primaryDisabled]}
          accessibilityRole="button"
          accessibilityState={{ disabled: !eaten }}
          disabled={!eaten}
          onPress={() => eaten && onConfirm(eaten)}
        >
          <Text style={styles.primaryText}>Aggiorna il pasto</Text>
        </Pressable>
        <Pressable style={styles.secondary} accessibilityRole="button" hitSlop={8} onPress={onCancel}>
          <Text style={styles.secondaryText}>Annulla</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    paddingHorizontal: 24,
    paddingBottom: 32,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  bottom: { marginTop: 'auto', gap: 12 },
  card: { backgroundColor: colors.white, borderRadius: radius.card, padding: 20, gap: 14 },
  title: { color: colors.ink, fontSize: 20, fontWeight: '700' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 9, backgroundColor: colors.line },
  choiceSelected: { backgroundColor: colors.primary },
  choiceText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  choiceTextSelected: { color: colors.white },
  muted: { color: colors.muted, fontSize: 15 },
  primary: {
    height: 56,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryDisabled: { opacity: 0.5 },
  primaryText: { color: colors.white, fontSize: 17, fontWeight: '600' },
  secondary: { alignSelf: 'center', paddingVertical: 4 },
  secondaryText: { color: colors.white, fontSize: 15, fontWeight: '600' },
});
