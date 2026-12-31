import type { WeighIn } from '@foodlance/budget-engine';
import type { SQLiteDatabase } from 'expo-sqlite';

/** The most recent weigh-ins, newest first. */
export async function loadWeighIns(db: SQLiteDatabase, limit = 60): Promise<WeighIn[]> {
  return db.getAllAsync<WeighIn>('SELECT day, kg FROM weigh_ins ORDER BY day DESC LIMIT ?', limit);
}

/** Withdrawing the health-data consent deletes every weigh-in. */
export async function deleteAllWeighIns(db: SQLiteDatabase): Promise<void> {
  await db.runAsync('DELETE FROM weigh_ins');
}

/** One weigh-in per day: a second one on the same day replaces the first. */
export async function upsertWeighIn(db: SQLiteDatabase, w: WeighIn): Promise<void> {
  await db.runAsync('INSERT OR REPLACE INTO weigh_ins (day, kg) VALUES (?, ?)', w.day, w.kg);
}
