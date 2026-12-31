import {
  DEFAULT_MEAL_SLOTS,
  mealVerdict,
  type DayGuidance,
  type DayMeal,
  type MealSummary,
  type MealType,
} from '@foodlance/budget-engine';

export const MEAL_LABELS: Record<MealType, string> = {
  colazione: 'Colazione',
  spuntino: 'Spuntino',
  pranzo: 'Pranzo',
  merenda: 'Merenda',
  cena: 'Cena',
};

function formatMinute(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${h}:${m.toString().padStart(2, '0')}`;
}

/** "12:00–14:30" for the default slot of the given meal. */
export function mealSlotLabel(meal: MealType): string {
  const slot = DEFAULT_MEAL_SLOTS.find((s) => s.type === meal);
  return slot ? `${formatMinute(slot.startMinute)}–${formatMinute(slot.endMinute)}` : '';
}

export function formatTime(date: Date): string {
  return `${date.getHours()}:${date.getMinutes().toString().padStart(2, '0')}`;
}

/** Plain, non-judgmental status line under the meal bar; `noNumbers` hides kcal. */
export function mealStatusText(summary: MealSummary, noNumbers = false): string {
  const p = summary.progress;
  if (!p) return 'Hai già raggiunto il budget di oggi';
  if (noNumbers) {
    if (p.status === 'notStarted') return 'Nessun piatto ancora';
    if (p.status === 'under') return 'Ancora spazio in questo pasto';
    if (p.status === 'onPlan') return 'In linea con il previsto';
    return 'Oltre il previsto';
  }
  switch (p.status) {
    case 'notStarted':
      return 'Nessun piatto ancora';
    case 'under':
      return `Ancora circa ${-p.deltaKcal} kcal disponibili`;
    case 'onPlan':
      return 'In linea con il previsto';
    case 'over':
      return `Circa ${p.deltaKcal} kcal oltre il previsto`;
  }
}

export function dishCountLabel(n: number): string {
  return n === 1 ? '1 piatto' : `${n} piatti`;
}

/** Neutral status line of a meal row in "Oggi" (design doc §4.1), always in kcal. */
export function dayMealStatusText(
  m: DayMeal,
  noNumbers = false,
): { text: string; tone: 'muted' | 'ink' | 'amber' } {
  const p = m.progress;
  const delta = p
    ? p.status === 'over'
      ? noNumbers
        ? 'Sopra il previsto'
        : `${p.deltaKcal} kcal sopra il previsto`
      : p.status === 'under'
        ? noNumbers
          ? 'Sotto il previsto'
          : `${-p.deltaKcal} kcal sotto il previsto`
        : p.status === 'onPlan'
          ? 'In linea con il previsto'
          : null
    : null;
  const over = p?.status === 'over';

  switch (m.status) {
    case 'skipped':
      return { text: 'Nessun pasto registrato', tone: 'muted' };
    case 'done':
      return { text: delta ?? (noNumbers ? 'Registrato' : `${m.eatenKcal} kcal`), tone: over ? 'amber' : 'muted' };
    case 'current':
      if (m.plannedKcal === 0) return { text: 'In corso · budget di oggi già raggiunto', tone: 'ink' };
      if (m.eatenKcal === 0) {
        return { text: noNumbers ? 'In corso' : `In corso · ${m.plannedKcal} kcal previsti`, tone: 'ink' };
      }
      return { text: `In corso · ${delta ?? ''}`, tone: over ? 'amber' : 'ink' };
    case 'upcoming':
      return { text: noNumbers ? 'Da decidere' : `Da decidere · circa ${m.plannedKcal} kcal`, tone: 'muted' };
  }
}

/** "a cena", "a pranzo", "a colazione", "allo spuntino", "alla merenda". */
function atMeal(meal: MealType): string {
  if (meal === 'spuntino') return 'allo spuntino';
  if (meal === 'merenda') return 'alla merenda';
  return `a ${MEAL_LABELS[meal].toLowerCase()}`;
}

export type GuideTone = 'good' | 'amber' | 'ink';

/**
 * Guide line for one meal (meal sheet, confirmation after "Registra"): a thumbs up when
 * in line, otherwise how far over and what is left for the next meal. Never a penalty.
 */
export function mealGuideText(
  meal: MealType,
  eatenKcal: number,
  plannedKcal: number,
  next: DayGuidance['next'],
  noNumbers = false,
): { text: string; tone: GuideTone } | null {
  const verdict = mealVerdict(eatenKcal, plannedKcal);
  const label = MEAL_LABELS[meal];
  if (verdict === 'none') return null;
  if (verdict === 'good') return { text: `👍 ${label} in linea con il previsto`, tone: 'good' };
  const over = Math.max(0, eatenKcal - plannedKcal);
  const head = noNumbers ? `${label} un po’ sopra il previsto` : `${label} sopra di circa ${over} kcal`;
  const tail = next
    ? noNumbers
      ? `: ${atMeal(next.meal)} tieniti leggero`
      : `: ${atMeal(next.meal)} restano circa ${next.plannedKcal} kcal`
    : ': per oggi resta leggero, domani si riparte';
  return { text: head + tail, tone: 'amber' };
}

/** The day card at the top of "Oggi" (design doc §4.2). */
export function dayGuideText(
  g: DayGuidance,
  currentMeal: MealType,
  noNumbers = false,
): { title: string; body: string; tone: GuideTone } {
  const left = noNumbers ? '' : ` Ti restano circa ${g.remainingKcal} kcal per oggi.`;
  const room = g.extraRoom
    ? ` Finora hai mangiato poco: ${atMeal(currentMeal)} puoi fare un pasto completo.`
    : '';
  switch (g.verdict) {
    case 'start':
      return {
        title: 'La giornata è tutta da costruire',
        body: `Prima di mangiare, fotografa il piatto: ti dico quanto servirtene.${left}${room}`,
        tone: 'ink',
      };
    case 'over':
      return {
        title: 'Oggi sei un po’ sopra',
        body: noNumbers
          ? 'Per il resto della giornata scegli piatti leggeri. Domani si riparte: recuperiamo piano, nei prossimi giorni.'
          : `Circa ${g.overKcal} kcal oltre l’obiettivo. Per il resto della giornata scegli piatti leggeri. Domani si riparte: recuperiamo piano, al massimo 100 kcal al giorno.`,
        tone: 'amber',
      };
    case 'low':
      return {
        title: 'Oggi hai mangiato poco',
        body: noNumbers
          ? 'Sei ben sotto l’obiettivo: se hai fame, uno spuntino ci sta.'
          : `Mancano circa ${g.remainingKcal} kcal all’obiettivo: se hai fame, uno spuntino ci sta.`,
        tone: 'ink',
      };
    case 'onTrack': {
      const score =
        g.ratedMeals > 0 ? ` ${g.goodMeals} ${g.ratedMeals === 1 ? 'pasto' : 'pasti'} su ${g.ratedMeals} in linea.` : '';
      if (g.overMeal) {
        const tail = g.next
          ? noNumbers
            ? ` ${MEAL_LABELS[g.overMeal.meal]} un po’ sopra: ${atMeal(g.next.meal)} tieniti leggero.`
            : ` ${MEAL_LABELS[g.overMeal.meal]} sopra di circa ${g.overMeal.overKcal} kcal: ${atMeal(g.next.meal)} restano circa ${g.next.plannedKcal} kcal.`
          : '';
        return { title: 'Giornata ancora in linea', body: `${score.trim()}${tail}${left}`.trim(), tone: 'ink' };
      }
      return { title: '👍 Giornata in linea', body: `${score.trim()}${left}${room}`.trim(), tone: 'good' };
    }
  }
}
