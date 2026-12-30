import { describe, expect, it } from 'vitest';
import { kcalMidpoint, summarizeDay, summarizeMeal } from './index';

describe('kcalMidpoint', () => {
  it('rounds the middle of the range', () => {
    expect(kcalMidpoint({ min: 380, max: 461 })).toBe(421);
  });
});

describe('summarizeMeal', () => {
  it('plans the first meal of the day from the full target', () => {
    const s = summarizeMeal([], 'colazione', 1800);
    expect(s.eatenKcal).toBe(0);
    expect(s.plannedKcal).toBe(360);
    expect(s.progress?.status).toBe('notStarted');
  });

  it('keeps the planned budget stable while dishes are added to the current meal', () => {
    const before = summarizeMeal([{ meal: 'colazione', kcal: { min: 300, max: 340 } }], 'pranzo', 1800);
    const after = summarizeMeal(
      [
        { meal: 'colazione', kcal: { min: 300, max: 340 } },
        { meal: 'pranzo', kcal: { min: 380, max: 460 } },
      ],
      'pranzo',
      1800,
    );
    expect(after.plannedKcal).toBe(before.plannedKcal);
    expect(after.eatenKcal).toBe(420);
  });

  it('only splits across the current and later meals', () => {
    // 1800 - 990 = 810, split between merenda (0.075) and cena (0.3).
    const s = summarizeMeal([{ meal: 'pranzo', kcal: { min: 990, max: 990 } }], 'merenda', 1800);
    expect(s.plannedKcal).toBe(162);
  });

  it('returns no progress when the day is already over target', () => {
    const s = summarizeMeal([{ meal: 'pranzo', kcal: { min: 2000, max: 2000 } }], 'cena', 1800);
    expect(s.plannedKcal).toBe(0);
    expect(s.progress).toBeNull();
  });
});

describe('summarizeDay', () => {
  it('splits a fresh day across all meals, the first one current', () => {
    const day = summarizeDay([], 'colazione', 1800);
    expect(day.meals.map((m) => m.status)).toEqual(['current', 'upcoming', 'upcoming', 'upcoming', 'upcoming']);
    expect(day.meals.map((m) => m.plannedKcal)).toEqual([360, 135, 630, 135, 540]);
    expect(day.remainingKcal).toBe(1800);
  });

  it('marks past meals as done or skipped and matches the pill for the current meal', () => {
    const dishes = [
      { meal: 'colazione' as const, kcal: { min: 320, max: 320 } },
      { meal: 'pranzo' as const, kcal: { min: 500, max: 520 } },
    ];
    const day = summarizeDay(dishes, 'merenda', 1800);
    const [colazione, spuntino, pranzo, merenda, cena] = day.meals;
    expect(colazione).toMatchObject({ status: 'done', eatenKcal: 320, plannedKcal: 360 });
    expect(colazione?.progress?.status).toBe('under');
    expect(spuntino).toMatchObject({ status: 'skipped', plannedKcal: 0, progress: null });
    // Pranzo planned from colazione only: (1800 - 320) * 0.35 / 0.725 = 714.
    expect(pranzo).toMatchObject({ status: 'done', eatenKcal: 510, plannedKcal: 714 });
    expect(merenda).toMatchObject({
      status: 'current',
      plannedKcal: summarizeMeal(dishes, 'merenda', 1800).plannedKcal,
    });
    // Merenda plans (1800 - 830) * 0.075 / 0.375 = 194; cena gets 1800 - 830 - 194 = 776.
    expect(cena).toMatchObject({ status: 'upcoming', plannedKcal: 776 });
    expect(day.eatenKcal).toBe(830);
    expect(day.remainingKcal).toBe(970);
  });

  it('never plans negative kcal when the day is over target', () => {
    const day = summarizeDay([{ meal: 'pranzo', kcal: { min: 2000, max: 2000 } }], 'pranzo', 1800);
    expect(day.remainingKcal).toBe(0);
    expect(day.meals.filter((m) => m.status === 'upcoming').every((m) => m.plannedKcal === 0)).toBe(true);
  });
});
