import type { PlateDecision, PortionKey } from '@foodlance/budget-engine';

/** How each practical fraction is said in the app. */
export const PORTION_LABEL: Record<PortionKey, string> = {
  all: 'tutto il piatto',
  mostly: 'quasi tutto',
  threeQuarters: 'tre quarti',
  twoThirds: 'due terzi',
  half: 'metà',
  third: 'un terzo',
  quarter: 'un quarto',
};

/** Main advice on the decision screen: what to serve, not what to leave. */
export function portionHeadline(d: PlateDecision): string {
  if (d.message === 'fits') return 'Il piatto rientra nel tuo budget';
  if (d.minimal) return 'Se hai fame, servine un quarto';
  if (d.portion.key === 'mostly') return 'Servine quasi tutto: qualche forchettata in meno';
  return `Servine circa ${PORTION_LABEL[d.portion.key]}`;
}

/**
 * A practical way to follow the advice. The rest is set aside before starting,
 * so nothing is left on the plate and nothing is thrown away.
 */
export function portionTip(d: PlateDecision): string {
  if (d.message === 'fits') return 'Buon appetito.';
  if (d.portion.key === 'mostly') {
    return 'Mettile da parte prima di iniziare: è più facile che fermarsi a metà pasto.';
  }
  if (d.portion.key === 'half') {
    return 'Dividi il piatto in due con la forchetta e metti da parte l’altra metà per un altro pasto.';
  }
  return 'Se è già nel piatto, metti da parte il resto prima di iniziare: lo mangi a un altro pasto.';
}

/** Short form for the confirmation toast, e.g. "metà del piatto". */
export function portionShort(d: PlateDecision): string | null {
  if (d.portion.key === 'all') return null;
  if (d.portion.key === 'mostly') return 'quasi tutto il piatto';
  return `${PORTION_LABEL[d.portion.key]} del piatto`;
}
