import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { adjustRange, decidePlate, type KcalRange, type PlateDecision } from '@foodlance/budget-engine';
import { portionHeadline, portionTip } from '../portionText';
import { DishPicker } from './DishPicker';
import { colors, radius } from '../theme';
import type { DishSource } from '../usage';
import type { DishOption, PlateEstimate } from '../vision/estimatePlate';

interface Props {
  estimate: PlateEstimate;
  /** kcal still available for the current meal (planned - eaten). */
  budgetKcal: number;
  /**
   * `name`: the dish (possibly picked by the user); `kcal`: recommended portion;
   * `served`: whole plate after the quick-question answer.
   */
  onConfirm: (result: {
    name: string;
    kcal: KcalRange;
    served: KcalRange;
    decision: PlateDecision;
    /** How the dish was identified, for the opt-in statistics. */
    source: DishSource;
  }) => void;
  onCancel: () => void;
  /** Hide the kcal range (settings): advice and traffic light stay. */
  noNumbers?: boolean;
}

function badge(d: PlateDecision): string {
  if (d.message === 'fits') return 'Ci sei';
  if (d.message === 'near') return 'Vicino al budget';
  return 'Porzione consigliata';
}

/**
 * State 2 of the flow (Figma 05 · Decisione): estimate range, recommended share of
 * the plate as a practical fraction with a tip to serve it, soft traffic light and
 * at most one quick question, over the camera. When the photo is not a recognized
 * dish there is no estimate at all: the user picks the dish (candidates or the
 * full list) or takes the photo again.
 */
export function DecisionOverlay({ estimate, budgetKcal, onConfirm, onCancel, noNumbers = false }: Props) {
  const [answer, setAnswer] = useState<number | null>(null);
  // A dish the user picked among the candidates or in the list: it replaces the models' guess.
  const [picked, setPicked] = useState<DishOption | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [pickedFromList, setPickedFromList] = useState(false);
  const source: DishSource = picked ? (pickedFromList ? 'list' : 'candidate') : 'recognized';

  const dishName = picked ? picked.name : estimate.name;
  // The quick question refers to the models' dish, so it hides once the user picks another.
  const question = picked ? undefined : estimate.question;

  // Local recalculation on every answer or pick, no new inference (design doc §4).
  const plateKcal = useMemo(() => {
    if (picked) return picked.kcal;
    if (!estimate.kcal) return null;
    const chosen = answer === null ? undefined : estimate.question?.answers[answer];
    return chosen ? adjustRange(estimate.kcal, chosen.delta) : estimate.kcal;
  }, [answer, estimate, picked]);
  // No dish, no decision: an unknown object never gets kcal or a portion.
  const decision = useMemo(() => (plateKcal ? decidePlate(budgetKcal, plateKcal) : null), [budgetKcal, plateKcal]);
  const green = decision?.light === 'green';

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCancel();
      return true;
    });
    return () => sub.remove();
  }, [onCancel]);

  return (
    <View style={styles.layer}>
      <View style={styles.topChip}>
        <Text style={styles.topChipText}>Passo 2 di 2 · Controlla e registra</Text>
      </View>

      <View style={styles.bottom}>
        {decision && plateKcal ? (
          <View style={styles.card} accessibilityLiveRegion="polite">
            <Text style={styles.dishName}>{dishName}</Text>
            {noNumbers ? null : (
              <>
                <Text style={styles.muted}>Stima per questo piatto</Text>
                <Text style={styles.range}>
                  {plateKcal.min}–{plateKcal.max} kcal
                </Text>
              </>
            )}
            <Text style={styles.headline}>{portionHeadline(decision)}</Text>
            <Text style={styles.tip}>{portionTip(decision)}</Text>
            <View style={[styles.badge, { backgroundColor: green ? '#DDF3E6' : colors.amberLight }]}>
              <View style={[styles.dot, { backgroundColor: green ? colors.green : colors.amber }]} />
              <Text style={[styles.badgeText, { color: green ? colors.primary : colors.amberInk }]}>{badge(decision)}</Text>
            </View>
          </View>
        ) : (
          <View style={styles.card} accessibilityLiveRegion="polite">
            <Text style={styles.dishName}>
              {estimate.status === 'notFood' ? 'Non vedo cibo in questa foto' : 'Non riesco a capire che piatto è'}
            </Text>
            <Text style={styles.tip}>
              {estimate.candidates.length > 0
                ? 'Se è uno di questi, toccalo. Altrimenti sceglilo dalla lista o rifai la foto, più da vicino e con più luce.'
                : 'Se è cibo, sceglilo dalla lista o rifai la foto, più da vicino e con più luce.'}
            </Text>
          </View>
        )}

        {estimate.candidates.length > 0 ? (
          <View style={styles.question}>
            <Text style={styles.questionText}>{estimate.status === 'recognized' ? 'Non è questo? Tocca' : 'È uno di questi?'}</Text>
            <View style={styles.answers}>
              {estimate.candidates.map((c) => {
                const selected = picked?.key === c.key;
                return (
                  <Pressable
                    key={c.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    // Tapping the selected dish again goes back to the models' guess.
                    onPress={() => {
                      setPicked(selected ? null : c);
                      setPickedFromList(false);
                    }}
                    style={[styles.answer, selected && styles.answerSelected]}
                  >
                    <Text style={[styles.answerText, selected && styles.answerTextSelected]}>{c.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {question ? (
          <View style={styles.question}>
            <Text style={styles.questionText}>{question.text}</Text>
            <View style={styles.answers}>
              {question.answers.map((a, i) => {
                const selected = answer === i;
                return (
                  <Pressable
                    key={a.label}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    // Tapping the selected answer again clears it (back to the default estimate).
                    onPress={() => setAnswer(selected ? null : i)}
                    style={[styles.answer, selected && styles.answerSelected]}
                  >
                    <Text style={[styles.answerText, selected && styles.answerTextSelected]}>{a.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {decision && plateKcal ? (
          <>
            <Pressable
              style={styles.primary}
              accessibilityRole="button"
              accessibilityHint="Registra la porzione consigliata nel pasto in corso"
              onPress={() => onConfirm({ name: dishName, kcal: decision.portionKcal, served: plateKcal, decision, source })}
            >
              <Text style={styles.primaryText}>Registra il piatto</Text>
            </Pressable>
            <View style={styles.secondaryRow}>
              <Pressable style={styles.secondary} accessibilityRole="button" hitSlop={8} onPress={onCancel}>
                <Text style={styles.secondaryText}>Rifai la foto</Text>
              </Pressable>
              <Pressable style={styles.secondary} accessibilityRole="button" hitSlop={8} onPress={() => setListOpen(true)}>
                <Text style={styles.secondaryText}>Scegli dalla lista</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            <Pressable
              style={styles.primary}
              accessibilityRole="button"
              accessibilityHint="Apre l'elenco dei piatti da cercare per nome"
              onPress={() => setListOpen(true)}
            >
              <Text style={styles.primaryText}>Scegli dalla lista</Text>
            </Pressable>
            <Pressable style={styles.secondary} accessibilityRole="button" hitSlop={8} onPress={onCancel}>
              <Text style={styles.secondaryText}>Rifai la foto</Text>
            </Pressable>
          </>
        )}
      </View>

      {listOpen ? (
        <DishPicker
          noNumbers={noNumbers}
          onClose={() => setListOpen(false)}
          onPick={(dish) => {
            setPicked(dish);
            setPickedFromList(true);
            setListOpen(false);
          }}
        />
      ) : null}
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
    paddingTop: 64,
    paddingBottom: 32,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  topChip: {
    alignSelf: 'center',
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  topChipText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  bottom: { marginTop: 'auto', gap: 12 },
  card: { backgroundColor: colors.white, borderRadius: radius.card, padding: 20, gap: 6, alignItems: 'flex-start' },
  muted: { color: colors.muted, fontSize: 14 },
  tip: { color: colors.muted, fontSize: 14, lineHeight: 19, marginTop: 4 },
  dishName: { color: colors.ink, fontSize: 17, fontWeight: '600' },
  range: { color: colors.ink, fontSize: 30, fontWeight: '700' },
  headline: { color: colors.primary, fontSize: 20, fontWeight: '600' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginTop: 4,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  badgeText: { fontSize: 14, fontWeight: '600' },
  question: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
  },
  questionText: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  answers: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  answer: { borderRadius: radius.pill, paddingHorizontal: 18, paddingVertical: 8, backgroundColor: colors.line },
  answerSelected: { backgroundColor: colors.primary },
  answerText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  answerTextSelected: { color: colors.white },
  primary: {
    height: 56,
    borderRadius: radius.button,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: colors.white, fontSize: 17, fontWeight: '600' },
  secondary: { alignSelf: 'center', paddingVertical: 4 },
  secondaryRow: { flexDirection: 'row', justifyContent: 'center', gap: 32 },
  secondaryText: { color: colors.white, fontSize: 15, fontWeight: '600' },
});
