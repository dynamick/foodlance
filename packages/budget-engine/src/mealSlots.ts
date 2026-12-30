import type { MealSlot, MealType } from './types';

const hm = (h: number, m = 0) => h * 60 + m;

/**
 * Default meal windows. These are starting hypotheses from the design doc,
 * meant to be personalised per user (e.g. shift workers).
 */
export const DEFAULT_MEAL_SLOTS: readonly MealSlot[] = [
  { type: 'colazione', startMinute: hm(6, 30), endMinute: hm(9, 30) },
  { type: 'spuntino', startMinute: hm(9, 30), endMinute: hm(11, 30) },
  { type: 'pranzo', startMinute: hm(12), endMinute: hm(14, 30) },
  { type: 'merenda', startMinute: hm(15), endMinute: hm(17, 30) },
  { type: 'cena', startMinute: hm(19), endMinute: hm(22) },
];

export interface MealClassification {
  type: MealType;
  /**
   * 'slot' when the time falls inside a window; 'nearest' when it does not and the
   * app must ask the user to confirm with a single tap.
   */
  source: 'slot' | 'nearest';
}

export function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/** Circular distance on a 24h clock, so 23:50 is close to 00:10. */
function clockDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 1440;
  return Math.min(d, 1440 - d);
}

function distanceToSlot(minute: number, slot: MealSlot): number {
  if (minute >= slot.startMinute && minute < slot.endMinute) return 0;
  return Math.min(clockDistance(minute, slot.startMinute), clockDistance(minute, slot.endMinute));
}

/**
 * Infers the meal type from the local time. The user's explicit choice always wins
 * over this result; callers should treat `source: 'nearest'` as a suggestion.
 */
export function classifyMealByTime(
  at: Date | number,
  slots: readonly MealSlot[] = DEFAULT_MEAL_SLOTS,
): MealClassification {
  if (slots.length === 0) throw new Error('At least one meal slot is required');
  const minute = typeof at === 'number' ? at : minutesOfDay(at);

  const inside = slots.find((s) => minute >= s.startMinute && minute < s.endMinute);
  if (inside) return { type: inside.type, source: 'slot' };

  let best = slots[0]!;
  for (const slot of slots) {
    if (distanceToSlot(minute, slot) < distanceToSlot(minute, best)) best = slot;
  }
  return { type: best.type, source: 'nearest' };
}
