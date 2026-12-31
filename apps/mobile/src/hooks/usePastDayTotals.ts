import { useEffect, useState } from 'react';
import type { DayTotal } from '@foodlance/budget-engine';
import { getDatabase } from '../db/database';
import { loadPastDayTotals } from '../db/dishRepository';

/**
 * Totals of the previous `days` days (6 for the weekly balance, more for "Andamento"). Past days do not change while
 * the app runs, so they are read once per day (and again after "Cancella i miei dati",
 * through `reloadKey`).
 */
export function usePastDayTotals(today: string, reloadKey: number, days = 6): DayTotal[] {
  const [totals, setTotals] = useState<DayTotal[]>([]);
  useEffect(() => {
    let cancelled = false;
    getDatabase()
      .then((db) => loadPastDayTotals(db, days))
      .then((rows) => {
        if (!cancelled) setTotals(rows);
      })
      // Health data: log only the kind of failure.
      .catch(() => console.warn('[week] load failed'));
    return () => {
      cancelled = true;
    };
  }, [today, reloadKey, days]);
  return totals;
}
