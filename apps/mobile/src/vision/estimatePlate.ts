import type { KcalRange } from '@foodlance/budget-engine';

export interface PlateEstimate {
  name: string;
  kcal: KcalRange;
}

/**
 * Provisional estimate used by the "Fatto" button until the on-device vision model
 * exists. It returns a fixed, plausible single-dish range so the logging flow, the
 * budget and the meal pill can be tested end to end.
 *
 * TODO: replace with the on-device model (frame from VisionCamera -> dish + kcal range).
 */
export async function estimatePlate(): Promise<PlateEstimate> {
  return { name: 'Piatto (stima di prova)', kcal: { min: 380, max: 460 } };
}
