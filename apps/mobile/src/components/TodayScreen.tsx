import { useEffect, useRef } from 'react';
import { AccessibilityInfo, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  MEAL_TYPES,
  mealVerdict,
  type DayGuidance,
  type DayMeal,
  type DaySummary,
  type MealType,
  type CheckIn,
  type WeekSummary,
  type WeightProgress,
} from '@foodlance/budget-engine';
import { checkInText, weekCardText, weightCardText } from '../goal';
import { dayGuideText, dayMealStatusText, formatTime, MEAL_LABELS, mealSlotLabel } from '../meals';
import { colors, radius } from '../theme';
import { AdBanner } from './AdBanner';

interface Props {
  day: DaySummary;
  guidance: DayGuidance;
  /** Null when no weight goal is set. */
  weight: WeightProgress | null;
  onWeighIn: () => void;
  week: WeekSummary;
  /** Today's target after the weekly recovery. */
  todayTargetKcal: number;
  /** Adaptive-goal proposal, when there is one. */
  checkIn: CheckIn | null;
  onAnswerCheckIn: (accept: boolean) => void;
  /** Opens "Andamento": past weeks and the journey to the goal. */
  onOpenProgress: () => void;
  onOpenGoal: () => void;
  now: Date;
  onClose: () => void;
  onOpenSettings: () => void;
  /** The meal in progress: chosen by the clock unless the user picked another one. */
  currentMeal: MealType;
  onChooseMeal: (meal: MealType) => void;
  /** Hide kcal figures (settings). */
  noNumbers?: boolean;
}

const WEEKDAY = ['D', 'L', 'M', 'M', 'G', 'V', 'S'];
const WEEKDAY_LONG = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const VERDICT_LABEL = { inLine: 'in linea', over: 'sopra', low: 'poco', none: 'non registrato', today: 'oggi' } as const;

const TONE_COLOR = { muted: colors.muted, ink: colors.ink, amber: colors.amberInk } as const;

function MealRow({ m, noNumbers }: { m: DayMeal; noNumbers: boolean }) {
  const status = dayMealStatusText(m, noNumbers);
  // Thumbs up on past and current meals in line with their plan.
  const thumbsUp = (m.status === 'done' || m.status === 'current') && mealVerdict(m.eatenKcal, m.plannedKcal) === 'good';
  const p = m.progress;
  const kcal = noNumbers
    ? ''
    : m.status === 'skipped' ? '—' : m.status === 'upcoming' && m.eatenKcal === 0 ? `— / ${m.plannedKcal} kcal` : `${m.eatenKcal} / ${m.plannedKcal} kcal`;

  return (
    <View style={styles.row} accessible accessibilityLabel={[MEAL_LABELS[m.meal], kcal, status.text].filter(Boolean).join(', ')}>
      <View style={styles.rowHead}>
        <Text style={[styles.mealName, m.status === 'current' && styles.current]}>
          {MEAL_LABELS[m.meal]}
          {thumbsUp ? ' 👍' : ''}
          <Text style={styles.slot}>{'  ·  '}{mealSlotLabel(m.meal)}</Text>
        </Text>
        {kcal ? <Text style={styles.kcal}>{kcal}</Text> : null}
      </View>
      {/* Bar on a 140% scale: fill = eaten, tick = planned (design doc §4.1). */}
      <View style={styles.bar}>
        {p ? (
          <>
            <View
              style={[
                styles.fill,
                { width: `${p.fillRatio * 100}%`, backgroundColor: p.light === 'amber' ? colors.amber : colors.green },
              ]}
            />
            <View style={[styles.tick, { left: `${p.plannedTickRatio * 100}%` }]} />
          </>
        ) : null}
      </View>
      <Text style={[styles.status, { color: TONE_COLOR[status.tone] }]}>{status.text}</Text>
    </View>
  );
}

/**
 * Figma 07 · Oggi: a calm view of the whole day, one bar per meal. Reached from
 * the meal sheet; the camera stays the home screen.
 */
export function TodayScreen({
  day,
  guidance,
  weight,
  onWeighIn,
  onOpenGoal,
  week,
  todayTargetKcal,
  checkIn,
  onAnswerCheckIn,
  onOpenProgress,
  now, onClose, onOpenSettings, currentMeal, onChooseMeal, noNumbers = false }: Props) {
  // The camera button sits where "Ho finito" was on the after-meal screen. On Android
  // the release of the tap that opened this page reaches the new button too and
  // closes the page at once. A press counts only if its touch started on this page.
  const touchStarted = useRef(false);
  // Screen readers activate buttons without a touch on this page: no guard for them.
  const screenReader = useRef(false);
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      screenReader.current = on;
    });
  }, []);
  const guide = dayGuideText(guidance, currentMeal, noNumbers);
  const weightCard = weight ? weightCardText(weight) : null;
  const checkInCard = checkIn ? checkInText(checkIn, noNumbers) : null;
  const weekLabel = week.days
    .filter((d) => d.verdict !== 'today')
    .map((d) => `${WEEKDAY_LONG[new Date(`${d.day}T12:00:00`).getDay()]}: ${VERDICT_LABEL[d.verdict]}`)
    .join(', ');
  const ownTap = (action: () => void) => () => {
    if (!touchStarted.current && !screenReader.current) return;
    action();
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  return (
    <View
      style={styles.screen}
      onTouchStart={() => {
        touchStarted.current = true;
      }}
    >
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.title} accessibilityRole="header">
            Oggi
          </Text>
          <Pressable accessibilityRole="button" hitSlop={12} onPress={ownTap(onOpenSettings)}>
            <Text style={styles.settingsLink}>Impostazioni</Text>
          </Pressable>
        </View>
        <Text style={styles.subtitle}>
          {/* What is left for the day is in the guide card below. */}
          {`Ora ${formatTime(now)}`}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        <View
          style={[styles.card, guide.tone === 'good' && styles.cardGood, guide.tone === 'amber' && styles.cardAmber]}
          accessible
          accessibilityLabel={`${guide.title}. ${guide.body}`}
        >
          <Text style={styles.cardTitle}>{guide.title}</Text>
          {guide.body ? <Text style={styles.cardBody}>{guide.body}</Text> : null}
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>La settimana</Text>
          <View style={styles.dots} accessible accessibilityLabel={weekLabel}>
            {week.days.map((d) => (
              <View key={d.day} style={styles.dotCol}>
                <View style={[styles.weekDot, DOT_STYLE[d.verdict]]} />
                <Text style={styles.dotDay}>{WEEKDAY[new Date(`${d.day}T12:00:00`).getDay()]}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.cardBody}>{weekCardText(week, todayTargetKcal, noNumbers)}</Text>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={ownTap(onOpenProgress)}>
            <Text style={styles.cardAction}>Vedi le settimane passate</Text>
          </Pressable>
        </View>

        {checkInCard ? (
          <View style={[styles.card, styles.cardAmber]}>
            <Text style={styles.cardTitle}>{checkInCard.title}</Text>
            <Text style={styles.cardBody}>{checkInCard.body}</Text>
            <View style={styles.cardActions}>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={ownTap(() => onAnswerCheckIn(true))}>
                <Text style={styles.cardAction}>{checkInCard.yes}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={ownTap(() => onAnswerCheckIn(false))}>
                <Text style={styles.cardLink}>Lascio così</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {weight ? (
          <View style={styles.card} accessible={false}>
            <Text style={styles.cardTitle}>{weightCard?.title}</Text>
            <Text style={styles.cardBody}>{weightCard?.body}</Text>
            <View style={styles.cardActions}>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={ownTap(onWeighIn)}>
                <Text style={styles.cardAction}>{weight.weighInDue ? 'Registra il peso di oggi' : 'Aggiorna il peso'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={ownTap(onOpenProgress)}>
                <Text style={styles.cardLink}>Andamento</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Pressable style={styles.card} accessibilityRole="button" onPress={ownTap(onOpenGoal)}>
            <Text style={styles.cardTitle}>Vuoi arrivare a un peso?</Text>
            <Text style={styles.cardBody}>Imposta l’obiettivo: calcolo le kcal giuste per te e ti seguo con una pesata a settimana.</Text>
            <Text style={styles.cardAction}>Imposta l’obiettivo</Text>
          </Pressable>
        )}

        {/* The clock guesses the meal; one tap fixes it (e.g. a late lunch). */}
        <View style={styles.picker}>
          <Text style={styles.pickerLabel}>Pasto in corso</Text>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {MEAL_TYPES.map((m) => {
              const selected = m === currentMeal;
              return (
                <Pressable
                  key={m}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityHint={selected ? undefined : 'Imposta come pasto in corso'}
                  onPress={ownTap(() => onChooseMeal(m))}
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{MEAL_LABELS[m]}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        {day.meals.map((m) => (
          <MealRow key={m.meal} m={m} noNumbers={noNumbers} />
        ))}
        <Text style={styles.note}>Le stime sono indicative e non sostituiscono il parere di un professionista.</Text>
        <AdBanner />
      </ScrollView>

      <Pressable style={styles.primary} accessibilityRole="button" accessibilityHint="Apre la fotocamera" onPress={ownTap(onClose)}>
        <Text style={styles.primaryText}>Fotografa cosa stai per mangiare</Text>
      </Pressable>
    </View>
  );
}

// Week dots: green in line, amber over, outlined when light, empty when not logged.
const DOT_STYLE = {
  inLine: { backgroundColor: colors.green },
  over: { backgroundColor: colors.amber },
  low: { borderWidth: 2, borderColor: colors.green },
  none: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.muted },
  today: { borderWidth: 2, borderColor: colors.ink },
} as const;

const styles = StyleSheet.create({
  screen: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.white,
    paddingHorizontal: 24,
    paddingTop: 72,
    paddingBottom: 32,
  },
  header: { gap: 6, marginBottom: 24 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  settingsLink: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  subtitle: { color: colors.muted, fontSize: 16 },
  list: { gap: 18, paddingBottom: 24 },
  card: { borderRadius: radius.card, padding: 16, gap: 6, backgroundColor: colors.line },
  cardGood: { backgroundColor: '#E4F0EA' },
  cardAmber: { backgroundColor: '#FBEFD9' },
  cardTitle: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  cardBody: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  dots: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 4 },
  dotCol: { alignItems: 'center', gap: 4 },
  weekDot: { width: 18, height: 18, borderRadius: 9 },
  dotDay: { color: colors.muted, fontSize: 12 },
  cardActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  cardAction: { color: colors.primary, fontSize: 16, fontWeight: '700', marginTop: 4 },
  cardLink: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  picker: { gap: 8, marginBottom: 6 },
  pickerLabel: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: colors.line },
  chipSelected: { backgroundColor: colors.primary },
  chipText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  chipTextSelected: { color: colors.white },
  row: { gap: 6 },
  rowHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  mealName: { color: colors.ink, fontSize: 16, fontWeight: '600', flexShrink: 1 },
  current: { color: colors.primary },
  slot: { color: colors.muted, fontSize: 14, fontWeight: '400' },
  kcal: { color: colors.muted, fontSize: 14 },
  bar: { height: 10, borderRadius: 5, backgroundColor: colors.line },
  fill: { height: 10, borderRadius: 5 },
  tick: { position: 'absolute', top: -4, width: 2, height: 18, marginLeft: -1, backgroundColor: colors.ink },
  status: { fontSize: 14 },
  note: { color: colors.muted, fontSize: 13, marginTop: 8 },
  primary: {
    height: 56,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: colors.white, fontSize: 17, fontWeight: '600' },
});
