import { DEFAULT_MEAL_SLOTS, type MealSummary, type MealType } from '@foodlance/budget-engine';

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

/** Plain, non-judgmental status line under the meal bar. */
export function mealStatusText(summary: MealSummary): string {
  const p = summary.progress;
  if (!p) return 'Hai già raggiunto il budget di oggi';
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
