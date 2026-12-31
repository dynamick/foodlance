import { useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { ingestedKcal, kcalMidpoint, type KcalRange } from '@foodlance/budget-engine';
import { colors, radius } from '../theme';

/** The four quick answers, as the share of the plate that was eaten (design doc §6). */
const EATEN_CHOICES: { label: string; eaten: number }[] = [
  { label: 'Tutto', eaten: 1 },
  { label: 'Tre quarti', eaten: 0.75 },
  { label: 'Metà', eaten: 0.5 },
  { label: 'Un quarto', eaten: 0.25 },
];

interface Props {
  dishName: string;
  /** Estimate of the whole plate as served (the "before" snapshot). */
  served: KcalRange;
  onConfirm: (eaten: KcalRange) => void;
  onCancel: () => void;
  /** Hide kcal figures (settings). */
  noNumbers?: boolean;
}

/**
 * Optional step 3, opened from the meal sheet: "how much of it did you eat?".
 * eaten = served × share eaten. No photo needed; if never answered, the logged
 * portion stays as it is.
 */
export function EatenOverlay({ dishName, served, onConfirm, onCancel, noNumbers = false }: Props) {
  const [share, setShare] = useState<number | null>(null);
  const eaten = share === null ? null : ingestedKcal(served, 1 - share);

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
          <Text style={styles.step}>Passo 3 · facoltativo</Text>
          <Text style={styles.title}>Quanto ne hai mangiato?</Text>
          <Text style={styles.muted} numberOfLines={1}>
            {dishName}
          </Text>
          <View style={styles.choices}>
            {EATEN_CHOICES.map((c) => {
              const selected = share === c.eaten;
              return (
                <Pressable
                  key={c.label}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setShare(c.eaten)}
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
  step: { color: colors.muted, fontSize: 13, fontWeight: '600', textTransform: 'uppercase' },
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
