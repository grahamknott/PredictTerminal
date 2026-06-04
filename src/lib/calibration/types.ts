import type { Direction } from "@/lib/scoring/schema";

/* ------------------------------------------------------------------ *
 * types.ts — shapes for the calibration / backtest job.
 *
 * Flow:  RawEvalInput (from DB)  --attach realized move-->  EvalRecord
 *        EvalRecord[]            --metrics + fits-->        CalibrationReport
 * ------------------------------------------------------------------ */

/** How to find a market's price series on its platform. */
export type MarketRef =
  | { platform: "kalshi"; seriesTicker: string; ticker: string }
  | { platform: "polymarket"; clobTokenId: string }
  | { platform: string; [k: string]: unknown };

/** One scored impact pulled from the DB, old enough to evaluate.
 *  All component scores are the STORED ones from the scoring pass —
 *  we never recompute them here, we test them. */
export type RawEvalInput = {
  impactId: string;
  articleId: string;
  marketId: string;
  marketRef: MarketRef;

  // article / source context
  source: string;
  topic: string;
  author?: string | null;
  scoredAt: string; // ISO; this is t0

  // stored component scores
  sourcePrior: number;       // 0-100
  sourcingQuality: number;   // 0-100
  corroboration: number;     // 0-100
  credibility: number;       // 0-100 (fused)
  impactMagnitude: number;   // -10..10
  confidenceScore: number;   // 0-100
  relevanceScore: number;    // 0-100
  signalScore: number;       // 0-100
  direction: Direction;
  expectedAdjustmentLow: number;  // pp
  expectedAdjustmentHigh: number; // pp

  /** Optional: price at t0 if you snapshotted it at scoring time
   *  (more accurate than re-fetching, avoids look-back gaps). */
  priceAtScore?: number; // 0-100
};

export type Outcome = "correct" | "wrong" | "flat" | "na"; // na = neutral direction

/** A RawEvalInput with the realized market move attached, for one horizon. */
export type EvalRecord = RawEvalInput & {
  horizonHours: number;
  priceT0: number;        // 0-100
  priceT1: number;        // 0-100
  realizedMove: number;   // pp = priceT1 - priceT0
  signedMove: number;     // realizedMove aligned to predicted direction (+ = went our way)
  outcome: Outcome;
};

export type CalibrationConfig = {
  /** Evaluation horizons in hours. Shorter = less confounding, noisier. */
  horizonsHours: number[];
  /** |move| <= flatEpsilon (pp) counts as "flat", excluded from hit rate. */
  flatEpsilon: number;
  /** Don't propose weight changes below this many usable records. */
  minSampleForTuning: number;
  /** Which horizon to fit the weights on. */
  tuneHorizonHours: number;
  /** Empirical-Bayes shrinkage strength for per-source reliability. */
  shrinkageAlpha: number;
};

export const DEFAULT_CONFIG: CalibrationConfig = {
  horizonsHours: [6, 24, 72],
  flatEpsilon: 0.5,
  minSampleForTuning: 200,
  tuneHorizonHours: 24,
  shrinkageAlpha: 25,
};

/* ---------------- report shapes ---------------- */

export type ConfidenceBucket = {
  range: string;
  n: number;
  meanConfidence: number;   // stated, 0-100
  empiricalHitRate: number; // observed, 0-100
  gap: number;              // empirical - stated (signed)
};

export type SignalBucket = {
  range: string;
  n: number;
  hitRate: number;        // 0-100
  meanAbsMove: number;    // pp
};

export type SourceReliability = {
  source: string;
  n: number;
  empiricalHitRate: number; // 0-100
  shrunkenHitRate: number;  // 0-100, pulled toward global
  currentPriorBase: number; // 0-100
  suggestedPrior: number;   // 0-100 (for human review)
  note: string;
};

export type WeightProposal = {
  current: Record<string, number>;
  proposed: Record<string, number>;
  rationale: string;
};

export type HorizonMetrics = {
  horizonHours: number;
  n: number;
  directionHitRate: number; // 0-100, excludes neutral + flat
  flatRate: number;         // 0-100
  brier: number;            // 0-1, lower better
  confidenceCalibration: ConfidenceBucket[];
  rangeCoverage: number;    // 0-100: realized move inside [low,high]
  driftCapture: number;     // 0-100: realized move had same sign as predicted adj
  signalDiscrimination: SignalBucket[];
  signalVsSignedMove: number; // pearson r
};

export type CalibrationReport = {
  generatedAt: string;
  totalRecordsEvaluated: number;
  byHorizon: HorizonMetrics[];
  sourceReliability: SourceReliability[];
  proposals: {
    fuseWeights: WeightProposal | null;
    signalWeights: WeightProposal | null;
    applied: false; // this job never auto-applies
  };
  caveats: string[];
};
