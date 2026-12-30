import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { classifyMealByTime, mealProgress, type MealType } from '@foodlance/budget-engine';
import { CameraBackground } from '../components/CameraBackground';
import { useAppActive } from '../hooks/useAppActive';
import { useIdleTimeout } from '../hooks/useIdleTimeout';
import { colors, radius } from '../theme';

const MEAL_LABELS: Record<MealType, string> = {
  colazione: 'Colazione',
  spuntino: 'Spuntino',
  pranzo: 'Pranzo',
  merenda: 'Merenda',
  cena: 'Cena',
};

// Placeholder numbers until the local store and the vision pipeline are wired in.
const DEMO_EATEN_KCAL = 510;
const DEMO_PLANNED_KCAL = 520;

// Stop streaming after this long without interaction (design doc §8.2).
const CAMERA_IDLE_TIMEOUT_MS = 30_000;

interface Props {
  /** When true the user chose voice-only mode: no camera preview at all. */
  voiceOnly?: boolean;
}

/**
 * Home screen at steady state: full-screen camera with a single floating meal pill
 * and two actions. The camera runs only while the app is in the foreground and the
 * user has interacted recently.
 */
export function CameraHomeScreen({ voiceOnly = false }: Props) {
  const meal = useMemo(() => classifyMealByTime(new Date()), []);
  const progress = mealProgress(DEMO_EATEN_KCAL, DEMO_PLANNED_KCAL);
  const appActive = useAppActive();
  const { idle, wake } = useIdleTimeout(CAMERA_IDLE_TIMEOUT_MS);
  const cameraActive = !voiceOnly && appActive && !idle;

  return (
    <View style={styles.screen} onTouchStart={wake}>
      {voiceOnly ? null : <CameraBackground isActive={cameraActive} />}

      <View style={styles.top}>
        <View style={styles.chip}>
          <Text style={styles.chipText}>
            {voiceOnly ? 'Descrivi il piatto a voce' : idle ? 'Tocca per riattivare la fotocamera' : 'Inquadra il piatto'}
          </Text>
        </View>
      </View>

      {voiceOnly ? null : (
        <View style={styles.plateGuide} pointerEvents="none" accessibilityLabel="Area di inquadratura del piatto" />
      )}

      <View style={styles.bottom}>
        <Pressable
          style={styles.chip}
          accessibilityRole="button"
          accessibilityHint="Apre il riepilogo del pasto"
          onPress={() => {
            // TODO: open the meal sheet (Figma state 04b).
          }}
        >
          <View style={[styles.dot, { backgroundColor: progress.light === 'amber' ? colors.amber : colors.green }]} />
          <Text style={styles.chipText}>
            {MEAL_LABELS[meal.type]} · {DEMO_EATEN_KCAL} / {DEMO_PLANNED_KCAL} kcal
          </Text>
        </Pressable>

        <View style={styles.actions}>
          <Pressable style={styles.talk} accessibilityRole="button" onPress={() => { /* TODO: on-device ASR */ }}>
            <Text style={styles.talkText}>Parla</Text>
          </Pressable>
          <Pressable style={styles.done} accessibilityRole="button" onPress={() => { /* TODO: confirm meal */ }}>
            <Text style={styles.doneText}>Fatto</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.camera, paddingHorizontal: 24, paddingTop: 64, paddingBottom: 40 },
  top: { alignItems: 'center' },
  plateGuide: {
    alignSelf: 'center',
    marginTop: 120,
    width: 280,
    height: 200,
    borderRadius: 140,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,255,255,0.7)',
  },
  bottom: { marginTop: 'auto', alignItems: 'center', gap: 16 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  chipText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  talk: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  talkText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  done: {
    width: 200,
    height: 56,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: { color: colors.white, fontSize: 17, fontWeight: '600' },
});
