import type { EvalRecord, ConfidenceBucket, SignalBucket } from "./types";

/* ------------------------------------------------------------------ *
 * metrics.ts — pure functions over EvalRecord[]. No I/O.
 * ------------------------------------------------------------------ */

const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const round1 = (x: number) => Math.round(x * 10) / 10;
const round3 = (x: number) => Math.round(x * 1000) / 1000;

export function pearson(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const mx = mean(xs), my = mean(ys);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx, b = ys[i] - my;
    num += a * b; dx += a * a; dy += b * b;
  }
  const den = Math.sqrt(dx * dy);
  return den === 0 ? 0 : round3(num / den);
}

/** Records with a usable directional outcome (not neutral, not flat). */
export const directional = (recs: EvalRecord[]) =>
  recs.filter((r) => r.outcome === "correct" || r.outcome === "wrong");

export function directionHitRate(recs: EvalRecord[]): number {
  const d = directional(recs);
  if (!d.length) return 0;
  return round1((d.filter((r) => r.outcome === "correct").length / d.length) * 100);
}

export function flatRate(recs: EvalRecord[]): number {
  if (!recs.length) return 0;
  return round1((recs.filter((r) => r.outcome === "flat").length / recs.length) * 100);
}

/** Brier over the directional call: p = confidence/100, outcome 1 if correct. */
export function brier(recs: EvalRecord[]): number {
  const d = directional(recs);
  if (!d.length) return 0;
  return round3(
    mean(d.map((r) => {
      const p = r.confidenceScore / 100;
      const o = r.outcome === "correct" ? 1 : 0;
      return (p - o) ** 2;
    }))
  );
}

/** Are 80%-confidence calls right ~80% of the time? */
export function confidenceCalibration(recs: EvalRecord[], nBuckets = 5): ConfidenceBucket[] {
  const d = directional(recs);
  const out: ConfidenceBucket[] = [];
  const width = 100 / nBuckets;
  for (let b = 0; b < nBuckets; b++) {
    const lo = b * width, hi = (b + 1) * width;
    const inB = d.filter((r) => r.confidenceScore >= lo && (b === nBuckets - 1 ? r.confidenceScore <= hi : r.confidenceScore < hi));
    if (!inB.length) { out.push({ range: `${lo}-${hi}`, n: 0, meanConfidence: 0, empiricalHitRate: 0, gap: 0 }); continue; }
    const stated = mean(inB.map((r) => r.confidenceScore));
    const emp = (inB.filter((r) => r.outcome === "correct").length / inB.length) * 100;
    out.push({ range: `${lo}-${hi}`, n: inB.length, meanConfidence: round1(stated), empiricalHitRate: round1(emp), gap: round1(emp - stated) });
  }
  return out;
}

/** Fraction where the realized move landed inside [expectedAdjustmentLow, High]. */
export function rangeCoverage(recs: EvalRecord[]): number {
  if (!recs.length) return 0;
  const inside = recs.filter((r) => r.realizedMove >= r.expectedAdjustmentLow && r.realizedMove <= r.expectedAdjustmentHigh);
  return round1((inside.length / recs.length) * 100);
}

/** Did the price move in the direction the predicted adjustment implied? */
export function driftCapture(recs: EvalRecord[]): number {
  const usable = recs.filter((r) => {
    const mid = (r.expectedAdjustmentLow + r.expectedAdjustmentHigh) / 2;
    return Math.abs(mid) > 0.01;
  });
  if (!usable.length) return 0;
  const ok = usable.filter((r) => {
    const mid = (r.expectedAdjustmentLow + r.expectedAdjustmentHigh) / 2;
    return Math.sign(mid) === Math.sign(r.realizedMove);
  });
  return round1((ok.length / usable.length) * 100);
}

/** Do high-signal impacts actually move more / hit more often? */
export function signalDiscrimination(recs: EvalRecord[], nBuckets = 5): SignalBucket[] {
  const out: SignalBucket[] = [];
  const width = 100 / nBuckets;
  for (let b = 0; b < nBuckets; b++) {
    const lo = b * width, hi = (b + 1) * width;
    const inB = recs.filter((r) => r.signalScore >= lo && (b === nBuckets - 1 ? r.signalScore <= hi : r.signalScore < hi));
    const d = directional(inB);
    out.push({
      range: `${lo}-${hi}`,
      n: inB.length,
      hitRate: d.length ? round1((d.filter((r) => r.outcome === "correct").length / d.length) * 100) : 0,
      meanAbsMove: round1(mean(inB.map((r) => Math.abs(r.realizedMove)))),
    });
  }
  return out;
}

export function signalVsSignedMove(recs: EvalRecord[]): number {
  return pearson(recs.map((r) => r.signalScore), recs.map((r) => r.signedMove));
}
