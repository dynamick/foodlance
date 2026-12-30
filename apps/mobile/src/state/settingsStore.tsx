import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getDatabase } from '../db/database';
import { loadSettings, saveSetting } from '../db/settingsRepository';

export interface Settings {
  /** Daily kcal target chosen by the user. */
  dailyTargetKcal: number;
  /** Hide every kcal figure: only traffic light, portion and plain words (Figma 08). */
  noNumbers: boolean;
}

/** Bounds of the daily target the app accepts. Not a medical recommendation. */
export const DAILY_TARGET_MIN = 1200;
export const DAILY_TARGET_MAX = 4000;
export const DAILY_TARGET_STEP = 50;

export const DEFAULT_SETTINGS: Settings = { dailyTargetKcal: 1800, noNumbers: false };

function clampTarget(value: number): number {
  const stepped = Math.round(value / DAILY_TARGET_STEP) * DAILY_TARGET_STEP;
  return Math.min(DAILY_TARGET_MAX, Math.max(DAILY_TARGET_MIN, stepped));
}

/** Keeps only valid stored values; anything else falls back to the default. */
function sanitize(raw: Record<string, unknown>): Settings {
  return {
    dailyTargetKcal:
      typeof raw.dailyTargetKcal === 'number' && Number.isFinite(raw.dailyTargetKcal)
        ? clampTarget(raw.dailyTargetKcal)
        : DEFAULT_SETTINGS.dailyTargetKcal,
    noNumbers: typeof raw.noNumbers === 'boolean' ? raw.noNumbers : DEFAULT_SETTINGS.noNumbers,
  };
}

interface SettingsStore {
  settings: Settings;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  /** Back to defaults in memory (after "Cancella i miei dati"). */
  resetSettings: () => void;
}

const SettingsContext = createContext<SettingsStore | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);

  useEffect(() => {
    let cancelled = false;
    getDatabase()
      .then(loadSettings)
      .then((raw) => {
        if (!cancelled) setSettings(sanitize(raw));
      })
      .catch(() => console.warn('[settings] load failed'));
    return () => {
      cancelled = true;
    };
  }, []);

  const setSetting = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    const next = key === 'dailyTargetKcal' ? (clampTarget(value as number) as Settings[K]) : value;
    setSettings((prev) => ({ ...prev, [key]: next }));
    getDatabase()
      .then((db) => saveSetting(db, key, next))
      .catch(() => console.warn('[settings] save failed'));
  }, []);

  const resetSettings = useCallback(() => setSettings(DEFAULT_SETTINGS), []);

  const value = useMemo(() => ({ settings, setSetting, resetSettings }), [settings, setSetting, resetSettings]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsStore {
  const store = useContext(SettingsContext);
  if (!store) throw new Error('useSettings must be used inside SettingsProvider');
  return store;
}
