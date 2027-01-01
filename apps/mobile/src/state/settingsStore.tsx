import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  MEAL_TYPES,
  type Activity,
  type BodyProfile,
  type MealType,
  type Pace,
  type Sex,
  type WeightGoal,
} from '@foodlance/budget-engine';
import { getDatabase } from '../db/database';
import { loadSettings, saveSetting } from '../db/settingsRepository';
import { sanitizeCachedFlags, type CachedFlags } from '../flags';
import { isInstallId, sanitizeIds, sanitizeQueue, type QueuedEvent } from '../usage';

/**
 * Meal picked by hand in "Oggi". It applies only on `day` (local YYYY-MM-DD) and while
 * the clock still says `autoMeal`; after that the clock takes over again.
 */
export interface MealChoice {
  meal: MealType;
  autoMeal: MealType;
  day: string;
}

export interface Settings {
  /** Daily kcal target chosen by the user. */
  dailyTargetKcal: number;
  /** Hide every kcal figure: only traffic light, portion and plain words (Figma 08). */
  noNumbers: boolean;
  /** First-run screens (Figma 01/02) completed. */
  onboardingDone: boolean;
  /** "Accetto e continuo" on Figma 02; false after "Più tardi". */
  privacyAccepted: boolean;
  mealChoice: MealChoice | null;
  /** Explicit consent to use weight, height and age to compute the goal (GDPR art. 9). */
  healthConsent: boolean;
  /** Body data for the kcal estimate; null until the weight goal is set. */
  profile: BodyProfile | null;
  /** Weight goal; while set, dailyTargetKcal is computed from it. */
  weightGoal: WeightGoal | null;
  /** Local reminders (Impostazioni): evening summary and weekly weigh-in. */
  eveningReminder: boolean;
  weighInReminder: boolean;
  /** Last feature flags read from the server (not personal data); null = defaults. */
  remoteFlags: CachedFlags | null;
  /** Opt-in anonymous usage statistics (Impostazioni). Off by default. */
  statsConsent: boolean;
  /** Random id of this install for the statistics; null while they are off. */
  installId: string | null;
  /** Usage events not yet sent (no personal or health data, see usage.ts). */
  usageQueue: QueuedEvent[];
  /** Old install ids whose server data must still be deleted (sent when online). */
  forgetIds: string[];
  /** Local day of the last app_open event, so it counts once per day. */
  lastOpenDay: string | null;
}

/** Bounds of the daily target the app accepts. Not a medical recommendation. */
export const DAILY_TARGET_MIN = 1200;
export const DAILY_TARGET_MAX = 4000;
export const DAILY_TARGET_STEP = 50;

/** Computed targets go through the same bounds as the manual one. */
export function clampDailyTarget(value: number): number {
  return clampTarget(value);
}

export const DEFAULT_SETTINGS: Settings = {
  dailyTargetKcal: 1800,
  noNumbers: false,
  onboardingDone: false,
  privacyAccepted: false,
  mealChoice: null,
  healthConsent: false,
  profile: null,
  weightGoal: null,
  eveningReminder: false,
  weighInReminder: false,
  remoteFlags: null,
  statsConsent: false,
  installId: null,
  usageQueue: [],
  forgetIds: [],
  lastOpenDay: null,
};

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function isMeal(value: unknown): value is MealType {
  return typeof value === 'string' && (MEAL_TYPES as readonly string[]).includes(value);
}

function mealChoice(value: unknown): MealChoice | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  return isMeal(v.meal) && isMeal(v.autoMeal) && typeof v.day === 'string'
    ? { meal: v.meal, autoMeal: v.autoMeal, day: v.day }
    : null;
}

const SEXES: readonly Sex[] = ['female', 'male', 'unspecified'];
const ACTIVITIES: readonly Activity[] = ['sedentary', 'light', 'moderate', 'active'];
const PACES: readonly Pace[] = ['slow', 'normal'];
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

function profile(value: unknown): BodyProfile | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  return SEXES.includes(v.sex as Sex) && ACTIVITIES.includes(v.activity as Activity) && num(v.age) && num(v.heightCm)
    ? { sex: v.sex as Sex, activity: v.activity as Activity, age: v.age, heightCm: v.heightCm }
    : null;
}

function weightGoal(value: unknown): WeightGoal | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  return num(v.startKg) && num(v.targetKg) && PACES.includes(v.pace as Pace) && typeof v.startDay === 'string'
    ? {
        startKg: v.startKg,
        targetKg: v.targetKg,
        pace: v.pace as Pace,
        startDay: v.startDay,
        ...(typeof v.adjustKcal === 'number' && Number.isFinite(v.adjustKcal) ? { adjustKcal: v.adjustKcal } : {}),
        ...(typeof v.lastCheckInDay === 'string' ? { lastCheckInDay: v.lastCheckInDay } : {}),
      }
    : null;
}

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
    noNumbers: bool(raw.noNumbers, DEFAULT_SETTINGS.noNumbers),
    onboardingDone: bool(raw.onboardingDone, DEFAULT_SETTINGS.onboardingDone),
    privacyAccepted: bool(raw.privacyAccepted, DEFAULT_SETTINGS.privacyAccepted),
    mealChoice: mealChoice(raw.mealChoice),
    healthConsent: bool(raw.healthConsent, DEFAULT_SETTINGS.healthConsent),
    profile: profile(raw.profile),
    weightGoal: weightGoal(raw.weightGoal),
    eveningReminder: bool(raw.eveningReminder, DEFAULT_SETTINGS.eveningReminder),
    weighInReminder: bool(raw.weighInReminder, DEFAULT_SETTINGS.weighInReminder),
    remoteFlags: sanitizeCachedFlags(raw.remoteFlags),
    statsConsent: bool(raw.statsConsent, DEFAULT_SETTINGS.statsConsent),
    installId: isInstallId(raw.installId) ? raw.installId : null,
    usageQueue: sanitizeQueue(raw.usageQueue),
    forgetIds: sanitizeIds(raw.forgetIds),
    lastOpenDay: typeof raw.lastOpenDay === 'string' ? raw.lastOpenDay : null,
  };
}

interface SettingsStore {
  settings: Settings;
  /** False until stored settings were read (or failed to load). */
  ready: boolean;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  /** Back to defaults in memory (after "Cancella i miei dati"). */
  resetSettings: () => void;
}

const SettingsContext = createContext<SettingsStore | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getDatabase()
      .then(loadSettings)
      .then((raw) => {
        if (!cancelled) setSettings(sanitize(raw));
      })
      .catch(() => console.warn('[settings] load failed'))
      .finally(() => {
        if (!cancelled) setReady(true);
      });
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

  const value = useMemo(
    () => ({ settings, ready, setSetting, resetSettings }),
    [settings, ready, setSetting, resetSettings],
  );
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsStore {
  const store = useContext(SettingsContext);
  if (!store) throw new Error('useSettings must be used inside SettingsProvider');
  return store;
}
