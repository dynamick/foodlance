import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { randomUUID } from 'expo-crypto';
import type { KcalRange, LoggedDish, MealType } from '@foodlance/budget-engine';
import { EncryptionUnavailableError, getDatabase } from '../db/database';
import { deleteDish, insertDish, loadDishesOfDay } from '../db/dishRepository';

export interface Dish extends LoggedDish {
  id: string;
  name: string;
  meal: MealType;
  kcal: KcalRange;
  eatenAt: Date;
}

/**
 * - loading: the encrypted database is being opened.
 * - saved: dishes are persisted in the encrypted database.
 * - memoryOnly: the database could not be used; dishes are kept until the app closes.
 */
export type Persistence = 'loading' | 'saved' | 'memoryOnly';

interface MealStore {
  /** Dishes logged today, oldest first. */
  todayDishes: Dish[];
  persistence: Persistence;
  addDish: (input: Omit<Dish, 'id' | 'eatenAt'>) => Dish;
  removeDish: (id: string) => void;
  /** Puts back a dish removed by mistake, keeping its id and time (undo). */
  restoreDish: (dish: Dish) => void;
}

const MealStoreContext = createContext<MealStore | null>(null);

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

// Logs carry only the error kind, never dish data (health data stays out of logs).
function warnStorage(action: string, error: unknown): void {
  const kind = error instanceof EncryptionUnavailableError ? 'encryption unavailable' : error instanceof Error ? error.name : 'unknown';
  console.warn(`[mealStore] ${action} failed: ${kind}`);
}

/**
 * Dishes logged by the user. State updates are optimistic: the UI changes at once and
 * the write to the encrypted database follows. If the database cannot be opened the
 * store keeps working in memory only.
 */
export function MealStoreProvider({ children }: { children: ReactNode }) {
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [persistence, setPersistence] = useState<Persistence>('loading');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const db = await getDatabase();
        const stored = await loadDishesOfDay(db);
        if (cancelled) return;
        // Merge: keep anything added while the database was still opening.
        setDishes((prev) => {
          const storedIds = new Set(stored.map((d) => d.id));
          return [...stored, ...prev.filter((d) => !storedIds.has(d.id))];
        });
        setPersistence('saved');
      } catch (error) {
        warnStorage('open', error);
        if (!cancelled) setPersistence('memoryOnly');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const addDish = useCallback((input: Omit<Dish, 'id' | 'eatenAt'>) => {
    const dish: Dish = { ...input, id: randomUUID(), eatenAt: new Date() };
    setDishes((prev) => [...prev, dish]);
    // getDatabase() returns the same shared promise, so writes queued while opening still land.
    getDatabase()
      .then((db) => insertDish(db, dish))
      .catch((error: unknown) => warnStorage('insert', error));
    return dish;
  }, []);

  const removeDish = useCallback((id: string) => {
    setDishes((prev) => prev.filter((d) => d.id !== id));
    getDatabase()
      .then((db) => deleteDish(db, id))
      .catch((error: unknown) => warnStorage('delete', error));
  }, []);

  const restoreDish = useCallback((dish: Dish) => {
    setDishes((prev) =>
      prev.some((d) => d.id === dish.id)
        ? prev
        : [...prev, dish].sort((a, b) => a.eatenAt.getTime() - b.eatenAt.getTime()),
    );
    getDatabase()
      .then((db) => insertDish(db, dish))
      .catch((error: unknown) => warnStorage('restore', error));
  }, []);

  const value = useMemo<MealStore>(() => {
    const now = new Date();
    return {
      todayDishes: dishes.filter((d) => isSameDay(d.eatenAt, now)),
      persistence,
      addDish,
      removeDish,
      restoreDish,
    };
  }, [dishes, persistence, addDish, removeDish, restoreDish]);

  return <MealStoreContext.Provider value={value}>{children}</MealStoreContext.Provider>;
}

export function useMealStore(): MealStore {
  const store = useContext(MealStoreContext);
  if (!store) throw new Error('useMealStore must be used inside MealStoreProvider');
  return store;
}
