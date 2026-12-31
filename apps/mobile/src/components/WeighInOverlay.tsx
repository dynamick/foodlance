import { useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LIMITS } from '@foodlance/budget-engine';
import { parseNumber } from '../goal';
import { colors, radius } from '../theme';

interface Props {
  /** Last weigh-in, to prefill the field. */
  lastKg?: number;
  onSave: (kg: number) => void;
  onCancel: () => void;
}

/** Weekly weigh-in: one number, same day of the week, in the morning. */
export function WeighInOverlay({ lastKg, onSave, onCancel }: Props) {
  const [text, setText] = useState(lastKg ? String(lastKg).replace('.', ',') : '');
  const kg = parseNumber(text);
  const valid = Number.isFinite(kg) && kg >= LIMITS.weightKg.min && kg <= LIMITS.weightKg.max;

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCancel();
      return true;
    });
    return () => sub.remove();
  }, [onCancel]);

  return (
    <KeyboardAvoidingView style={styles.layer} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={styles.card}>
        <Text style={styles.title}>Il peso di oggi</Text>
        <Text style={styles.muted}>
          Meglio una volta a settimana, lo stesso giorno, al mattino: il peso oscilla di giorno in giorno.
        </Text>
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            keyboardType="decimal-pad"
            autoFocus
            selectTextOnFocus
            maxLength={5}
            accessibilityLabel="Peso in kg"
          />
          <Text style={styles.unit}>kg</Text>
        </View>
        <Pressable
          style={[styles.primary, !valid && styles.primaryDisabled]}
          accessibilityRole="button"
          accessibilityState={{ disabled: !valid }}
          disabled={!valid}
          onPress={() => valid && onSave(Math.round(kg * 10) / 10)}
        >
          <Text style={styles.primaryText}>Registra il peso</Text>
        </Pressable>
        <Pressable style={styles.secondary} accessibilityRole="button" hitSlop={8} onPress={onCancel}>
          <Text style={styles.secondaryText}>Annulla</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingBottom: 24,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  card: { backgroundColor: colors.white, borderRadius: radius.card, padding: 20, gap: 14 },
  title: { color: colors.ink, fontSize: 20, fontWeight: '700' },
  muted: { color: colors.muted, fontSize: 15, lineHeight: 21 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: {
    flex: 1,
    height: 56,
    borderRadius: radius.button,
    borderWidth: 1.5,
    borderColor: colors.primary,
    paddingHorizontal: 16,
    color: colors.ink,
    fontSize: 24,
    fontWeight: '700',
  },
  unit: { color: colors.muted, fontSize: 18 },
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
  secondaryText: { color: colors.primary, fontSize: 15, fontWeight: '600' },
});
