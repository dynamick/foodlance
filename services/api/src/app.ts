import Fastify, { type FastifyInstance } from 'fastify';
import {
  MEAL_TYPES,
  classifyMealByTime,
  computeMealBudget,
  recommendPortion,
  type MealType,
} from '@foodlance/budget-engine';

interface BudgetPreviewBody {
  dailyTargetKcal: number;
  consumedTodayKcal: number;
  declaredPlannedKcal?: number;
  currentMeal: MealType;
  remainingMeals: MealType[];
  plate: { min: number; max: number };
}

const budgetPreviewSchema = {
  body: {
    type: 'object',
    required: ['dailyTargetKcal', 'consumedTodayKcal', 'currentMeal', 'remainingMeals', 'plate'],
    additionalProperties: false,
    properties: {
      dailyTargetKcal: { type: 'number', minimum: 0, maximum: 10000 },
      consumedTodayKcal: { type: 'number', minimum: 0, maximum: 20000 },
      declaredPlannedKcal: { type: 'number', minimum: 0, maximum: 10000 },
      currentMeal: { type: 'string', enum: [...MEAL_TYPES] },
      remainingMeals: {
        type: 'array',
        minItems: 1,
        uniqueItems: true,
        items: { type: 'string', enum: [...MEAL_TYPES] },
      },
      plate: {
        type: 'object',
        required: ['min', 'max'],
        additionalProperties: false,
        properties: {
          min: { type: 'number', minimum: 0, maximum: 10000 },
          max: { type: 'number', minimum: 0, maximum: 10000 },
        },
      },
    },
  },
} as const;

export function buildApp(options: { logger?: boolean } = {}): FastifyInstance {
  // Health data must never reach logs: request bodies are not logged by default.
  const app = Fastify({ logger: options.logger ?? false });

  app.get('/health', async () => ({ status: 'ok' }));

  // Stateless preview of the decision engine. Authentication (Supabase JWT) is a TODO
  // and must be in place before any endpoint stores or reads user data.
  app.post<{ Body: BudgetPreviewBody }>('/v1/budget/preview', { schema: budgetPreviewSchema }, async (request, reply) => {
    const body = request.body;
    if (body.plate.max < body.plate.min) {
      return reply.code(400).send({ error: 'plate.max must be >= plate.min' });
    }
    if (!body.remainingMeals.includes(body.currentMeal)) {
      return reply.code(400).send({ error: 'remainingMeals must include currentMeal' });
    }
    const mealBudgetKcal = computeMealBudget(body);
    return { mealBudgetKcal, recommendation: recommendPortion(mealBudgetKcal, body.plate) };
  });

  app.get<{ Querystring: { minute?: string } }>('/v1/meals/classify', async (request, reply) => {
    const minute = Number(request.query.minute);
    if (!Number.isInteger(minute) || minute < 0 || minute >= 1440) {
      return reply.code(400).send({ error: 'minute must be an integer between 0 and 1439' });
    }
    return classifyMealByTime(minute);
  });

  return app;
}
