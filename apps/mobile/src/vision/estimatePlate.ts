import type { KcalRange } from '@foodlance/budget-engine';

/** One answer of a quick question, with its effect on the estimate. */
export interface QuickAnswer {
  label: string;
  delta: KcalRange;
}

/**
 * At most one quick question per plate (design doc §4). It never blocks the flow:
 * if ignored, the estimate stays as it is.
 */
export interface QuickQuestion {
  text: string;
  answers: QuickAnswer[];
}

export interface PlateEstimate {
  name: string;
  kcal: KcalRange;
  question?: QuickQuestion;
}

/**
 * Provisional estimate until the on-device vision model exists. It returns a fixed,
 * plausible single-dish range and one sample question so the decision flow can be
 * tested end to end.
 *
 * TODO: replace with the on-device model (frame from VisionCamera -> dish + kcal range).
 */
export async function estimatePlate(): Promise<PlateEstimate> {
  return {
    name: 'Pasta al pomodoro (stima di prova)',
    kcal: { min: 380, max: 460 },
    question: {
      text: 'Senza parmigiano?',
      answers: [
        // "Yes, without cheese": the default estimate assumes a spoon of grated parmesan.
        { label: 'Sì', delta: { min: -40, max: -60 } },
        { label: 'No', delta: { min: 0, max: 0 } },
      ],
    },
  };
}
