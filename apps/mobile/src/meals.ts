import { DEFAULT_MEAL_SLOTS, type DayMeal, type MealSummary, type MealType } from '@foodlance/budget-engine';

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
