import type { EvalRecord, SourceReliability } from "./types";
import { directional } from "./metrics";
import { SOURCE_TABLE, DEFAULT_UNKNOWN_PRIOR } from "@/lib/scoring/sourceCredibility";

/* ------------------------------------------------------------------ *
 * sourceReliability.ts
 *
 * Per-source directional hit rate, shrunk toward the global mean so
 * low-sample sources don't swing wildly (empirical Bayes). Produces a
 * SUGGESTED prior for human review — it never edits SOURCE_TABLE.
 *
 * Mapping hit-rate -> 0-100 prior is a modeling choice; here we nudge the
 * current prior toward the source's relative reliability, capped, rather
 * than overwriting it. Treat output as a recommendation.
 * ------------------------------------------------------------------ */

const round1 = (x: number) => Math.round(x * 10) / 10;
const clamp = (x: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));

export function computeSourceReliability(
  recs: EvalRecord[],
  opts: { shrinkageAlpha: number; minSamples?: number; nudge?: number }
): SourceReliability[] {
  const minSamples = opts.minSamples ?? 30;
  const nudge = opts.nudge ?? 25; // max points to move a prior on strong evidence

  const d = directional(recs);
  const globalRate = d.length ? d.filter((r) => r.outcome === "correct").length / d.length : 0.5;

  const bySource = new Map<string, EvalRecord[]>();
  for (const r of d) {
    if (!bySource.has(r.source)) bySource.set(r.source, []);
    bySource.get(r.source)!.push(r);
  }

  const out: SourceReliability[] = [];
  for (const [source, rs] of bySource) {
    const n = rs.length;
    const hits = rs.filter((r) => r.outcome === "correct").length;
    const empirical = hits / n;
    // shrink toward global: (hits + a*global) / (n + a)
    const shrunken = (hits + opts.shrinkageAlpha * globalRate) / (n + opts.shrinkageAlpha);

    const currentBase = SOURCE_TABLE[source]?.base ?? DEFAULT_UNKNOWN_PRIOR;

    // relative reliability vs global, scaled to a bounded nudge
    const rel = (shrunken - globalRate) / Math.max(globalRate, 1 - globalRate); // ~ -1..1
    const suggested = clamp(currentBase + rel * nudge);

    let note = "";
    if (n < minSamples) note = `low sample (n=${n}); informational only`;
    else if (Math.abs(suggested - currentBase) < 2) note = "consistent with current prior";
    else note = suggested > currentBase ? "outperforming its prior — consider raising" : "underperforming its prior — consider lowering";

    out.push({
      source,
      n,
      empiricalHitRate: round1(empirical * 100),
      shrunkenHitRate: round1(shrunken * 100),
      currentPriorBase: currentBase,
      suggestedPrior: round1(suggested),
      note,
    });
  }

  return out.sort((a, b) => b.n - a.n);
}
