import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from './app';

const app = buildApp();
afterAll(() => app.close());

describe('API', () => {
  it('GET /health', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
  });

  it('POST /v1/budget/preview returns budget and recommendation', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/budget/preview',
      payload: {
        dailyTargetKcal: 1800,
        consumedTodayKcal: 990,
        currentMeal: 'cena',
        remainingMeals: ['merenda', 'cena'],
        plate: { min: 500, max: 700 },
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.mealBudgetKcal).toBe(648);
    expect(body.recommendation).toMatchObject({ light: 'amber', message: 'near', percent: 90 });
  });

  it('rejects an invalid meal type', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/budget/preview',
      payload: {
        dailyTargetKcal: 1800,
        consumedTodayKcal: 0,
        currentMeal: 'brunch',
        remainingMeals: ['brunch'],
        plate: { min: 100, max: 200 },
      },
    });
    expect(res.statusCode).toBe(400);
  });

  it('GET /v1/meals/classify', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/meals/classify?minute=780' });
    expect(res.json()).toEqual({ type: 'pranzo', source: 'slot' });
  });
});
