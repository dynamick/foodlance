import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  classifyMealByTime,
  kcalMidpoint,
  dayGuidance,
  summarizeDay,
  summarizeWeek,
  goalCheckIn,
  PACE_KG_PER_WEEK,
  ADJUST_STEP_KCAL,
  ADJUST_LIMIT_KCAL,
  weightProgress,
  summarizeMeal,
  type KcalRange,
  type MealType,
  type PlateDecision,
} from '@foodlance/budget-engine';
import { CameraBackground } from '../components/CameraBackground';
import { DecisionOverlay } from '../components/DecisionOverlay';
import { EatenOverlay } from '../components/EatenOverlay';
import { MealSheet } from '../components/MealSheet';
import { SettingsScreen } from '../components/SettingsScreen';
import { GoalScreen } from '../components/GoalScreen';
import { AdminScreen } from '../components/AdminScreen';
import { ProgressScreen } from '../components/ProgressScreen';
import { TodayScreen } from '../components/TodayScreen';
import { WeighInOverlay } from '../components/WeighInOverlay';
import { useAppActive } from '../hooks/useAppActive';
import { useIdleTimeout } from '../hooks/useIdleTimeout';
import { usePlateCapture } from '../hooks/usePlateCapture';
import type { Image } from 'react-native-nitro-image';
import { formatKg, goalTargetKcal, localDay } from '../goal';
import { MEAL_LABELS, mealGuideText } from '../meals';
import { portionShort } from '../portionText';
import { useMealStore } from '../state/mealStore';
import { useWeightStore } from '../state/weightStore';
import { useUsage } from '../state/usageStore';
import { usePastDayTotals } from '../hooks/usePastDayTotals';
import { onReminderOpened, syncReminders } from '../notifications';
import { DAILY_TARGET_MIN, useSettings } from '../state/settingsStore';
import { eraseAllData } from '../db/database';
import { resetAdminClient } from '../admin/adminAuth';
import { colors, radius } from '../theme';
import { estimatePlate, type PlateEstimate } from '../vision/estimatePlate';
import type { DishSource } from '../usage';
import { preloadFoodModel } from '../vision/foodClassifier';

/** Short confirmation, with an undo action when one makes sense ("Eliminato", "Aggiornato"). */
interface Toast {
  id: number;
  message: string;
  undo?: () => void;
}

type SheetState = 'closed' | 'open' | 'expanded';

/**
 * The two steps before each dish (design doc §2):
 * - aim (step 1): live camera on the plate, "Fotografa" (Figma 04)
 * - decision (step 2): dish, portion advice and "Registra" over the still (05)
 * Registering goes straight back to step 1 with a confirmation. Saying how much was
 * actually eaten is optional and comes later, from the meal sheet (Figma 06).
 */
type Flow = { step: 'aim' } | { step: 'decision'; estimate: PlateEstimate };

let toastSeq = 0;

// How long a confirmation with undo stays on screen.
const CONFIRMATION_MS = 6_000;

// Stop streaming after this long without interaction (design doc §8.2).
const CAMERA_IDLE_TIMEOUT_MS = 30_000;

/**
 * Home screen at steady state: full-screen camera with a single floating meal pill
 * and two actions. The camera runs only while the app is in the foreground, the
 * user has interacted recently and nothing covers the live preview.
 */
export function CameraHomeScreen() {
  const { todayDishes, persistence, addDish, removeDish, restoreDish, updateDish, clearDishes } = useMealStore();
  const { settings, setSetting, resetSettings } = useSettings();
  const usage = useUsage();
  const { dailyTargetKcal, noNumbers } = settings;
  // Recomputed on every render so the meal follows the clock (e.g. pranzo -> merenda).
  const now = new Date();
  const autoMeal = classifyMealByTime(now).type;
  const today = localDay(now);
  // The user's explicit choice from "Oggi" wins over the clock (e.g. a late lunch that
  // the clock calls merenda). It lasts until the clock moves on to another meal.
  const mealChoice = settings.mealChoice;
  const currentMeal =
    mealChoice && mealChoice.day === today && mealChoice.autoMeal === autoMeal ? mealChoice.meal : autoMeal;
  // Weekly balance (phase 3): an excess of the last days lowers today's target a little.
  const [eraseCount, setEraseCount] = useState(0);
  const pastTotals = usePastDayTotals(today, eraseCount);
  const todayEaten = todayDishes.reduce((sum, d) => sum + kcalMidpoint(d.kcal), 0);
  const week = summarizeWeek(pastTotals, today, todayEaten, dailyTargetKcal);
  const targetKcal = Math.max(DAILY_TARGET_MIN, dailyTargetKcal - week.recoveryKcal);
  const summary = summarizeMeal(todayDishes, currentMeal, targetKcal);
  const day = summarizeDay(todayDishes, currentMeal, targetKcal);
  const guidance = dayGuidance(day, targetKcal);
  const { weighIns, addWeighIn, clearWeighIns } = useWeightStore();
  const weightGoal = settings.weightGoal;
  const weight = weightGoal ? weightProgress(weightGoal, weighIns, today) : null;
  const checkIn =
    weightGoal && settings.profile
      ? goalCheckIn(weightGoal, weighIns, today, PACE_KG_PER_WEEK[weightGoal.pace])
      : null;
  const mealDishes = useMemo(
    () => todayDishes.filter((d) => d.meal === currentMeal).reverse(),
    [todayDishes, currentMeal],
  );

  const [sheet, setSheet] = useState<SheetState>('closed');
  // Full-screen pages over the camera: Figma 07 · Oggi and 08 · Impostazioni.
  const [page, setPage] = useState<'none' | 'day' | 'settings' | 'goal' | 'progress' | 'admin'>('none');
  // Where "Chiudi" on the goal screen goes back to.
  const [goalFrom, setGoalFrom] = useState<'day' | 'settings' | 'progress'>('day');
  const [weighing, setWeighing] = useState(false);
  const [flow, setFlow] = useState<Flow>({ step: 'aim' });

  // Reminders follow the settings: evening summary, weigh-in on the goal's weekday.
  const weighInWeekday =
    settings.weighInReminder && settings.weightGoal ? new Date(`${settings.weightGoal.startDay}T12:00:00`).getDay() : null;
  useEffect(() => {
    syncReminders({ evening: settings.eveningReminder, weighInWeekday }).catch(() =>
      console.warn('[reminders] sync failed'),
    );
  }, [settings.eveningReminder, weighInWeekday]);

  // A tapped reminder opens "Oggi".
  useEffect(() => onReminderOpened(() => setPage('day')), []);

  // Load the on-device food model while the user frames the plate.
  useEffect(() => {
    preloadFoodModel();
  }, []);
  // The still lives only in memory and only while the decision is open. It is released by dropping the reference (garbage collection),
  // not with dispose(): once passed as a prop to the native image view, React Native
  // freezes the object in dev, and Nitro's dispose() then throws "failed to define
  // internal native state property".
  const [still, setStill] = useState<Image | null>(null);

  const aiming = flow.step === 'aim';
  // Optional step 3: "how much did you eat?" for a logged dish, read fresh from the store.
  const [eatenFor, setEatenFor] = useState<string | null>(null);
  const eatenDish = eatenFor ? todayDishes.find((d) => d.id === eatenFor) : undefined;

  const appActive = useAppActive();
  const { idle, wake } = useIdleTimeout(CAMERA_IDLE_TIMEOUT_MS);
  const { photoOutput, capture } = usePlateCapture();
  // Stream only while aiming and nothing covers the preview.
  const cameraActive = appActive && !idle && sheet !== 'expanded' && page === 'none' && aiming && !eatenFor;
  // Camera controls show only while framing with nothing over them. On Android a later
  // sibling does not always cover an earlier one (elevation), so they are removed, not covered.
  const showControls = aiming && !eatenFor;

  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);

  // Hide the confirmation after a few seconds; a new toast restarts the timer.
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  // A dish deleted elsewhere (e.g. undo) closes the question that refers to it.
  useEffect(() => {
    if (eatenFor && !eatenDish) setEatenFor(null);
  }, [eatenFor, eatenDish]);

  const showToast = (message: string, undo?: () => void) => setToast({ id: ++toastSeq, message, undo });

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
      setFlow({ step: 'decision', estimate: await estimatePlate(photo) });
    } finally {
      setBusy(false);
    }
  };

  const confirmDecision = ({
    name,
    kcal,
    served,
    decision,
    source,
  }: {
    name: string;
    kcal: KcalRange;
    served: KcalRange;
    decision: PlateDecision;
    source: DishSource;
  }) => {
    if (flow.step !== 'decision') return;
    const dish = addDish({ name, kcal, served, meal: currentMeal });
    usage.track('dish_logged', source);
    backToCamera();
    // Back to step 1 at once: the next dish can be framed right away.
    const share = portionShort(decision);
    const parts = [dish.name, share, noNumbers ? null : `circa ${kcalMidpoint(kcal)} kcal`];
    const what = parts.filter(Boolean).join(', ');
    // The guide's verdict on the meal, with this dish included (the store updates later).
    const after = [...todayDishes, dish];
    const meal = summarizeMeal(after, currentMeal, targetKcal);
    const next = dayGuidance(summarizeDay(after, currentMeal, targetKcal), targetKcal).next;
    const guide = mealGuideText(currentMeal, meal.eatenKcal, meal.plannedKcal, next, noNumbers);
    const lines = [`Registrato: ${what}`];
    if (guide) lines.push(guide.text);
    if (persistence === 'memoryOnly') lines.push('Non salvato: resta solo finché l’app è aperta.');
    showToast(lines.join('\n'), () => removeDish(dish.id));
  };

  const confirmEaten = (eaten: KcalRange) => {
    if (!eatenDish) return;
    const before = eatenDish;
    updateDish({ ...before, kcal: eaten, reconciledAt: new Date() });
    usage.track('eaten_updated');
    setEatenFor(null);
    showToast(noNumbers ? 'Pasto aggiornato' : `Aggiornato: circa ${kcalMidpoint(eaten)} kcal`, () => updateDish(before));
  };

  const onUndo = () => {
    toast?.undo?.();
    setToast(null);
  };

  const closeSheet = useCallback(() => setSheet('closed'), []);
  const closePage = useCallback(() => setPage('none'), []);
  const backToDay = useCallback(() => setPage('day'), []);

  // "Cancella i miei dati": wipe the encrypted database and its key, then the
  // in-memory state, and go back to the plain camera.
  // Switching the meal in progress also moves the dishes already logged in it today,
  // so a late lunch logged as "merenda" ends up under "pranzo". Undo puts both back.
  const chooseMeal = (meal: MealType) => {
    const previous = currentMeal;
    if (meal === previous) return;
    const previousChoice = mealChoice;
    const moved = todayDishes.filter((d) => d.meal === previous);
    moved.forEach((d) => updateDish({ ...d, meal }));
    setSetting('mealChoice', meal === autoMeal ? null : { meal, autoMeal, day: today });
    const count = moved.length === 0 ? '' : moved.length === 1 ? ' (1 piatto spostato)' : ` (${moved.length} piatti spostati)`;
    showToast(`Pasto in corso: ${MEAL_LABELS[meal]}${count}`, () => {
      moved.forEach((d) => updateDish(d));
      setSetting('mealChoice', previousChoice);
    });
  };

  // A new weight changes the estimated need: the daily target follows it.
  const saveWeighIn = (kg: number) => {
    addWeighIn({ day: today, kg });
    usage.track('weigh_in');
    setWeighing(false);
    const { profile } = settings;
    if (profile && weightGoal) {
      const target = goalTargetKcal(profile, weightGoal, kg);
      setSetting('dailyTargetKcal', target);
      showToast(
        noNumbers ? `Pesata registrata: ${formatKg(kg)}` : `Pesata registrata: ${formatKg(kg)}\nObiettivo di oggi: circa ${target} kcal`,
      );
    }
  };

  // The answer is remembered for 3 weeks either way; "yes" moves the target by one step.
  const answerCheckIn = (accept: boolean) => {
    const { profile } = settings;
    if (!checkIn || !weightGoal || !profile) return;
    const adjust = (weightGoal.adjustKcal ?? 0) + (accept ? (checkIn.kind === 'slower' ? -ADJUST_STEP_KCAL : ADJUST_STEP_KCAL) : 0);
    const goal = {
      ...weightGoal,
      adjustKcal: Math.max(-ADJUST_LIMIT_KCAL, Math.min(ADJUST_LIMIT_KCAL, adjust)),
      lastCheckInDay: today,
    };
    setSetting('weightGoal', goal);
    if (!accept) return;
    const target = goalTargetKcal(profile, goal, weighIns[0]?.kg ?? goal.startKg);
    setSetting('dailyTargetKcal', target);
    showToast(noNumbers ? 'Obiettivo aggiornato' : `Obiettivo aggiornato: circa ${target} kcal al giorno`);
  };

  const openGoal = (from: 'day' | 'settings' | 'progress') => {
    setGoalFrom(from);
    setPage('goal');
  };

  const eraseData = useCallback(async () => {
    // The statistics id (if any) is kept aside so the server copy is deleted too.
    const statsId = usage.beforeErase();
    await eraseAllData();
    // The admin session lived in the erased database: drop the client that held it.
    resetAdminClient();
    clearDishes();
    clearWeighIns();
    setEraseCount((n) => n + 1);
    resetSettings();
    usage.afterErase(statsId);
    setToast(null);
    setStill(null);
    setEatenFor(null);
    setFlow({ step: 'aim' });
  }, [clearDishes, clearWeighIns, resetSettings, usage]);
  const collapseSheet = useCallback(() => setSheet('open'), []);

  // With no budget left (day already over target) the pill shows only what was eaten, in amber.
  const pillLight = summary.progress ? summary.progress.light : 'amber';
  const pillKcal = noNumbers
    ? null
    : summary.progress
    ? `${summary.eatenKcal} / ${summary.plannedKcal} kcal`
    : `${summary.eatenKcal} kcal`;

  const aimHint = idle ? 'Tocca per riattivare la fotocamera' : 'Passo 1 di 2 · Inquadra il piatto';

  return (
    <View style={styles.screen} onTouchStart={wake}>
      <CameraBackground isActive={cameraActive} photoOutput={photoOutput} frozen={still} />

      <View style={styles.top}>
        {showControls ? (
          <View style={styles.topRow}>
            <View style={[styles.chip, styles.shrink]}>
              <Text style={styles.chipText} numberOfLines={2}>
                {aimHint}
              </Text>
            </View>
            {/* Always-visible way out of the photo loop: nothing left to frame -> day summary. */}
            <Pressable
              style={[styles.chip, styles.finish]}
              accessibilityRole="button"
              accessibilityHint="Chiude la fotocamera e apre il riepilogo di oggi"
              hitSlop={8}
              onPress={backToDay}
            >
              <Text style={styles.finishText}>Ho finito</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <View style={styles.plateGuide} pointerEvents="none" accessibilityLabel="Area di inquadratura del piatto" />

      {/* Overlays replace the pill and the actions while they are open. */}
      <View style={[styles.bottom, !showControls && styles.hidden]} pointerEvents={showControls ? 'auto' : 'none'}>
        <Pressable
          style={styles.chip}
          accessibilityRole="button"
          accessibilityHint="Apre il riepilogo del pasto"
          onPress={() => setSheet('open')}
        >
          <View style={[styles.dot, { backgroundColor: pillLight === 'amber' ? colors.amber : colors.green }]} />
          <Text style={styles.chipText}>
            {pillKcal ? `${MEAL_LABELS[currentMeal]} · ${pillKcal}` : MEAL_LABELS[currentMeal]}
          </Text>
        </Pressable>

        <View style={styles.actions}>
          <Pressable
            style={[styles.done, busy && styles.doneBusy]}
            accessibilityRole="button"
            accessibilityHint="Fotografa il piatto inquadrato e mostra la porzione consigliata"
            accessibilityState={{ busy }}
            disabled={busy}
            onPress={() => {
              void onDone();
            }}
          >
            {busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.doneText}>Fotografa</Text>}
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

      {eatenDish?.served ? (
        <EatenOverlay
          dishName={eatenDish.name}
          served={eatenDish.served}
          onConfirm={confirmEaten}
          noNumbers={noNumbers}
          onCancel={() => setEatenFor(null)}
        />
      ) : null}

      {sheet !== 'closed' ? (
        <MealSheet
          summary={summary}
          next={guidance.next}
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
            setEatenFor(dish.id);
          }}
        />
      ) : null}

      {page === 'day' ? (
        <TodayScreen
          day={day}
          guidance={guidance}
          currentMeal={currentMeal}
          onChooseMeal={chooseMeal}
          now={new Date()}
          noNumbers={noNumbers}
          onClose={closePage}
          onOpenSettings={() => setPage('settings')}
          weight={weight}
          week={week}
          todayTargetKcal={targetKcal}
          checkIn={checkIn}
          onAnswerCheckIn={answerCheckIn}
          onOpenProgress={() => setPage('progress')}
          onWeighIn={() => setWeighing(true)}
          onOpenGoal={() => openGoal('day')}
        />
      ) : null}

      {page === 'settings' ? (
        <SettingsScreen
          onClose={backToDay}
          onEraseData={eraseData}
          onOpenGoal={() => openGoal('settings')}
          onOpenAdmin={() => setPage('admin')}
        />
      ) : null}

      {page === 'goal' ? <GoalScreen onClose={() => setPage(goalFrom)} /> : null}

      {page === 'admin' ? <AdminScreen onClose={() => setPage('settings')} /> : null}

      {page === 'progress' ? (
        <ProgressScreen onClose={backToDay} onOpenGoal={() => openGoal('progress')} todayEatenKcal={todayEaten} />
      ) : null}

      {page === 'day' && weighing ? (
        <WeighInOverlay lastKg={weighIns[0]?.kg} onSave={saveWeighIn} onCancel={() => setWeighing(false)} />
      ) : null}

      {/* Rendered last so it stays above every overlay. */}
      {toast ? (
        <View key={toast.id} style={styles.toast} accessibilityLiveRegion="polite">
          <Text style={styles.toastText} numberOfLines={5}>
            {toast.message}
          </Text>
          {toast.undo ? (
            <Pressable accessibilityRole="button" hitSlop={12} onPress={onUndo}>
              <Text style={styles.undoText}>Annulla</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.camera, paddingHorizontal: 24, paddingTop: 64, paddingBottom: 40 },
  top: { alignItems: 'center' },
  topRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: 8 },
  shrink: { flexShrink: 1 },
  finish: { marginLeft: 'auto', backgroundColor: colors.white },
  finishText: { color: colors.ink, fontSize: 15, fontWeight: '700' },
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
  actions: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  done: {
    flex: 1,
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
