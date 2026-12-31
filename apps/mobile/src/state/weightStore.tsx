import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { WeighIn } from '@foodlance/budget-engine';
import { getDatabase } from '../db/database';
import { deleteAllWeighIns, loadWeighIns, upsertWeighIn } from '../db/weighInRepository';

interface WeightStore {
  /** Newest first. */
  weighIns: WeighIn[];
  addWeighIn: (w: WeighIn) => void;
  /** Empties the in-memory list (after "Cancella i miei dati"). */
  clearWeighIns: () => void;
  /** Deletes every weigh-in, in memory and on disk (goal removed, consent withdrawn). */
  deleteWeighIns: () => void;
}

const WeightContext = createContext<WeightStore | null>(null);

// Weight is health data: warnings carry only the kind of failure, never values.
const warn = (action: string) => console.warn(`[weight] ${action} failed`);

export function WeightStoreProvider({ children }: { children: ReactNode }) {
  const [weighIns, setWeighIns] = useState<WeighIn[]>([]);

  useEffect(() => {
    let cancelled = false;
    getDatabase()
      .then(loadWeighIns)
      .then((rows) => {
        if (!cancelled) setWeighIns(rows);
      })
      .catch(() => warn('load'));
    return () => {
      cancelled = true;
    };
  }, []);

  const addWeighIn = useCallback((w: WeighIn) => {
    setWeighIns((prev) => [w, ...prev.filter((p) => p.day !== w.day)].sort((a, b) => (a.day < b.day ? 1 : -1)));
    getDatabase()
      .then((db) => upsertWeighIn(db, w))
      .catch(() => warn('save'));
  }, []);

  const clearWeighIns = useCallback(() => setWeighIns([]), []);

  const deleteWeighIns = useCallback(() => {
    setWeighIns([]);
    getDatabase()
      .then(deleteAllWeighIns)
      .catch(() => warn('delete'));
  }, []);

  const value = useMemo(
    () => ({ weighIns, addWeighIn, clearWeighIns, deleteWeighIns }),
    [weighIns, addWeighIn, clearWeighIns, deleteWeighIns],
  );
  return <WeightContext.Provider value={value}>{children}</WeightContext.Provider>;
}

export function useWeightStore(): WeightStore {
  const store = useContext(WeightContext);
  if (!store) throw new Error('useWeightStore must be used inside WeightStoreProvider');
  return store;
}
