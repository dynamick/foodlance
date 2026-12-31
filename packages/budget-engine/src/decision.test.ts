import { describe, expect, it } from 'vitest';
import { adjustRange, decidePlate, MIN_PORTION_PERCENT, practicalPortion } from './index';

describe('decidePlate', () => {
  it('confirms the whole plate when it fits', () => {
    const d = decidePlate(500, { min: 380, max: 460 });
    expect(d.message).toBe('fits');
    expect(d.percent).toBe(100);
    expect(d.portion.key).toBe('all');
    expect(d.portionKcal).toEqual({ min: 380, max: 460 });
    expect(d.minimal).toBe(false);
  });

  it('suggests a practical fraction when the budget is inside the range', () => {
    // 330 / 460 = 0.717 -> two thirds, rounded down so the advice stays in budget
    const d = decidePlate(330, { min: 300, max: 460 });
    expect(d.message).toBe('near');
    expect(d.portion.key).toBe('twoThirds');
    expect(d.percent).toBe(67);
    expect(d.portionKcal).toEqual({ min: 200, max: 307 });
    expect(d.portionKcal.max).toBeLessThanOrEqual(330);
  });

  it('suggests half a plate when half is what fits', () => {
    const d = decidePlate(250, { min: 400, max: 500 });
    expect(d.message).toBe('portion');
    expect(d.portion).toEqual({ key: 'half', share: 0.5 });
    expect(d.portionKcal).toEqual({ min: 200, max: 250 });
  });

  it('never goes below the minimum portion', () => {
    const d = decidePlate(0, { min: 380, max: 460 });
    expect(d.minimal).toBe(true);
    expect(d.percent).toBe(MIN_PORTION_PERCENT);
    expect(d.portion.key).toBe('quarter');
    expect(d.portionKcal).toEqual({ min: 95, max: 115 });
    expect(d.light).toBe('amber');
  });

  it('treats a negative budget as zero', () => {
    expect(decidePlate(-50, { min: 100, max: 200 }).budgetKcal).toBe(0);
  });
});

describe('practicalPortion', () => {
  it('snaps down to the largest fraction that fits', () => {
    expect(practicalPortion(1).key).toBe('all');
    expect(practicalPortion(0.95).key).toBe('mostly');
    expect(practicalPortion(0.8).key).toBe('threeQuarters');
    expect(practicalPortion(2 / 3).key).toBe('twoThirds');
    expect(practicalPortion(0.6).key).toBe('half');
    expect(practicalPortion(0.4).key).toBe('third');
    expect(practicalPortion(0.3).key).toBe('quarter');
    expect(practicalPortion(0.1).key).toBe('quarter');
  });

  it('never suggests more than the exact share, except the quarter floor', () => {
    for (let r = 0.25; r < 1; r += 0.01) {
      expect(practicalPortion(r).share).toBeLessThanOrEqual(r + 1e-9);
    }
  });
});

describe('adjustRange', () => {
  it('applies a delta without going below zero or inverting the range', () => {
    expect(adjustRange({ min: 380, max: 460 }, { min: -40, max: -60 })).toEqual({ min: 340, max: 400 });
    expect(adjustRange({ min: 20, max: 30 }, { min: -50, max: -50 })).toEqual({ min: 0, max: 0 });
  });
});
