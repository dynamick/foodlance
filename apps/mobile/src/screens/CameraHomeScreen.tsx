import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  classifyMealByTime,
  kcalMidpoint,
  summarizeDay,
  summarizeMeal,
  type KcalRange,
  type PlateDecision,
} from '@foodlance/budget-engine';
import { CameraBackground } from '../components/CameraBackground';
import { AfterMealScreen } from '../components/AfterMealScreen';
import { DecisionOverlay } from '../components/DecisionOverlay';
import { LeftoversOverlay } from '../components/LeftoversOverlay';
import { MealSheet } from '../components/MealSheet';
import { SettingsScreen } from '../components/SettingsScreen';
import { TodayScreen } from '../components/TodayScreen';
import { useAppActive } from '../hooks/useAppActive';
import { useIdleTimeout } from '../hooks/useIdleTimeout';
import { usePlateCapture } from '../hooks/usePlateCapture';
import type { Image } from 'react-native-nitro-image';
import { MEAL_LABELS } from '../meals';
import { useMealStore } from '../state/mealStore';
import { useSettings } from '../state/settingsStore';
import { eraseAllData } from '../db/database';
import { colors, radius } from '../theme';
import { estimatePlate, type PlateEstimate } from '../vision/estimatePlate';
import { preloadFoodModel } from '../vision/foodClassifier';

/** Short confirmation with an undo action ("Eliminato", "Aggiornato"). */
interface Toast {
  id: number;
  message: string;
  undo: () => void;
}

type SheetState = 'closed' | 'open' | 'expanded';

/**
 * Where the user is in the bite flow (design doc §2):
 * - aim: live camera on the plate (Figma 04)
 * - decision: estimate and advice over the still (05)
 * - after: meal logged, calm summary (06)
 * - aimLeftovers: live camera on what is left of a logged dish
 * - leftovers: "how much is left?" over the still of the leftovers (§6)
 */
type Flow =
  | { step: 'aim' }
  | { step: 'decision'; estimate: PlateEstimate }
  | { step: 'after'; dishId: string }
  | { step: 'aimLeftovers'; dishId: string }
  | { step: 'leftovers'; dishId: string };

let toastSeq = 0;

// How long a confirmation with undo stays on screen.
const CONFIRMATION_MS = 4_000;

// Stop streaming after this long without interaction (design doc §8.2).
const CAMERA_IDLE_TIMEOUT_MS = 30_000;

interface Props {
  /** When true the user chose voice-only mode: no camera preview at all. */
  voiceOnly?: boolean;
}

/**
 * Home screen at steady state: full-screen camera with a single floating meal pill
 * and two actions. The camera runs only while the app is in the foreground, the
 * user has interacted recently and nothing covers the live preview.
 */
export function CameraHomeScreen({ voiceOnly = false }: Props) {
  const { todayDishes, persistence, addDish, removeDish, restoreDish, updateDish, clearDishes } = useMealStore();
  const { settings, resetSettings } = useSettings();
  const { dailyTargetKcal, noNumbers } = settings;
  // Recomputed on every render so the meal follows the clock (e.g. pranzo -> merenda).
  const meal = classifyMealByTime(new Date());
  const summary = summarizeMeal(todayDishes, meal.type, dailyTargetKcal);
  const mealDishes = useMemo(
    () => todayDishes.filter((d) => d.meal === meal.type).reverse(),
    [todayDishes, meal.type],
  );

  const [sheet, setSheet] = useState<SheetState>('closed');
  // Full-screen pages over the camera: Figma 07 · Oggi and 08 · Impostazioni.
  const [page, setPage] = useState<'none' | 'day' | 'settings'>('none');
  const [flow, setFlow] = useState<Flow>({ step: 'aim' });

  // Load the on-device food model while the user frames the plate.
  useEffect(() => {
    if (!voiceOnly) preloadFoodModel();
  }, [voiceOnly]);
  // The still lives only in memory and only while the decision or the leftovers
  // step is open. It is released by dropping the reference (garbage collection),
  // not with dispose(): once passed as a prop to the native image view, React Native
  // freezes the object in dev, and Nitro's dispose() then throws "failed to define
  // internal native state property".
  const [still, setStill] = useState<Image | null>(null);

  // The dish the after/leftovers steps refer to, read fresh from the store.
  const flowDish = 'dishId' in flow ? todayDishes.find((d) => d.id === flow.dishId) : undefined;
  const aiming = flow.step === 'aim' || flow.step === 'aimLeftovers';

  const appActive = useAppActive();
  const { idle, wake } = useIdleTimeout(CAMERA_IDLE_TIMEOUT_MS);
  const { photoOutput, capture } = usePlateCapture();
  // Stream only while aiming and nothing covers the preview.
  const cameraActive = !voiceOnly && appActive && !idle && sheet !== 'expanded' && page === 'none' && aiming;

  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  // Hide the confirmation after a few seconds; a new toast restarts the timer.
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  // A dish deleted elsewhere (e.g. from the meal sheet) ends the steps that refer to it.
  useEffect(() => {
    if ('dishId' in flow && !flowDish) {
      setStill(null);
      setFlow({ step: 'aim' });
    }
  }, [flow, flowDish]);

  const showToast = (message: string, undo: () => void) => setToast({ id: ++toastSeq, message, undo });

  // kcal still available for this meal; 0 when the day is already over target.
  const mealBudgetKcal = summary.progress ? Math.max(0, summary.plannedKcal - summary.eatenKcal) : 0;

  const backToCamera = useCallback(() => {
    setStill(null);
    setFlow({ step: 'aim' });
  }, []);

  const onDone = async () => {
    if (busy || !aiming) return;
    setBusy(true);
    try {
      // Freeze what the user aimed at, then work on that still.
      const photo = cameraActive ? await capture() : null;
      setStill(photo);
      if (flow.step === 'aimLeftovers') {
        setFlow({ step: 'leftovers', dishId: flow.dishId });
      } else {
        setFlow({ step: 'decision', estimate: await estimatePlate(photo) });
      }
    } finally {
      setBusy(false);
    }
  };

  const confirmDecision = ({
    name,
    kcal,
    served,
  }: {
    name: string;
    kcal: KcalRange;
    served: KcalRange;
    decision: PlateDecision;
  }) => {
    if (flow.step !== 'decision') return;
    // Classify again at confirm time: the screen may have been open across a slot boundary.
    const dish = addDish({ name, kcal, served, meal: classifyMealByTime(new Date()).type });
    setStill(null);
    setFlow({ step: 'after', dishId: dish.id });
  };

  const confirmLeftovers = (eaten: KcalRange) => {
    if (!flowDish) return;
    const before = flowDish;
    updateDish({ ...before, kcal: eaten, reconciledAt: new Date() });
    backToCamera();
    showToast(noNumbers ? 'Pasto aggiornato' : `Aggiornato: circa ${kcalMidpoint(eaten)} kcal`, () => updateDish(before));
  };

  const onUndo = () => {
    toast?.undo();
    setToast(null);
  };

  const closeSheet = useCallback(() => setSheet('closed'), []);
  const closePage = useCallback(() => setPage('none'), []);
  const backToDay = useCallback(() => setPage('day'), []);

  // "Cancella i miei dati": wipe the encrypted database and its key, then the
  // in-memory state, and go back to the plain camera.
  const eraseData = useCallback(async () => {
    await eraseAllData();
    clearDishes();
    resetSettings();
    setToast(null);
    setStill(null);
    setFlow({ step: 'aim' });
  }, [clearDishes, resetSettings]);
  const collapseSheet = useCallback(() => setSheet('open'), []);

  // With no budget left (day already over target) the pill shows only what was eaten, in amber.
  const pillLight = summary.progress ? summary.progress.light : 'amber';
  const pillKcal = noNumbers
    ? null
    : summary.progress
    ? `${summary.eatenKcal} / ${summary.plannedKcal} kcal`
    : `${summary.eatenKcal} kcal`;

  const aimHint =
    flow.step === 'aimLeftovers'
      ? 'Inquadra quello che è rimasto nel piatto'
      : voiceOnly
        ? 'Descrivi il piatto a voce'
        : idle
          ? 'Tocca per riattivare la fotocamera'
          : 'Inquadra il piatto';

  return (
    <View style={styles.screen} onTouchStart={wake}>
      {voiceOnly ? null : <CameraBackground isActive={cameraActive} photoOutput={photoOutput} frozen={still} />}

      <View style={styles.top}>
        {aiming ? (
          <View style={styles.topRow}>
            <View style={styles.chip}>
              <Text style={styles.chipText}>{aimHint}</Text>
            </View>
            {flow.step === 'aimLeftovers' ? (
              <Pressable style={styles.chip} accessibilityRole="button" onPress={backToCamera}>
                <Text style={styles.chipText}>Annulla</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>

      {voiceOnly ? null : (
        <View style={styles.plateGuide} pointerEvents="none" accessibilityLabel="Area di inquadratura del piatto" />
      )}

      {/* Overlays replace the pill and the actions while they are open. */}
      <View style={[styles.bottom, !aiming && styles.hidden]} pointerEvents={aiming ? 'auto' : 'none'}>
        <Pressable
          style={styles.chip}
          accessibilityRole="button"
          accessibilityHint="Apre il riepilogo del pasto"
          onPress={() => setSheet('open')}
        >
          <View style={[styles.dot, { backgroundColor: pillLight === 'amber' ? colors.amber : colors.green }]} />
          <Text style={styles.chipText}>
            {pillKcal ? `${MEAL_LABELS[meal.type]} · ${pillKcal}` : MEAL_LABELS[meal.type]}
          </Text>
        </Pressable>

        <View style={styles.actions}>
          <Pressable style={styles.talk} accessibilityRole="button" onPress={() => { /* TODO: on-device ASR */ }}>
            <Text style={styles.talkText}>Parla</Text>
          </Pressable>
          <Pressable
            style={[styles.done, busy && styles.doneBusy]}
            accessibilityRole="button"
            accessibilityHint={
              flow.step === 'aimLeftovers'
                ? 'Fotografa gli avanzi per correggere quanto hai mangiato'
                : 'Stima il piatto inquadrato e mostra la porzione consigliata'
            }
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

      {flow.step === 'decision' ? (
        <DecisionOverlay
          estimate={flow.estimate}
          budgetKcal={mealBudgetKcal}
          onConfirm={confirmDecision}
          noNumbers={noNumbers}
          onCancel={backToCamera}
        />
      ) : null}

      {flow.step === 'leftovers' && flowDish?.served ? (
        <LeftoversOverlay
          served={flowDish.served}
          // TODO: suggest the fraction from the on-device model, comparing the two stills.
          suggestedFraction={null}
          onConfirm={confirmLeftovers}
          noNumbers={noNumbers}
          onCancel={backToCamera}
        />
      ) : null}

      {flow.step === 'after' && flowDish ? (
        <AfterMealScreen
          dish={flowDish}
          notSaved={persistence === 'memoryOnly'}
          onReopenCamera={() => setFlow({ step: 'aimLeftovers', dishId: flowDish.id })}
          noNumbers={noNumbers}
          // "Ho finito" ends the meal on the day view; "Apri fotocamera" there goes back.
          onDone={() => {
            backToCamera();
            setPage('day');
          }}
          onUndo={() => {
            removeDish(flowDish.id);
            backToCamera();
          }}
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
          noNumbers={noNumbers}
          onOpenDay={() => {
            setSheet('closed');
            setPage('day');
          }}
          onLeftovers={(dish) => {
            setSheet('closed');
            setStill(null);
            setFlow({ step: 'aimLeftovers', dishId: dish.id });
          }}
        />
      ) : null}

      {page === 'day' ? (
        <TodayScreen
          day={summarizeDay(todayDishes, meal.type, dailyTargetKcal)}
          now={new Date()}
          noNumbers={noNumbers}
          onClose={closePage}
          onOpenSettings={() => setPage('settings')}
        />
      ) : null}

      {page === 'settings' ? <SettingsScreen onClose={backToDay} onEraseData={eraseData} /> : null}

      {/* Rendered last so it stays above every overlay. */}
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
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
