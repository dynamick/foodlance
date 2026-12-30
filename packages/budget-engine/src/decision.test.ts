import { describe, expect, it } from 'vitest';
import { adjustRange, decidePlate, MIN_PORTION_PERCENT } from './index';

describe('decidePlate', () => {
  it('confirms the whole plate when it fits', () => {
    const d = decidePlate(500, { min: 380, max: 460 });
    expect(d.message).toBe('fits');
    expect(d.percent).toBe(100);
    expect(d.portionKcal).toEqual({ min: 380, max: 460 });
    expect(d.minimal).toBe(false);
  });

  it('suggests a share when the budget is inside the range', () => {
    // 330 / 460 = 0.717 -> 70%
    const d = decidePlate(330, { min: 300, max: 460 });
    expect(d.message).toBe('near');
    expect(d.percent).toBe(70);
    expect(d.portionKcal).toEqual({ min: 210, max: 322 });
  });

  it('never goes below the minimum portion', () => {
    const d = decidePlate(0, { min: 380, max: 460 });
    expect(d.minimal).toBe(true);
    expect(d.percent).toBe(MIN_PORTION_PERCENT);
    expect(d.portionKcal).toEqual({ min: 95, max: 115 });
    expect(d.light).toBe('amber');
  });

  it('treats a negative budget as zero', () => {
    expect(decidePlate(-50, { min: 100, max: 200 }).budgetKcal).toBe(0);
  });
});

describe('adjustRange', () => {
  it('applies a delta without going below zero or inverting the range', () => {
    expect(adjustRange({ min: 380, max: 460 }, { min: -40, max: -60 })).toEqual({ min: 340, max: 400 });
    expect(adjustRange({ min: 20, max: 30 }, { min: -50, max: -50 })).toEqual({ min: 0, max: 0 });
  });
});
