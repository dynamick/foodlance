import { describe, expect, it } from 'vitest';
import { dayGuidance, mealVerdict, summarizeDay, type LoggedDish, type MealType } from './index';

const dish = (meal: MealType, kcal: number): LoggedDish => ({ meal, kcal: { min: kcal, max: kcal } });
const guide = (dishes: LoggedDish[], current: MealType) => dayGuidance(summarizeDay(dishes, current, 1800), 1800);

describe('mealVerdict', () => {
  it('has no verdict before anything is logged', () => {
    expect(mealVerdict(0, 500)).toBe('none');
  });

  it('counts up to 10% over the plan as good', () => {
    expect(mealVerdict(550, 500)).toBe('good');
    expect(mealVerdict(551, 500)).toBe('over');
  });

  it('treats anything eaten with no budget left as over', () => {
    expect(mealVerdict(100, 0)).toBe('over');
  });
});

describe('dayGuidance', () => {
  it('starts the day with the full target', () => {
    const g = guide([], 'colazione');
    expect(g.verdict).toBe('start');
    expect(g.remainingKcal).toBe(1800);
    expect(g.extraRoom).toBe(false);
  });

  it('rates meals in line with their plan', () => {
    const g = guide([dish('colazione', 350), dish('pranzo', 600)], 'pranzo');
    expect(g.verdict).toBe('onTrack');
    expect(g.ratedMeals).toBe(2);
    expect(g.goodMeals).toBe(2);
    expect(g.overMeal).toBeNull();
    expect(g.next).toEqual({ meal: 'merenda', plannedKcal: 150 });
  });

  it('points to the next meal when the current one goes over', () => {
    // Pranzo planned 700 (770 with tolerance), eaten 900.
    const g = guide([dish('colazione', 350), dish('pranzo', 900)], 'pranzo');
    expect(g.verdict).toBe('onTrack');
    expect(g.overMeal).toEqual({ meal: 'pranzo', overKcal: 200 });
    expect(g.goodMeals).toBe(1);
    expect(g.next).toEqual({ meal: 'merenda', plannedKcal: 110 });
  });

  it('marks the day over beyond the tolerance', () => {
    const g = guide([dish('pranzo', 2000)], 'cena');
    expect(g.verdict).toBe('over');
    expect(g.overKcal).toBe(200);
    expect(g.remainingKcal).toBe(0);
  });

  it('says the day was light once dinner is logged well below target', () => {
    const g = guide([dish('colazione', 300), dish('pranzo', 500), dish('cena', 300)], 'cena');
    expect(g.verdict).toBe('low');
    expect(g.remainingKcal).toBe(700);
  });

  it('gives extra room to the current meal after a skipped one', () => {
    const g = guide([], 'pranzo');
    expect(g.verdict).toBe('start');
    expect(g.extraRoom).toBe(true);
  });
});
