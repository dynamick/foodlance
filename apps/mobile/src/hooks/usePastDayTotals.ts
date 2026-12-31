import { useEffect, useState } from 'react';
import type { DayTotal } from '@foodlance/budget-engine';
import { getDatabase } from '../db/database';
import { loadPastDayTotals } from '../db/dishRepository';

/**
 * Totals of the previous 6 days for the weekly balance. Past days do not change while
 * the app runs, so they are read once per day (and again after "Cancella i miei dati",
 * through `reloadKey`).
 */
export function usePastDayTotals(today: string, reloadKey: number): DayTotal[] {
  const [totals, setTotals] = useState<DayTotal[]>([]);
  useEffect(() => {
    let cancelled = false;
    getDatabase()
      .then((db) => loadPastDayTotals(db, 6))
      .then((rows) => {
        if (!cancelled) setTotals(rows);
      })
      // Health data: log only the kind of failure.
      .catch(() => console.warn('[week] load failed'));
    return () => {
      cancelled = true;
    };
  }, [today, reloadKey]);
  return totals;
}
