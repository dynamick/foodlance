import { describe, expect, it } from 'vitest';
import { goalJourney, mondayOf, summarizeWeeks } from './index';

describe('mondayOf', () => {
  it('returns the Monday of the week', () => {
    expect(mondayOf('2026-03-11')).toBe('2026-03-09');
    expect(mondayOf('2026-03-09')).toBe('2026-03-09');
    expect(mondayOf('2026-03-15')).toBe('2026-03-09');
  });
});

describe('summarizeWeeks', () => {
  const weeks = summarizeWeeks(
    [
      { day: '2026-03-09', eatenKcal: 1800 },
      { day: '2026-03-10', eatenKcal: 2000 },
      { day: '2026-03-03', eatenKcal: 1700 },
      { day: '2026-03-04', eatenKcal: 1300 },
    ],
    500,
    '2026-03-11',
    1800,
    [
      { day: '2026-03-02', kg: 80 },
      { day: '2026-03-08', kg: 79.5 },
      { day: '2026-03-10', kg: 79.2 },
    ],
    4,
  );

  it('summarizes each week, newest first, and drops empty old weeks', () => {
    expect(weeks).toHaveLength(2);
    expect(weeks[0]).toMatchObject({ start: '2026-03-09', end: '2026-03-15', loggedDays: 2, inLineDays: 1, avgKcal: 1900 });
    expect(weeks[0]?.days.map((d) => d.verdict)).toEqual(['inLine', 'over', 'today', 'future', 'future', 'future', 'future']);
    expect(weeks[1]).toMatchObject({ start: '2026-03-02', loggedDays: 2, inLineDays: 1, avgKcal: 1500 });
  });

  it('takes the latest weigh-in of each week and its change', () => {
    expect(weeks[0]?.weightKg).toBe(79.2);
    expect(weeks[0]?.weightChangeKg).toBe(-0.3);
    expect(weeks[1]?.weightKg).toBe(79.5);
    expect(weeks[1]?.weightChangeKg).toBeNull();
  });
});

describe('goalJourney', () => {
  it('measures the way done against the expected one', () => {
    const j = goalJourney(
      { startKg: 80, targetKg: 70, pace: 'normal', startDay: '2026-01-01' },
      [{ day: '2026-02-03', kg: 78 }],
      '2026-02-03',
    );
    expect(j.doneShare).toBeCloseTo(0.2);
    expect(j.expectedShare).toBeCloseTo(0.24);
    expect(j.weeksSinceStart).toBe(4);
    expect(j.etaDay).toBe('2026-05-26');
    expect(j.reached).toBe(false);
  });
});
