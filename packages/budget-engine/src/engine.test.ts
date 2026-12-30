import { describe, expect, it } from 'vitest';
import {
  classifyMealByTime,
  computeMealBudget,
  ingestedKcal,
  mealProgress,
  recommendPortion,
} from './index';

const at = (h: number, m = 0) => h * 60 + m;

describe('classifyMealByTime', () => {
  it('returns the slot when the time is inside a window', () => {
    expect(classifyMealByTime(at(13, 0))).toEqual({ type: 'pranzo', source: 'slot' });
    expect(classifyMealByTime(at(16, 0))).toEqual({ type: 'merenda', source: 'slot' });
  });

  it('treats window boundaries as start-inclusive', () => {
    expect(classifyMealByTime(at(9, 30)).type).toBe('spuntino');
  });

  it('suggests the nearest meal outside every window', () => {
    expect(classifyMealByTime(at(11, 50))).toEqual({ type: 'pranzo', source: 'nearest' });
    expect(classifyMealByTime(at(18, 30))).toEqual({ type: 'cena', source: 'nearest' });
  });

  it('handles times past midnight using a circular clock', () => {
    expect(classifyMealByTime(at(23, 30))).toEqual({ type: 'cena', source: 'nearest' });
  });

  it('accepts a Date', () => {
    expect(classifyMealByTime(new Date(2026, 0, 1, 8, 0)).type).toBe('colazione');
  });
});

describe('computeMealBudget', () => {
  it('splits the remaining day across remaining meals by weight', () => {
    const base = { dailyTargetKcal: 1800, consumedTodayKcal: 990, remainingMeals: ['merenda', 'cena'] as const };
    expect(computeMealBudget({ ...base, currentMeal: 'merenda' })).toBe(162);
    expect(computeMealBudget({ ...base, currentMeal: 'cena' })).toBe(648);
  });

  it('subtracts kcal declared for future meals', () => {
    const budget = computeMealBudget({
      dailyTargetKcal: 1800,
      consumedTodayKcal: 990,
      declaredPlannedKcal: 300,
      currentMeal: 'cena',
      remainingMeals: ['merenda', 'cena'],
    });
    expect(budget).toBe(408);
  });

  it('never returns a negative budget', () => {
    expect(
      computeMealBudget({ dailyTargetKcal: 1800, consumedTodayKcal: 2100, currentMeal: 'cena', remainingMeals: ['cena'] }),
    ).toBe(0);
  });

  it('rejects inconsistent input', () => {
    expect(() =>
      computeMealBudget({ dailyTargetKcal: 1800, consumedTodayKcal: 0, currentMeal: 'cena', remainingMeals: ['pranzo'] }),
    ).toThrow();
    expect(() =>
      computeMealBudget({ dailyTargetKcal: -1, consumedTodayKcal: 0, currentMeal: 'cena', remainingMeals: ['cena'] }),
    ).toThrow(RangeError);
  });
});

describe('recommendPortion', () => {
  it('is green when the whole plate fits', () => {
    expect(recommendPortion(500, { min: 380, max: 460 })).toEqual({ ratio: 1, percent: 100, light: 'green', message: 'fits' });
  });

  it('is amber and uses the upper bound when the budget is inside the range', () => {
    const r = recommendPortion(400, { min: 380, max: 460 });
    expect(r.light).toBe('amber');
    expect(r.message).toBe('near');
    expect(r.percent).toBe(85);
  });

  it('suggests a share when even the lower bound exceeds the budget', () => {
    const r = recommendPortion(300, { min: 380, max: 460 });
    expect(r.message).toBe('portion');
    expect(r.percent).toBe(65);
  });
});

describe('mealProgress', () => {
  it('marks an overshoot as amber, never red', () => {
    const p = mealProgress(160, 120);
    expect(p.status).toBe('over');
    expect(p.deltaKcal).toBe(40);
    expect(p.light).toBe('amber');
  });

  it('marks under plan as green', () => {
    expect(mealProgress(320, 350)).toMatchObject({ status: 'under', deltaKcal: -30, light: 'green' });
  });

  it('places the planned tick at 1/1.4 of the bar', () => {
    expect(mealProgress(0, 120).plannedTickRatio).toBeCloseTo(1 / 1.4);
    expect(mealProgress(0, 120).status).toBe('notStarted');
  });

  it('caps the fill at the end of the bar', () => {
    expect(mealProgress(1000, 100).fillRatio).toBe(1);
  });
});

describe('ingestedKcal', () => {
  it('subtracts the plate waste from the served range', () => {
    expect(ingestedKcal({ min: 380, max: 460 }, 0.25)).toEqual({ min: 285, max: 345 });
  });

  it('rejects fractions outside 0..1', () => {
    expect(() => ingestedKcal({ min: 100, max: 200 }, 1.5)).toThrow(RangeError);
  });
});
