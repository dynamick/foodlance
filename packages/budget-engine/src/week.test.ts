import { describe, expect, it } from 'vitest';
import { goalCheckIn, goalDailyKcal, summarizeWeek, type BodyProfile } from './index';

describe('summarizeWeek', () => {
  const today = '2026-03-10';

  it('judges the previous 6 days and skips days with nothing logged', () => {
    const w = summarizeWeek(
      [
        { day: '2026-03-04', eatenKcal: 2000 },
        { day: '2026-03-05', eatenKcal: 1700 },
        { day: '2026-03-07', eatenKcal: 1300 },
        { day: '2026-03-08', eatenKcal: 2100 },
        { day: '2026-03-09', eatenKcal: 1800 },
        { day: '2026-03-01', eatenKcal: 5000 }, // outside the window
      ],
      today,
      600,
      1800,
    );
    expect(w.days.map((d) => d.verdict)).toEqual(['over', 'inLine', 'none', 'low', 'over', 'inLine', 'today']);
    expect(w.loggedDays).toBe(5);
    expect(w.inLineDays).toBe(2);
    expect(w.balanceKcal).toBe(-100);
    expect(w.recoveryKcal).toBe(0);
  });

  it('recovers an excess slowly, at most 100 kcal a day', () => {
    expect(
      summarizeWeek(
        [
          { day: '2026-03-08', eatenKcal: 2400 },
          { day: '2026-03-09', eatenKcal: 2000 },
        ],
        today,
        0,
        1800,
      ).recoveryKcal,
    ).toBe(100);
    expect(summarizeWeek([{ day: '2026-03-09', eatenKcal: 1950 }], today, 0, 1800).recoveryKcal).toBe(50);
  });

  it('crosses month boundaries', () => {
    const w = summarizeWeek([], '2026-03-02', 0, 1800);
    expect(w.days[0]?.day).toBe('2026-02-24');
  });
});

describe('goalCheckIn', () => {
  const goal = { targetKg: 70, pace: 'normal' as const };
  const start = { day: '2026-01-01', kg: 80 };

  it('proposes a smaller target when the loss is under half the expected one', () => {
    const c = goalCheckIn(goal, [start, { day: '2026-01-22', kg: 79.8 }], '2026-01-22', 0.5);
    expect(c).toEqual({ kind: 'slower', lostKg: 0.2, expectedKg: 1.5, weeks: 3 });
  });

  it('proposes a larger target when the loss is too fast', () => {
    expect(goalCheckIn(goal, [start, { day: '2026-01-22', kg: 77.5 }], '2026-01-22', 0.5)?.kind).toBe('faster');
  });

  it('stays quiet when on pace, too early, recently asked or at the limit', () => {
    expect(goalCheckIn(goal, [start, { day: '2026-01-22', kg: 79 }], '2026-01-22', 0.5)).toBeNull();
    expect(goalCheckIn(goal, [start, { day: '2026-01-15', kg: 80 }], '2026-01-15', 0.5)).toBeNull();
    expect(
      goalCheckIn({ ...goal, lastCheckInDay: '2026-01-10' }, [start, { day: '2026-01-22', kg: 79.8 }], '2026-01-22', 0.5),
    ).toBeNull();
    expect(goalCheckIn({ ...goal, adjustKcal: -200 }, [start, { day: '2026-01-22', kg: 79.8 }], '2026-01-22', 0.5)).toBeNull();
  });
});

describe('goalDailyKcal with a personal adjustment', () => {
  const woman: BodyProfile = { sex: 'female', age: 40, heightCm: 165, activity: 'light' };

  it('adds the adjustment to the deficit within the safety limits', () => {
    expect(goalDailyKcal(woman, 80, { targetKg: 70, pace: 'slow', adjustKcal: -100 }).targetKcal).toBe(1650);
    // Normal pace is already capped at 25% of the need: the adjustment cannot go further.
    expect(goalDailyKcal(woman, 80, { targetKg: 70, pace: 'normal', adjustKcal: -200 }).targetKcal).toBe(1520);
  });
});
