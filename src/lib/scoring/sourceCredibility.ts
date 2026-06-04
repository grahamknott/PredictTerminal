import type { AttributionType, Certainty, Direction, Topic } from "./schema";

/* ------------------------------------------------------------------ *
 * sourceCredibility.ts
 *
 * Everything deterministic. The model never sets these numbers, so the
 * same source gets the same prior on every run, and you can retune
 * weights without touching the model. Store the component scores
 * (not just the totals) so credibility can be re-fused cheaply later
 * (e.g. once corroboration is known) and so every score is explainable.
 * ------------------------------------------------------------------ */

export const TABLE_VERSION = "src-2026-06-01";

const clamp = (x: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));
const round1 = (x: number) => Math.round(x * 10) / 10;

/* ---------------- 1. SOURCE PRIOR (per source × topic) ---------------- *
 * Seed this from a media-reliability dataset (Ad Fontes, MBFC, etc.) and
 * then OWN it. `base` is the default; `byTopic` overrides where an outlet
 * is notably stronger/weaker on a beat. Unknown sources fall back low.   */

type SourceEntry = { base: number; byTopic?: Partial<Record<Topic, number>> };

export const DEFAULT_UNKNOWN_PRIOR = 30; // user-added / unrecognized feeds start here

export const SOURCE_TABLE: Record<string, SourceEntry> = {
  "Reuters": { base: 95 },
  "Bloomberg": { base: 93 },
  "Associated Press": { base: 95 },
  "ESPN": { base: 88, byTopic: { NFL: 90, NBA: 90, ECON: 60 } },
  "The Athletic": { base: 86, byTopic: { NFL: 88, NBA: 88 } },
  "Politico": { base: 86, byTopic: { POLITICS: 90, ECON: 78 } },
  "PFF": { base: 78, byTopic: { NFL: 84 } },
  "CoinDesk": { base: 70, byTopic: { CRYPTO: 78 } },
  "NFL.com": { base: 82, byTopic: { NFL: 88 } },
  "Pro Football Talk": { base: 76, byTopic: { NFL: 80 } },
  "CBS Sports": { base: 74, byTopic: { NFL: 78, NBA: 78 } },
  "Pro Football Reference": { base: 72, byTopic: { NFL: 76 } },
  // example low-trust / fan outlet:
  "Falcons Faithful (blog)": { base: 32, byTopic: { NFL: 35 } },
};

/* Author-level overrides beat the source. A well-sourced beat reporter on
 * a weak platform should inherit THEIR record, not the platform's.        */
export const AUTHOR_OVERRIDES: Record<string, number> = {
  // "Adam Schefter": 92,
  // "Shams Charania": 92,
};

export function getSourcePrior(args: { source: string; topic: Topic; author?: string | null }): number {
  const { source, topic, author } = args;
  if (author && author in AUTHOR_OVERRIDES) return clamp(AUTHOR_OVERRIDES[author]);
  const entry = SOURCE_TABLE[source];
  if (!entry) return DEFAULT_UNKNOWN_PRIOR;
  return clamp(entry.byTopic?.[topic] ?? entry.base);
}

/* ---------------- 2. SOURCING QUALITY (from model's classification) ----- *
 * The model tells us WHAT the sourcing is; this maps it to a number with a
 * fixed rubric so it's consistent across articles.                         */

const ATTRIBUTION_BASE: Record<AttributionType, number> = {
  official_statement: 95,
  named_source: 80,
  multiple_anonymous: 68,
  single_anonymous: 45,
  unsourced_rumor: 22,
  opinion_analysis: 40,
};

const CERTAINTY_ADJ: Record<Certainty, number> = {
  definitive: 0,
  probable: -8,
  speculative: -18,
  rumor: -30,
};

export function scoreSourcing(args: {
  attributionType: AttributionType;
  certainty: Certainty;
  distinctSourceCount: number;
}): number {
  const { attributionType, certainty, distinctSourceCount } = args;
  const base = ATTRIBUTION_BASE[attributionType];
  const certaintyAdj = CERTAINTY_ADJ[certainty];
  const sourceBonus = Math.min(Math.max(distinctSourceCount - 1, 0) * 5, 15);
  return clamp(base + certaintyAdj + sourceBonus);
}

/* ---------------- 3. CORROBORATION (cross-article) ---------------------- *
 * Typically computed in a later pass, after articles are clustered to the
 * same underlying event. Pass the OTHER independent reports of the same
 * event; credibility rises with the number + quality of independent
 * outlets. Independence is the hard part — de-dupe syndication and outlets
 * that merely cite each other before calling this.                         */

export type ClusterMember = { source: string; topic: Topic; author?: string | null };

export function computeCorroboration(independentReports: ClusterMember[]): number {
  // de-dupe by source so syndication of one outlet doesn't inflate
  const bySource = new Map<string, ClusterMember>();
  for (const r of independentReports) if (!bySource.has(r.source)) bySource.set(r.source, r);
  const members = [...bySource.values()];

  if (members.length <= 1) return 35; // single source = uncorroborated baseline
  let score = 35;
  for (const m of members.slice(1)) {
    const prior = getSourcePrior({ source: m.source, topic: m.topic, author: m.author });
    score += (prior / 100) * 18; // each extra credible outlet adds up to ~18
  }
  return clamp(score);
}

/* ---------------- 4. FUSE → credibility -------------------------------- */

export const FUSE_WEIGHTS = { source: 0.40, sourcing: 0.35, corroboration: 0.25 } as const;

export type CredibilityBreakdown = {
  sourcePrior: number;
  sourcingQuality: number;
  corroboration: number;
  credibility: number;
  weights: typeof FUSE_WEIGHTS;
};

export function fuseCredibility(parts: {
  sourcePrior: number;
  sourcingQuality: number;
  corroboration: number;
}): CredibilityBreakdown {
  const credibility = clamp(
    FUSE_WEIGHTS.source * parts.sourcePrior +
    FUSE_WEIGHTS.sourcing * parts.sourcingQuality +
    FUSE_WEIGHTS.corroboration * parts.corroboration
  );
  return { ...parts, credibility: round1(credibility), weights: FUSE_WEIGHTS };
}

/* ---------------- 5. COMPOSITE SIGNAL (per market) --------------------- *
 * The ranking number. Impact is DISCOUNTED by credibility here — a huge
 * "if true" effect from a thin rumor can't dominate.                       */

export const SIGNAL_WEIGHTS = { credibility: 0.30, impact: 0.35, confidence: 0.20, relevance: 0.15 } as const;

export function computeSignal(args: {
  credibility: number;
  impactMagnitude: number; // -10..10
  confidence: number;      // 0..100
  relevance: number;       // 0..100
}): number {
  const impactPart = Math.min(Math.abs(args.impactMagnitude) * 10, 100);
  const s =
    SIGNAL_WEIGHTS.credibility * args.credibility +
    SIGNAL_WEIGHTS.impact * impactPart +
    SIGNAL_WEIGHTS.confidence * args.confidence +
    SIGNAL_WEIGHTS.relevance * args.relevance;
  return Math.round(clamp(s));
}
