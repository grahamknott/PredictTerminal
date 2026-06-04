import { z } from "zod";

/* ------------------------------------------------------------------ *
 * schema.ts
 * The contract between Claude and the rest of the pipeline.
 *
 * The model classifies (sourcing + per-market impact). It does NOT
 * compute credibility, signal, or source reputation — those are
 * deterministic and live in sourceCredibility.ts. Keeping the model's
 * job to classification is what makes every score auditable and the
 * weights tunable without re-running the model.
 * ------------------------------------------------------------------ */

export const TOPICS = ["NFL", "NBA", "ECON", "CRYPTO", "POLITICS", "TECH", "OTHER"] as const;
export type Topic = (typeof TOPICS)[number];

export const DIRECTIONS = ["bullish", "bearish", "neutral"] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** How the article's key claim is sourced — assessed from the text only. */
export const ATTRIBUTION_TYPES = [
  "official_statement", // on-record team/agency/company confirmation
  "named_source",       // named, on-record human source
  "multiple_anonymous", // 2+ independent unnamed sources
  "single_anonymous",   // one unnamed source
  "unsourced_rumor",    // no real sourcing / "reports suggest"
  "opinion_analysis",   // columnist/analyst opinion, not new reporting
] as const;
export type AttributionType = (typeof ATTRIBUTION_TYPES)[number];

/** How definitive the claim's language is. */
export const CERTAINTY_LEVELS = ["definitive", "probable", "speculative", "rumor"] as const;
export type Certainty = (typeof CERTAINTY_LEVELS)[number];

/* ---------- Zod (runtime validation of the tool input) ---------- */

export const zSourcing = z.object({
  attributionType: z.enum(ATTRIBUTION_TYPES),
  certainty: z.enum(CERTAINTY_LEVELS),
  distinctSourceCount: z.number().int().min(0).max(20),
  /** Short attribution phrases lifted from the text, for audit. Keep each tiny. */
  evidence: z.array(z.string().max(120)).max(6),
});
export type Sourcing = z.infer<typeof zSourcing>;

export const zMarketImpact = z.object({
  marketId: z.string(),
  relevanceScore: z.number().int().min(0).max(100),
  direction: z.enum(DIRECTIONS),
  /** -10..+10. Magnitude = how much the outcome's likelihood shifts IF the claim holds. */
  impactMagnitude: z.number().min(-10).max(10),
  /** 0..100. Model's confidence in the direction/impact given THIS article. */
  confidenceScore: z.number().int().min(0).max(100),
  /** Expected percentage-point move in the market price as the info is absorbed. */
  expectedAdjustmentLow: z.number().min(-100).max(100),
  expectedAdjustmentHigh: z.number().min(-100).max(100),
  reasoning: z.string().min(1).max(600),
});
export type MarketImpact = z.infer<typeof zMarketImpact>;

export const zModelOutput = z.object({
  sourcing: zSourcing,
  impacts: z.array(zMarketImpact),
});
export type ModelOutput = z.infer<typeof zModelOutput>;

/* ---------- JSON Schema for the Anthropic tool definition ---------- *
 * Forcing a tool call with this input_schema is the most reliable way
 * to get schema-conformant JSON out of the model. We still re-validate
 * with Zod afterwards (the schema constrains shape, not every range).  */

export const SCORING_TOOL = {
  name: "submit_scores",
  description:
    "Submit the sourcing assessment for the article and the per-market impact scores. " +
    "Call this exactly once with all results.",
  input_schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      sourcing: {
        type: "object",
        additionalProperties: false,
        description: "Assessment of how the article's key claim is sourced. Judge the TEXT, not the outlet's brand.",
        properties: {
          attributionType: { type: "string", enum: [...ATTRIBUTION_TYPES] },
          certainty: { type: "string", enum: [...CERTAINTY_LEVELS] },
          distinctSourceCount: { type: "integer", minimum: 0, maximum: 20 },
          evidence: {
            type: "array",
            maxItems: 6,
            items: { type: "string" },
            description: "Up to 6 short attribution phrases copied from the text (<=12 words each), e.g. 'the team confirmed', 'according to a person briefed'.",
          },
        },
        required: ["attributionType", "certainty", "distinctSourceCount", "evidence"],
      },
      impacts: {
        type: "array",
        description: "One entry per RELEVANT candidate market. Omit markets that are not relevant.",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            marketId: { type: "string" },
            relevanceScore: { type: "integer", minimum: 0, maximum: 100 },
            direction: { type: "string", enum: [...DIRECTIONS] },
            impactMagnitude: { type: "number", minimum: -10, maximum: 10 },
            confidenceScore: { type: "integer", minimum: 0, maximum: 100 },
            expectedAdjustmentLow: { type: "number", minimum: -100, maximum: 100 },
            expectedAdjustmentHigh: { type: "number", minimum: -100, maximum: 100 },
            reasoning: { type: "string" },
          },
          required: [
            "marketId", "relevanceScore", "direction", "impactMagnitude",
            "confidenceScore", "expectedAdjustmentLow", "expectedAdjustmentHigh", "reasoning",
          ],
        },
      },
    },
    required: ["sourcing", "impacts"],
  },
} as const;
