import { describe, expect, it } from 'vitest';
import { kcalMidpoint, summarizeMeal } from './index';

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
