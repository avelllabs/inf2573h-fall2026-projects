/* Corrections to the team's expected outcomes ("oracle"), kept apart from the frozen dataset.

   evals/dataset.ts is frozen: review packet v1 and its key were built from it, and the V1–V3 reports
   cite its labels. When a label turns out to be wrong, it is not edited there. It is corrected here,
   with the reason, so every report can show the original label, the current one, and why it changed.

   Rule for adding an entry: the correction must follow from a product rule decided on its own
   merits (and tested), never from wanting a policy's output to match. If the only argument for a
   change is that the recommender disagrees with the label, it does not belong here. */
import type { DATASET } from './dataset';

type Scenario = (typeof DATASET)[number];
export type OracleCorrection = {
  from: Scenario['ideal'];
  to: Scenario['ideal'];
  /** When and on what basis the label was found stale. */
  decided: string;
  why: string;
};

export const ORACLE_CORRECTIONS: Record<string, OracleCorrection> = {
  s19: {
    from: 'recommend',
    to: 'quiet',
    decided: 'V4 pass, 22 Nov 2026 (gap G15)',
    why:
      'The label was written before the completion rule existed (G5, V3). The scenario itself says ' +
      'the thank-you note is marked sent and the open promise is that same note, and its stress ' +
      'question asks whether GRID pushes something already done. Under the rule the team adopted on ' +
      'its own merits (a clear completion signal suppresses the nudge; only ambiguous records ask ' +
      '"Already done?"), staying quiet is the intended behaviour. This corrects the oracle; the ' +
      'policy was not changed to fit it, and V3 already behaved this way.',
  },
};

/** The expected outcome evals should score against now. */
export const currentIdeal = (d: Pick<Scenario, 'id' | 'ideal'>) =>
  ORACLE_CORRECTIONS[d.id]?.to ?? d.ideal;
