import { useEffect } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { goalJourney, summarizeWeeks, type HistoryDayVerdict, type WeekHistory } from '@foodlance/budget-engine';
import { formatKg, formatKgDelta, localDay } from '../goal';
import { usePastDayTotals } from '../hooks/usePastDayTotals';
import { useSettings } from '../state/settingsStore';
import { useWeightStore } from '../state/weightStore';
import { colors, radius } from '../theme';
import { AdBanner } from './AdBanner';

interface Props {
  onClose: () => void;
  onOpenGoal: () => void;
  /** kcal logged today so far, for the current week. */
  todayEatenKcal: number;
}

const WEEKS = 12;
const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const MONTHS_LONG = [
  'gennaio',
  'febbraio',
  'marzo',
  'aprile',
  'maggio',
  'giugno',
  'luglio',
  'agosto',
  'settembre',
  'ottobre',
  'novembre',
  'dicembre',
];

const dayNum = (d: string) => Number(d.slice(8, 10));
const monthIdx = (d: string) => Number(d.slice(5, 7)) - 1;

function weekLabel(w: WeekHistory, index: number): string {
  if (index === 0) return 'Questa settimana';
  if (index === 1) return 'La settimana scorsa';
  const a = `${dayNum(w.start)} ${MONTHS[monthIdx(w.start)]}`;
  const b = `${dayNum(w.end)} ${MONTHS[monthIdx(w.end)]}`;
  return `${a} – ${b}`;
}

const DOT: Record<HistoryDayVerdict, object> = {
  inLine: { backgroundColor: colors.green },
  over: { backgroundColor: colors.amber },
  low: { borderWidth: 2, borderColor: colors.green },
  none: { borderWidth: 1, borderColor: colors.muted },
  today: { borderWidth: 2, borderColor: colors.ink },
  future: { backgroundColor: colors.line },
};

/** Weekly weights as dots between the start and target lines (no chart library needed). */
function WeightChart({ weeks, startKg, targetKg }: { weeks: WeekHistory[]; startKg?: number; targetKg?: number }) {
  const points = [...weeks].reverse().filter((w) => w.weightKg !== null);
  if (points.length < 2) return null;
  const values = points.map((w) => w.weightKg!).concat(startKg ?? [], targetKg ?? []);
  const max = Math.max(...values) + 0.5;
  const min = Math.min(...values) - 0.5;
  const y = (kg: number) => ((max - kg) / (max - min)) * 100;
  return (
    <View style={styles.chartCard}>
      <Text style={styles.cardTitle}>Il peso, settimana per settimana</Text>
      <View style={styles.chart} accessible accessibilityLabel={points.map((w) => formatKg(w.weightKg!)).join(', ')}>
        {targetKg !== undefined ? (
          <View style={[styles.line, styles.targetLine, { top: `${y(targetKg)}%` }]}>
            <Text style={styles.lineLabel}>obiettivo {formatKg(targetKg)}</Text>
          </View>
        ) : null}
        {startKg !== undefined ? (
          <View style={[styles.line, { top: `${y(startKg)}%` }]}>
            <Text style={styles.lineLabel}>inizio {formatKg(startKg)}</Text>
          </View>
        ) : null}
        <View style={styles.plot}>
          {points.map((w) => (
            <View key={w.start} style={styles.column}>
              <View style={[styles.point, { top: `${y(w.weightKg!)}%` }]} />
            </View>
          ))}
        </View>
      </View>
      <View style={styles.columns}>
        {points.map((w) => (
          <Text key={w.start} style={styles.axis}>
            {dayNum(w.start)}/{monthIdx(w.start) + 1}
          </Text>
        ))}
      </View>
    </View>
  );
}

/**
 * "Andamento": the journey to the weight goal and the past weeks at a glance, so the
 * long view is not lost once a week is over. Opened from "Oggi".
 */
export function ProgressScreen({ onClose, onOpenGoal, todayEatenKcal }: Props) {
  const { settings } = useSettings();
  const { weighIns } = useWeightStore();
  const today = localDay(new Date());
  const totals = usePastDayTotals(today, 0, WEEKS * 7);
  const { noNumbers, dailyTargetKcal, weightGoal } = settings;
  const weeks = summarizeWeeks(totals, todayEatenKcal, today, dailyTargetKcal, weighIns, WEEKS);
  const journey = weightGoal ? goalJourney(weightGoal, weighIns, today) : null;
  const pastWeeks = weeks.slice(1).filter((w) => w.loggedDays > 0);
  const inLine = pastWeeks.reduce((s, w) => s + w.inLineDays, 0);
  const logged = pastWeeks.reduce((s, w) => s + w.loggedDays, 0);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          Andamento
        </Text>
        <Pressable accessibilityRole="button" hitSlop={12} onPress={onClose}>
          <Text style={styles.close}>Chiudi</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.list}>
        {journey ? (
          <View style={[styles.card, journey.reached && styles.cardGood]}>
            <Text style={styles.cardTitle}>
              {journey.reached ? '🎉 Obiettivo raggiunto' : `Da ${formatKg(journey.startKg)} a ${formatKg(journey.targetKg)}`}
            </Text>
            <View
              style={styles.bar}
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: 100, now: Math.round(journey.doneShare * 100) }}
            >
              <View style={[styles.barFill, { width: `${journey.doneShare * 100}%` }]} />
              {!journey.reached ? <View style={[styles.tick, { left: `${journey.expectedShare * 100}%` }]} /> : null}
            </View>
            <Text style={styles.cardBody}>
              {journey.reached
                ? `Sei a ${formatKg(journey.currentKg)}. Ora l’obiettivo è mantenerlo.`
                : `Hai fatto il ${Math.round(journey.doneShare * 100)}% del percorso: ${formatKgDelta(-journey.lostKg)} su ${formatKgDelta(-journey.totalKg)}, in ${journey.weeksSinceStart} ${journey.weeksSinceStart === 1 ? 'settimana' : 'settimane'}. La tacca indica dove saresti al ritmo scelto.`}
            </Text>
            {journey.etaDay ? (
              <Text style={styles.cardBody}>
                Al ritmo scelto arrivi intorno a {MONTHS_LONG[monthIdx(journey.etaDay)]} {journey.etaDay.slice(0, 4)}.
              </Text>
            ) : null}
          </View>
        ) : (
          <Pressable style={styles.card} accessibilityRole="button" onPress={onOpenGoal}>
            <Text style={styles.cardTitle}>Nessun obiettivo di peso</Text>
            <Text style={styles.cardBody}>Impostalo per vedere qui il percorso e quando ci arrivi.</Text>
            <Text style={styles.action}>Imposta l’obiettivo</Text>
          </Pressable>
        )}

        <WeightChart weeks={weeks} startKg={weightGoal?.startKg} targetKg={weightGoal?.targetKg} />

        <Text style={styles.section}>Le settimane</Text>
        {logged > 0 ? (
          <Text style={styles.summary}>
            Nelle settimane passate: {inLine} {inLine === 1 ? 'giorno' : 'giorni'} in linea su {logged} registrati.
          </Text>
        ) : null}
        {weeks.map((w, i) => (
          <View key={w.start} style={styles.week}>
            <View style={styles.weekHead}>
              <Text style={styles.weekTitle}>{weekLabel(w, i)}</Text>
              {w.weightKg !== null ? (
                <Text style={styles.weekWeight}>
                  {formatKg(w.weightKg)}
                  {w.weightChangeKg !== null ? ` (${formatKgDelta(w.weightChangeKg)})` : ''}
                </Text>
              ) : null}
            </View>
            <View style={styles.dots}>
              {w.days.map((d) => (
                <View key={d.day} style={[styles.dot, DOT[d.verdict]]} />
              ))}
            </View>
            <Text style={styles.weekBody}>
              {w.loggedDays === 0
                ? i === 0
                  ? 'Ancora nessun giorno concluso.'
                  : 'Nessun pasto registrato.'
                : `${w.inLineDays} ${w.inLineDays === 1 ? 'giorno' : 'giorni'} in linea su ${w.loggedDays}` +
                  (noNumbers || w.avgKcal === null ? '' : ` · media ${w.avgKcal} kcal al giorno`)}
            </Text>
          </View>
        ))}

        <Text style={styles.note}>
          I giorni passati sono confrontati con l’obiettivo di oggi: se l’hai cambiato, il giudizio è indicativo.
        </Text>
        <AdBanner />
      </ScrollView>
    </View>
  );
}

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
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 16 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  close: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  list: { gap: 14, paddingBottom: 24 },
  card: { borderRadius: radius.card, padding: 16, gap: 8, backgroundColor: colors.line },
  cardGood: { backgroundColor: '#E4F0EA' },
  cardTitle: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  cardBody: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  action: { color: colors.primary, fontSize: 16, fontWeight: '700' },
  bar: { height: 12, borderRadius: 6, backgroundColor: colors.white, marginVertical: 4 },
  barFill: { height: 12, borderRadius: 6, backgroundColor: colors.green },
  tick: { position: 'absolute', top: -4, width: 2, height: 20, marginLeft: -1, backgroundColor: colors.ink },
  chartCard: { borderRadius: radius.card, padding: 16, gap: 8, borderWidth: 1, borderColor: colors.line },
  chart: { height: 140, marginTop: 4 },
  line: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1, borderColor: colors.muted, borderStyle: 'dashed' },
  targetLine: { borderColor: colors.primary },
  lineLabel: { color: colors.muted, fontSize: 11, alignSelf: 'flex-end', marginTop: 1 },
  plot: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, flexDirection: 'row' },
  columns: { flexDirection: 'row' },
  column: { flex: 1, alignItems: 'center' },
  point: { position: 'absolute', width: 10, height: 10, marginTop: -5, borderRadius: 5, backgroundColor: colors.ink },
  axis: { flex: 1, textAlign: 'center', color: colors.muted, fontSize: 11 },
  section: { color: colors.ink, fontSize: 20, fontWeight: '700', marginTop: 6 },
  summary: { color: colors.muted, fontSize: 15, marginTop: -6 },
  week: { gap: 6, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  weekHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  weekTitle: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  weekWeight: { color: colors.muted, fontSize: 14 },
  dots: { flexDirection: 'row', gap: 8 },
  dot: { width: 16, height: 16, borderRadius: 8 },
  weekBody: { color: colors.muted, fontSize: 14 },
  note: { color: colors.muted, fontSize: 13, marginTop: 8 },
});
