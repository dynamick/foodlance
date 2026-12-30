import type { MealType } from '@foodlance/budget-engine';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { Dish } from '../state/mealStore';

interface DishRow {
  id: string;
  meal: MealType;
  name: string;
  kcal_min: number;
  kcal_max: number;
  eaten_at: number;
  served_min: number | null;
  served_max: number | null;
  reconciled_at: number | null;
}

const COLUMNS = 'id, meal, name, kcal_min, kcal_max, eaten_at, served_min, served_max, reconciled_at';

function toDish(row: DishRow): Dish {
  return {
    id: row.id,
    meal: row.meal,
    name: row.name,
    kcal: { min: row.kcal_min, max: row.kcal_max },
    eatenAt: new Date(row.eaten_at),
    served: row.served_min != null && row.served_max != null ? { min: row.served_min, max: row.served_max } : undefined,
    reconciledAt: row.reconciled_at != null ? new Date(row.reconciled_at) : undefined,
  };
}

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Dishes eaten since local midnight, oldest first. */
export async function loadDishesOfDay(db: SQLiteDatabase, day: Date = new Date()): Promise<Dish[]> {
  const from = startOfLocalDay(day);
  const to = from + 24 * 60 * 60 * 1000;
  const rows = await db.getAllAsync<DishRow>(
    `SELECT ${COLUMNS} FROM dishes WHERE eaten_at >= ? AND eaten_at < ? ORDER BY eaten_at`,
    from,
    to,
  );
  return rows.map(toDish);
}

/** Inserts the dish, or overwrites it when the id already exists (undo, updates). */
export async function upsertDish(db: SQLiteDatabase, dish: Dish): Promise<void> {
  await db.runAsync(
    `INSERT OR REPLACE INTO dishes (${COLUMNS})
     VALUES ($id, $meal, $name, $kcalMin, $kcalMax, $eatenAt, $servedMin, $servedMax, $reconciledAt)`,
    {
      $id: dish.id,
      $meal: dish.meal,
      $name: dish.name,
      $kcalMin: dish.kcal.min,
      $kcalMax: dish.kcal.max,
      $eatenAt: dish.eatenAt.getTime(),
      $servedMin: dish.served?.min ?? null,
      $servedMax: dish.served?.max ?? null,
      $reconciledAt: dish.reconciledAt?.getTime() ?? null,
    },
  );
}

export async function deleteDish(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync('DELETE FROM dishes WHERE id = ?', id);
}
