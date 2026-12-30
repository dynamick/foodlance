export const MEAL_TYPES = ['colazione', 'spuntino', 'pranzo', 'merenda', 'cena'] as const;

export type MealType = (typeof MEAL_TYPES)[number];

/** Inclusive-exclusive time window expressed in minutes since local midnight. */
export interface MealSlot {
  type: MealType;
  startMinute: number;
  endMinute: number;
}

/** Calorie estimate as a range: estimates are never shown as a single exact value. */
export interface KcalRange {
  min: number;
  max: number;
}

/** Soft traffic light: there is intentionally no red state. */
export type TrafficLight = 'green' | 'amber';
