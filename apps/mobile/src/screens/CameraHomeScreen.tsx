import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  classifyMealByTime,
  kcalMidpoint,
  summarizeMeal,
  type KcalRange,
  type PlateDecision,
} from '@foodlance/budget-engine';
import { CameraBackground } from '../components/CameraBackground';
import { DecisionOverlay } from '../components/DecisionOverlay';
import { MealSheet } from '../components/MealSheet';
import { useAppActive } from '../hooks/useAppActive';
import { useIdleTimeout } from '../hooks/useIdleTimeout';
import { usePlateCapture } from '../hooks/usePlateCapture';
import type { Image } from 'react-native-nitro-image';
import { MEAL_LABELS } from '../meals';
import { useMealStore } from '../state/mealStore';
import { colors, radius } from '../theme';
import { estimatePlate, type PlateEstimate } from '../vision/estimatePlate';

/** Short confirmation with an undo action ("Registrato", "Eliminato"). */
interface Toast {
  id: number;
  message: string;
  undo: () => void;
}

type SheetState = 'closed' | 'open' | 'expanded';

let toastSeq = 0;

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
  const { todayDishes, persistence, addDish, removeDish, restoreDish } = useMealStore();
  // Recomputed on every render so the meal follows the clock (e.g. pranzo -> merenda).
  const meal = classifyMealByTime(new Date());
  const summary = summarizeMeal(todayDishes, meal.type, DAILY_TARGET_KCAL);
  const mealDishes = useMemo(
    () => todayDishes.filter((d) => d.meal === meal.type).reverse(),
    [todayDishes, meal.type],
  );

  const [sheet, setSheet] = useState<SheetState>('closed');
  // State 2: the estimate being decided on (Figma 05) and the still it was made from.
  const [pending, setPending] = useState<PlateEstimate | null>(null);
  const [still, setStill] = useState<Image | null>(null);
  const appActive = useAppActive();
  const { idle, wake } = useIdleTimeout(CAMERA_IDLE_TIMEOUT_MS);
  const { photoOutput, capture } = usePlateCapture();
  // No streaming while the expanded sheet or the frozen still covers the preview.
  const cameraActive = !voiceOnly && appActive && !idle && sheet !== 'expanded' && !pending;

  // The still lives only in memory and only for the decision. It is released by
  // dropping the reference (garbage collection), not with dispose(): once passed
  // as a prop to the native image view, React Native freezes the object in dev,
  // and Nitro's dispose() then throws "failed to define internal native state property".

  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  // Hide the confirmation after a few seconds; a new toast restarts the timer.
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const showToast = (message: string, undo: () => void) => setToast({ id: ++toastSeq, message, undo });

  // kcal still available for this meal; 0 when the day is already over target.
  const mealBudgetKcal = summary.progress ? Math.max(0, summary.plannedKcal - summary.eatenKcal) : 0;

  const onDone = async () => {
    if (busy) return;
    setBusy(true);
    try {
      // Freeze what the user aimed at, then decide on that still.
      const photo = cameraActive ? await capture() : null;
      setStill(photo);
      setPending(await estimatePlate(photo));
    } finally {
      setBusy(false);
    }
  };

  const closeDecision = useCallback(() => {
    setPending(null);
    setStill(null);
  }, []);

  const confirmDecision = ({ kcal, decision }: { kcal: KcalRange; decision: PlateDecision }) => {
    if (!pending) return;
    const name = decision.percent < 100 ? `${pending.name} · ${decision.percent}%` : pending.name;
    // Classify again at confirm time: the screen may have been open across a slot boundary.
    const dish = addDish({ name, kcal, meal: classifyMealByTime(new Date()).type });
    closeDecision();
    const unsaved = persistence === 'memoryOnly' ? '\nNon salvato: resta solo finché l’app è aperta' : '';
    showToast(
      `Registrato in ${MEAL_LABELS[dish.meal].toLowerCase()} · circa ${kcalMidpoint(dish.kcal)} kcal${unsaved}`,
      () => removeDish(dish.id),
    );
  };

  const onUndo = () => {
    toast?.undo();
    setToast(null);
  };

  const closeSheet = useCallback(() => setSheet('closed'), []);
  const collapseSheet = useCallback(() => setSheet('open'), []);

  // With no budget left (day already over target) the pill shows only what was eaten, in amber.
  const pillLight = summary.progress ? summary.progress.light : 'amber';
  const pillKcal = summary.progress
    ? `${summary.eatenKcal} / ${summary.plannedKcal} kcal`
    : `${summary.eatenKcal} kcal`;

  return (
    <View style={styles.screen} onTouchStart={wake}>
      {voiceOnly ? null : <CameraBackground isActive={cameraActive} photoOutput={photoOutput} frozen={still} />}

      <View style={styles.top}>
        {pending ? null : (
          <View style={styles.chip}>
            <Text style={styles.chipText}>
              {voiceOnly ? 'Descrivi il piatto a voce' : idle ? 'Tocca per riattivare la fotocamera' : 'Inquadra il piatto'}
            </Text>
          </View>
        )}
      </View>

      {voiceOnly ? null : (
        <View style={styles.plateGuide} pointerEvents="none" accessibilityLabel="Area di inquadratura del piatto" />
      )}

      {/* The decision overlay replaces the pill and the actions while it is open. */}
      <View style={[styles.bottom, pending && styles.hidden]} pointerEvents={pending ? 'none' : 'auto'}>
        <Pressable
          style={styles.chip}
          accessibilityRole="button"
          accessibilityHint="Apre il riepilogo del pasto"
          onPress={() => setSheet('open')}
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
            accessibilityHint="Stima il piatto inquadrato e mostra la porzione consigliata"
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

      {pending ? (
        <DecisionOverlay
          estimate={pending}
          budgetKcal={mealBudgetKcal}
          onConfirm={confirmDecision}
          onCancel={closeDecision}
        />
      ) : null}

      {sheet !== 'closed' ? (
        <MealSheet
          summary={summary}
          dishes={mealDishes}
          expanded={sheet === 'expanded'}
          onExpand={() => setSheet('expanded')}
          onCollapse={collapseSheet}
          onClose={closeSheet}
          onDelete={(dish) => {
            removeDish(dish.id);
            showToast(`Eliminato: ${dish.name}`, () => restoreDish(dish));
          }}
        />
      ) : null}

      {/* Rendered last so it stays above the meal sheet. */}
      {toast ? (
        <View key={toast.id} style={styles.toast} accessibilityLiveRegion="polite">
          <Text style={styles.toastText} numberOfLines={3}>
            {toast.message}
          </Text>
          <Pressable accessibilityRole="button" hitSlop={12} onPress={onUndo}>
            <Text style={styles.undoText}>Annulla</Text>
          </Pressable>
        </View>
      ) : null}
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
  hidden: { opacity: 0 },
  doneText: { color: colors.white, fontSize: 17, fontWeight: '600' },
  toast: {
    position: 'absolute',
    top: 56,
    left: 24,
    right: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    elevation: 6,
    backgroundColor: colors.ink,
    borderRadius: radius.button,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  toastText: { flexShrink: 1, color: colors.white, fontSize: 15 },
  undoText: { color: colors.green, fontSize: 15, fontWeight: '700' },
});
