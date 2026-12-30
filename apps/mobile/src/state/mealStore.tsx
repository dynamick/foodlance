import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { KcalRange, LoggedDish, MealType } from '@foodlance/budget-engine';

export interface Dish extends LoggedDish {
  id: string;
  name: string;
  meal: MealType;
  kcal: KcalRange;
  eatenAt: Date;
}

interface MealStore {
  /** Dishes logged today, oldest first. */
  todayDishes: Dish[];
  addDish: (input: Omit<Dish, 'id' | 'eatenAt'>) => Dish;
  removeDish: (id: string) => void;
}

const MealStoreContext = createContext<MealStore | null>(null);

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

let nextId = 0;

/**
 * In-memory store of the dishes logged by the user. Data is lost when the app is
 * closed.
 *
 * TODO: persist to the encrypted on-device SQLite database (architecture doc).
 */
export function MealStoreProvider({ children }: { children: ReactNode }) {
  const [dishes, setDishes] = useState<Dish[]>([]);

  const addDish = useCallback((input: Omit<Dish, 'id' | 'eatenAt'>) => {
    const dish: Dish = { ...input, id: `dish-${Date.now()}-${nextId++}`, eatenAt: new Date() };
    setDishes((prev) => [...prev, dish]);
    return dish;
  }, []);

  const removeDish = useCallback((id: string) => {
    setDishes((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const value = useMemo<MealStore>(() => {
    const now = new Date();
    return { todayDishes: dishes.filter((d) => isSameDay(d.eatenAt, now)), addDish, removeDish };
  }, [dishes, addDish, removeDish]);

  return <MealStoreContext.Provider value={value}>{children}</MealStoreContext.Provider>;
}

export function useMealStore(): MealStore {
  const store = useContext(MealStoreContext);
  if (!store) throw new Error('useMealStore must be used inside MealStoreProvider');
  return store;
}
