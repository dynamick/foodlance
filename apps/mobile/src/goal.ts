import {
  ADJUST_STEP_KCAL,
  goalDailyKcal,
  type BodyProfile,
  type CheckIn,
  type WeekSummary,
  type WeightGoal,
  type WeightProgress,
} from '@foodlance/budget-engine';
import { clampDailyTarget } from './state/settingsStore';

/** Local calendar day as YYYY-MM-DD. */
export function localDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "82,4 kg": one decimal, Italian comma. */
export function formatKg(kg: number): string {
  return `${kg.toFixed(1).replace('.', ',')} kg`;
}

/** Signed change, e.g. "−1,2 kg" or "+0,4 kg". */
export function formatKgDelta(kg: number): string {
  const sign = kg > 0 ? '+' : kg < 0 ? '−' : '';
  return `${sign}${formatKg(Math.abs(kg))}`;
}

/** Accepts "82,4", "82.4" or "82"; NaN when it is not a number. */
export function parseNumber(text: string): number {
  const t = text.trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : Number.NaN;
}

/** The daily target the app uses while a weight goal is set, in the same bounds as the manual one. */
export function goalTargetKcal(profile: BodyProfile, goal: WeightGoal, currentKg: number): number {
  return clampDailyTarget(goalDailyKcal(profile, currentKg, goal).targetKcal);
}

/** Weight card in "Oggi": where you are, what is left, and how it compares with the plan. */
export function weightCardText(p: WeightProgress): { title: string; body: string } {
  if (p.reached) {
    return {
      title: '🎉 Obiettivo raggiunto',
      body: `Ultima pesata ${formatKg(p.latest?.kg ?? 0)}. Ora l’obiettivo è mantenerlo: le kcal sono quelle del tuo fabbisogno stimato.`,
    };
  }
  const lines: string[] = [];
  if (p.latest) {
    lines.push(
      `Ultima pesata ${formatKg(p.latest.kg)}: ${formatKgDelta(-p.lostKg)} dall’inizio` +
        (p.expectedLostKg > 0 ? `, previsti circa ${formatKgDelta(-p.expectedLostKg)}.` : '.'),
    );
  }
  lines.push(
    `All’obiettivo mancano ${formatKg(p.leftKg)}: circa ${p.weeksLeft} ${p.weeksLeft === 1 ? 'settimana' : 'settimane'} al ritmo scelto.`,
  );
  // Slower than planned: reassure (weight fluctuates) rather than push for a bigger cut.
  if (p.expectedLostKg >= 1 && p.lostKg < p.expectedLostKg / 2) {
    lines.push('Il calo è più lento del previsto: il peso oscilla, conta la tendenza. Se va avanti così per settimane, parlane con un professionista.');
  }
  return { title: p.weighInDue ? 'È il momento della pesata' : 'Il tuo peso', body: lines.join(' ') };
}

/** The adaptive-goal question (phase 3): always a proposal, never applied silently. */
export function checkInText(c: CheckIn, noNumbers = false): { title: string; body: string; yes: string } {
  const weeks = Math.round(c.weeks);
  const facts = `Nelle ultime ${weeks} settimane: ${formatKgDelta(-c.lostKg)}, ne erano previsti circa ${formatKgDelta(-c.expectedKg)}.`;
  const step = noNumbers ? 'un po’' : `${ADJUST_STEP_KCAL} kcal al giorno`;
  if (c.kind === 'slower') {
    return {
      title: 'Il peso scende più piano del previsto',
      body: `${facts} Prima di tutto, controlla di registrare tutti i piatti, anche quelli piccoli. Se è così, posso abbassare l’obiettivo di ${step}.`,
      yes: noNumbers ? 'Sì, abbassalo' : `Sì, ${ADJUST_STEP_KCAL} kcal in meno`,
    };
  }
  return {
    title: 'Stai perdendo peso più in fretta del previsto',
    body: `${facts} Scendere così in fretta non serve: posso alzare l’obiettivo di ${step}.`,
    yes: noNumbers ? 'Sì, alzalo' : `Sì, ${ADJUST_STEP_KCAL} kcal in più`,
  };
}

/** Week card in "Oggi": days in line and the slow recovery of an excess. */
export function weekCardText(w: WeekSummary, todayTargetKcal: number, noNumbers = false): string {
  if (w.loggedDays === 0) return 'Registra i pasti per qualche giorno: qui vedrai come va la settimana.';
  const days = `${w.inLineDays} ${w.inLineDays === 1 ? 'giorno' : 'giorni'} in linea su ${w.loggedDays} registrati.`;
  if (w.recoveryKcal > 0) {
    return noNumbers
      ? `${days} Negli ultimi giorni hai mangiato un po’ più del previsto: oggi l’obiettivo è un po’ più basso, per recuperare piano.`
      : `${days} Negli ultimi giorni hai mangiato un po’ più del previsto: oggi l’obiettivo è circa ${todayTargetKcal} kcal (${w.recoveryKcal} in meno), per recuperare piano.`;
  }
  return w.balanceKcal < 0 || w.inLineDays === w.loggedDays ? `👍 ${days}` : days;
}
