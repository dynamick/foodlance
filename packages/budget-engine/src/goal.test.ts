import { describe, expect, it } from 'vitest';
import {
  goalDailyKcal,
  goalIssues,
  minHealthyWeightKg,
  restingKcal,
  weightProgress,
  type BodyProfile,
} from './index';

const woman: BodyProfile = { sex: 'female', age: 40, heightCm: 165, activity: 'light' };

describe('restingKcal (Mifflin-St Jeor)', () => {
  it('applies the female and male terms', () => {
    expect(restingKcal(woman, 80)).toBeCloseTo(1470.25);
    expect(restingKcal({ sex: 'male', age: 30, heightCm: 180, activity: 'moderate' }, 90)).toBeCloseTo(1880);
  });
});

describe('goalDailyKcal', () => {
  it('subtracts the slow pace deficit from the need', () => {
    const g = goalDailyKcal(woman, 80, { targetKg: 70, pace: 'slow' });
    expect(g.needKcal).toBe(2020);
    expect(g.targetKcal).toBe(1750);
    expect(g.limitedBy).toBeNull();
  });

  it('caps the deficit at 25% of the need', () => {
    const g = goalDailyKcal(woman, 80, { targetKg: 70, pace: 'normal' });
    expect(g.limitedBy).toBe('maxDeficit');
    expect(g.targetKcal).toBe(1520);
  });

  it('applies the full normal deficit when it fits', () => {
    const man: BodyProfile = { sex: 'male', age: 30, heightCm: 180, activity: 'moderate' };
    expect(goalDailyKcal(man, 90, { targetKg: 80, pace: 'normal' }).targetKcal).toBe(2360);
  });

  it('never goes below the minimum through a deficit', () => {
    const small: BodyProfile = { sex: 'female', age: 70, heightCm: 150, activity: 'sedentary' };
    const g = goalDailyKcal(small, 55, { targetKg: 52, pace: 'slow' });
    expect(g.deficitKcal).toBe(0);
    expect(g.limitedBy).toBe('minimum');
  });

  it('maintains at or below the target weight', () => {
    const g = goalDailyKcal(woman, 70, { targetKg: 72, pace: 'normal' });
    expect(g.maintaining).toBe(true);
    expect(g.deficitKcal).toBe(0);
    expect(g.targetKcal).toBe(g.needKcal);
  });
});

describe('goalIssues', () => {
  it('accepts a reasonable goal', () => {
    expect(goalIssues(woman, 80, 70)).toEqual([]);
  });

  it('refuses minors and targets below a healthy weight', () => {
    expect(minHealthyWeightKg(165)).toBe(50.4);
    expect(goalIssues({ ...woman, age: 16 }, 80, 70)).toEqual(['minor']);
    expect(goalIssues(woman, 80, 45)).toEqual(['targetBelowHealthy']);
  });

  it('flags values out of range', () => {
    expect(goalIssues({ ...woman, heightCm: 50 }, 80, 70)).toEqual(['height']);
    expect(goalIssues(woman, Number.NaN, 70)).toEqual(['weight']);
  });
});

describe('weightProgress', () => {
  const goal = { startKg: 80, targetKg: 70, pace: 'normal' as const, startDay: '2026-01-01' };
  const weighIns = [
    { day: '2026-01-29', kg: 78.2 },
    { day: '2026-01-15', kg: 79 },
  ];

  it('compares the latest weigh-in with the expected trend', () => {
    const p = weightProgress(goal, weighIns, '2026-02-03');
    expect(p.latest?.kg).toBe(78.2);
    expect(p.lostKg).toBe(1.8);
    expect(p.expectedLostKg).toBe(2.4);
    expect(p.leftKg).toBe(8.2);
    expect(p.weeksLeft).toBe(17);
    expect(p.weighInDue).toBe(false);
  });

  it('asks for a weigh-in after 7 days', () => {
    expect(weightProgress(goal, weighIns, '2026-02-05').weighInDue).toBe(true);
    expect(weightProgress(goal, [], '2026-01-01').weighInDue).toBe(true);
  });

  it('marks the goal reached', () => {
    const p = weightProgress(goal, [{ day: '2026-06-01', kg: 69.8 }], '2026-06-01');
    expect(p.reached).toBe(true);
    expect(p.weeksLeft).toBe(0);
  });
});
