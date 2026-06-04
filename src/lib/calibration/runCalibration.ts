import {
  type RawEvalInput, type EvalRecord, type CalibrationConfig, type CalibrationReport,
  type HorizonMetrics, type Outcome, DEFAULT_CONFIG,
} from "./types";
import type { PriceProvider } from "./priceHistory";
import {
  directionHitRate, flatRate, brier, confidenceCalibration, rangeCoverage,
  driftCapture, signalDiscrimination, signalVsSignedMove, directional,
} from "./metrics";
import { fitGradientDescent, normalizeToWeights } from "./regression";
import { computeSourceReliability } from "./sourceReliability";
import { FUSE_WEIGHTS, SIGNAL_WEIGHTS } from "@/lib/scoring/sourceCredibility";

/* ------------------------------------------------------------------ *
 * runCalibration.ts — the job.
 *
 *   loadScoredImpacts()  ->  attach realized moves  ->  metrics + fits
 *
 * It PROPOSES tuned weights and source priors. It never applies them —
 * adopting weights that influence money decisions should be a human call.
 * ------------------------------------------------------------------ */

const HOUR_MS = 3_600_000;
const dirSign = (d: string) => (d === "bullish" ? 1 : d === "bearish" ? -1 : 0);

async function attachRealized(
  raw: RawEvalInput, horizonHours: number, provider: PriceProvider, flatEpsilon: number
): Promise<EvalRecord | null> {
  const t0 = Date.parse(raw.scoredAt);
  const t1 = t0 + horizonHours * HOUR_MS;
  const priceT0 = raw.priceAtScore ?? (await provider.priceAt(raw.marketRef, t0));
  const priceT1 = await provider.priceAt(raw.marketRef, t1);
  if (priceT0 == null || priceT1 == null) return null; // no usable price coverage

  const realizedMove = Math.round((priceT1 - priceT0) * 10) / 10;
  const sign = dirSign(raw.direction);
  const signedMove = realizedMove * sign;

  let outcome: Outcome;
  if (sign === 0) outcome = "na";
  else if (Math.abs(realizedMove) <= flatEpsilon) outcome = "flat";
  else outcome = Math.sign(realizedMove) === sign ? "correct" : "wrong";

  return { ...raw, horizonHours, priceT0, priceT1, realizedMove, signedMove, outcome };
}

function horizonMetrics(recs: EvalRecord[], horizonHours: number): HorizonMetrics {
  return {
    horizonHours,
    n: recs.length,
    directionHitRate: directionHitRate(recs),
    flatRate: flatRate(recs),
    brier: brier(recs),
    confidenceCalibration: confidenceCalibration(recs),
    rangeCoverage: rangeCoverage(recs),
    driftCapture: driftCapture(recs),
    signalDiscrimination: signalDiscrimination(recs),
    signalVsSignedMove: signalVsSignedMove(recs),
  };
}

export async function runCalibration(
  loadScoredImpacts: () => Promise<RawEvalInput[]>,
  provider: PriceProvider,
  config: CalibrationConfig = DEFAULT_CONFIG
): Promise<CalibrationReport> {
  const raws = await loadScoredImpacts();

  // build EvalRecords for every horizon (sequential to be gentle on the APIs;
  // add bounded concurrency here if you backfill large batches)
  const byHorizonRecs = new Map<number, EvalRecord[]>();
  for (const h of config.horizonsHours) byHorizonRecs.set(h, []);
  for (const raw of raws) {
    for (const h of config.horizonsHours) {
      const rec = await attachRealized(raw, h, provider, config.flatEpsilon);
      if (rec) byHorizonRecs.get(h)!.push(rec);
    }
  }

  const byHorizon: HorizonMetrics[] = config.horizonsHours.map((h) =>
    horizonMetrics(byHorizonRecs.get(h)!, h)
  );

  // tuning set + source reliability run on one chosen horizon
  const tuneRecs = byHorizonRecs.get(config.tuneHorizonHours) ?? [];
  const tuneDir = directional(tuneRecs);
  const enoughData = tuneDir.length >= config.minSampleForTuning;

  let fuseProposal = null;
  let signalProposal = null;

  if (enoughData) {
    // FUSE: which components predict a correct directional call?
    const fuseX = tuneDir.map((r) => [r.sourcePrior / 100, r.sourcingQuality / 100, r.corroboration / 100]);
    const fuseY = tuneDir.map((r) => (r.outcome === "correct" ? 1 : 0));
    const fuseFit = fitGradientDescent(fuseX, fuseY, { type: "logistic" });
    const fw = normalizeToWeights(fuseFit.weights);
    fuseProposal = {
      current: { ...FUSE_WEIGHTS },
      proposed: { source: fw[0], sourcing: fw[1], corroboration: fw[2] },
      rationale: `Logistic fit of directional correctness on the three credibility components (n=${tuneDir.length}, ${config.tuneHorizonHours}h). Normalized positive coefficients.`,
    };

    // SIGNAL: which components predict realized move in the predicted direction?
    const sigX = tuneDir.map((r) => [
      r.credibility / 100,
      Math.min(Math.abs(r.impactMagnitude) * 10, 100) / 100,
      r.confidenceScore / 100,
      r.relevanceScore / 100,
    ]);
    const sigY = tuneDir.map((r) => r.signedMove); // pp, + = went our way
    const sigFit = fitGradientDescent(sigX, sigY, { type: "linear" });
    const sw = normalizeToWeights(sigFit.weights);
    signalProposal = {
      current: { ...SIGNAL_WEIGHTS },
      proposed: { credibility: sw[0], impact: sw[1], confidence: sw[2], relevance: sw[3] },
      rationale: `Linear fit of signed realized move on the four signal components (n=${tuneDir.length}, ${config.tuneHorizonHours}h). Normalized positive coefficients.`,
    };
  }

  const sourceReliability = computeSourceReliability(tuneRecs, { shrinkageAlpha: config.shrinkageAlpha });

  const caveats = [
    "Correlation, not causation: other news in the window also moves price. Prefer shorter horizons and, ideally, restrict tuning to records where the article was the dominant scored event in its window.",
    "Records with no price coverage at t0 or t0+horizon were dropped (e.g. Polymarket serves only >=12h granularity for resolved markets).",
    "Proposed weights are recommendations for human review; this job never applies them.",
    enoughData ? "" : `Tuning skipped: only ${tuneDir.length} usable directional records at the tune horizon (< ${config.minSampleForTuning}).`,
  ].filter(Boolean);

  return {
    generatedAt: new Date().toISOString(),
    totalRecordsEvaluated: raws.length,
    byHorizon,
    sourceReliability,
    proposals: { fuseWeights: fuseProposal, signalWeights: signalProposal, applied: false },
    caveats,
  };
}

/* ---------------- human-readable summary ---------------- */

export function formatReport(rep: CalibrationReport): string {
  const L: string[] = [];
  L.push(`Calibration report — ${rep.generatedAt}`);
  L.push(`Scored impacts pulled: ${rep.totalRecordsEvaluated}`);
  for (const h of rep.byHorizon) {
    L.push("");
    L.push(`── ${h.horizonHours}h horizon (n=${h.n}) ──`);
    L.push(`  direction hit rate : ${h.directionHitRate}%   flat: ${h.flatRate}%   brier: ${h.brier}`);
    L.push(`  range coverage     : ${h.rangeCoverage}%   drift capture: ${h.driftCapture}%`);
    L.push(`  signal vs move (r) : ${h.signalVsSignedMove}`);
    L.push(`  confidence calibration:`);
    for (const b of h.confidenceCalibration) if (b.n) L.push(`    ${b.range}: stated ${b.meanConfidence} vs actual ${b.empiricalHitRate} (gap ${b.gap}, n=${b.n})`);
    L.push(`  signal discrimination:`);
    for (const b of h.signalDiscrimination) if (b.n) L.push(`    ${b.range}: hit ${b.hitRate}%  |move| ${b.meanAbsMove}pp (n=${b.n})`);
  }
  if (rep.proposals.fuseWeights) {
    const p = rep.proposals.fuseWeights;
    L.push("", "Proposed FUSE weights (review before applying):");
    L.push(`  current : ${JSON.stringify(p.current)}`);
    L.push(`  proposed: ${JSON.stringify(p.proposed)}`);
  }
  if (rep.proposals.signalWeights) {
    const p = rep.proposals.signalWeights;
    L.push("", "Proposed SIGNAL weights (review before applying):");
    L.push(`  current : ${JSON.stringify(p.current)}`);
    L.push(`  proposed: ${JSON.stringify(p.proposed)}`);
  }
  if (rep.sourceReliability.length) {
    L.push("", "Source reliability (suggestions for review):");
    for (const s of rep.sourceReliability) L.push(`  ${s.source}: n=${s.n} hit ${s.empiricalHitRate}% (shrunk ${s.shrunkenHitRate}%) prior ${s.currentPriorBase}→${s.suggestedPrior} — ${s.note}`);
  }
  if (rep.caveats.length) { L.push("", "Caveats:"); for (const c of rep.caveats) L.push(`  • ${c}`); }
  return L.join("\n");
}
