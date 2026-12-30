import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { classifyMealByTime, kcalMidpoint, summarizeMeal, type MealType } from '@foodlance/budget-engine';
import { CameraBackground } from '../components/CameraBackground';
import { useAppActive } from '../hooks/useAppActive';
import { useIdleTimeout } from '../hooks/useIdleTimeout';
import { useMealStore, type Dish } from '../state/mealStore';
import { colors, radius } from '../theme';
import { estimatePlate } from '../vision/estimatePlate';

const MEAL_LABELS: Record<MealType, string> = {
  colazione: 'Colazione',
  spuntino: 'Spuntino',
  pranzo: 'Pranzo',
  merenda: 'Merenda',
  cena: 'Cena',
};

// Demo profile until onboarding sets a real daily target.
const DAILY_TARGET_KCAL = 1800;

// How long the "Registrato" confirmation (with undo) stays on screen.
const CONFIRMATION_MS = 4_000;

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
  const { todayDishes, persistence, addDish, removeDish } = useMealStore();
  // Recomputed on every render so the meal follows the clock (e.g. pranzo -> merenda).
  const meal = classifyMealByTime(new Date());
  const summary = summarizeMeal(todayDishes, meal.type, DAILY_TARGET_KCAL);
  const appActive = useAppActive();
  const { idle, wake } = useIdleTimeout(CAMERA_IDLE_TIMEOUT_MS);
  const cameraActive = !voiceOnly && appActive && !idle;

  const [busy, setBusy] = useState(false);
  const [lastAdded, setLastAdded] = useState<Dish | null>(null);

  // Hide the confirmation after a few seconds; a new dish restarts the timer.
  useEffect(() => {
    if (!lastAdded) return;
    const timer = setTimeout(() => setLastAdded(null), CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [lastAdded]);

  const onDone = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const estimate = await estimatePlate();
      // Classify again at tap time: the screen may have been open across a slot boundary.
      const dish = addDish({ name: estimate.name, kcal: estimate.kcal, meal: classifyMealByTime(new Date()).type });
      setLastAdded(dish);
    } finally {
      setBusy(false);
    }
  };

  const onUndo = () => {
    if (!lastAdded) return;
    removeDish(lastAdded.id);
    setLastAdded(null);
  };

  // With no budget left (day already over target) the pill shows only what was eaten, in amber.
  const pillLight = summary.progress ? summary.progress.light : 'amber';
  const pillKcal = summary.progress
    ? `${summary.eatenKcal} / ${summary.plannedKcal} kcal`
    : `${summary.eatenKcal} kcal`;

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
        {lastAdded ? (
          <View style={styles.toast} accessibilityLiveRegion="polite">
            <Text style={styles.toastText} numberOfLines={2}>
              Registrato in {MEAL_LABELS[lastAdded.meal].toLowerCase()} · circa {kcalMidpoint(lastAdded.kcal)} kcal
              {persistence === 'memoryOnly' ? '\nNon salvato: resta solo finché l’app è aperta' : ''}
            </Text>
            <Pressable accessibilityRole="button" hitSlop={12} onPress={onUndo}>
              <Text style={styles.undoText}>Annulla</Text>
            </Pressable>
          </View>
        ) : null}

        <Pressable
          style={styles.chip}
          accessibilityRole="button"
          accessibilityHint="Apre il riepilogo del pasto"
          onPress={() => {
            // TODO: open the meal sheet (Figma state 04b).
          }}
        >
          <View style={[styles.dot, { backgroundColor: pillLight === 'amber' ? colors.amber : colors.green }]} />
          <Text style={styles.chipText}>
            {MEAL_LABELS[meal.type]} · {pillKcal}
          </Text>
        </Pressable>

        <View style={styles.actions}>
          <Pressable style={styles.talk} accessibilityRole="button" onPress={() => { /* TODO: on-device ASR */ }}>
            <Text style={styles.talkText}>Parla</Text>
          </Pressable>
          <Pressable
            style={[styles.done, busy && styles.doneBusy]}
            accessibilityRole="button"
            accessibilityHint="Registra il piatto inquadrato nel pasto in corso"
            accessibilityState={{ busy }}
            disabled={busy}
            onPress={() => {
              void onDone();
            }}
          >
            {busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.doneText}>Fatto</Text>}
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
  doneBusy: { opacity: 0.7 },
  doneText: { color: colors.white, fontSize: 17, fontWeight: '600' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    maxWidth: '100%',
    backgroundColor: colors.ink,
    borderRadius: radius.button,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  toastText: { flexShrink: 1, color: colors.white, fontSize: 15 },
  undoText: { color: colors.green, fontSize: 15, fontWeight: '700' },
});
