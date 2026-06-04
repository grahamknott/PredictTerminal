import Anthropic from "@anthropic-ai/sdk";
import { SCORING_TOOL, zModelOutput, type Direction } from "./schema";
import {
  SYSTEM_PROMPT, PROMPT_VERSION, buildScoringMessage,
  type ArticleInput, type CandidateMarket,
} from "./prompt";
import {
  getSourcePrior, scoreSourcing, computeCorroboration, fuseCredibility, computeSignal,
  TABLE_VERSION, type ClusterMember, type CredibilityBreakdown,
} from "./sourceCredibility";

/* ------------------------------------------------------------------ *
 * scoreArticle.ts — the one function the rest of the app calls.
 *
 * Pipeline:
 *   1. Claude classifies sourcing + per-market impact  (the only LLM step)
 *   2. Deterministic fuse: source prior + sourcing quality + corroboration
 *      -> credibility
 *   3. Composite signal per market (impact discounted by credibility)
 *   4. Return a shape ready to write to MarketImpacts / ArticleScore
 * ------------------------------------------------------------------ */

const MODEL = "claude-opus-4-8";
const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY from env

export type ScoredImpact = {
  marketId: string;
  relevanceScore: number;
  direction: Direction;
  impactMagnitude: number;
  confidenceScore: number;
  expectedAdjustmentLow: number;
  expectedAdjustmentHigh: number;
  reasoning: string;
  /** derived */
  signalScore: number;
};

export type ScoredArticle = {
  articleId: string;
  credibility: number;
  credibilityBreakdown: CredibilityBreakdown;
  sourcing: {
    attributionType: string;
    certainty: string;
    distinctSourceCount: number;
    evidence: string[];
    sourcingQuality: number; // derived
  };
  impacts: ScoredImpact[];
  meta: {
    model: string;
    promptVersion: string;
    tableVersion: string;
    scoredAt: string;
    inputTokens?: number;
    outputTokens?: number;
  };
};

export async function scoreArticle(
  article: ArticleInput,
  candidateMarkets: CandidateMarket[],
  opts?: {
    /** Other independent reports of the SAME event (post-clustering). */
    corroboration?: ClusterMember[];
    /** Min relevance to keep an impact. Default 25. */
    relevanceFloor?: number;
  }
): Promise<ScoredArticle> {
  const relevanceFloor = opts?.relevanceFloor ?? 25;

  // 1. LLM classification ------------------------------------------------
  const res = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 2000,
    system: SYSTEM_PROMPT,
    tools: [SCORING_TOOL],
    tool_choice: { type: "tool", name: SCORING_TOOL.name },
    messages: [{ role: "user", content: buildScoringMessage(article, candidateMarkets) }],
  });

  const toolBlock = res.content.find((b) => b.type === "tool_use");
  if (!toolBlock || toolBlock.type !== "tool_use") {
    throw new Error(`scoreArticle: model did not call ${SCORING_TOOL.name}`);
  }
  const parsed = zModelOutput.parse(toolBlock.input); // throws on bad shape/range

  // topic lookup for source-prior (per beat)
  const topicOf = new Map(candidateMarkets.map((m) => [m.id, m.topic]));
  const articleTopic = candidateMarkets[0]?.topic ?? "OTHER";

  // 2. Deterministic credibility fuse -----------------------------------
  const sourcingQuality = scoreSourcing(parsed.sourcing);
  const sourcePrior = getSourcePrior({ source: article.source, topic: articleTopic, author: article.author });
  const corroboration = computeCorroboration([
    { source: article.source, topic: articleTopic, author: article.author },
    ...(opts?.corroboration ?? []),
  ]);
  const credibilityBreakdown = fuseCredibility({ sourcePrior, sourcingQuality, corroboration });

  // 3. Composite signal per market --------------------------------------
  const impacts: ScoredImpact[] = parsed.impacts
    .filter((i) => i.relevanceScore >= relevanceFloor)
    .map((i) => {
      // normalize a swapped range defensively
      const [lo, hi] =
        i.expectedAdjustmentLow <= i.expectedAdjustmentHigh
          ? [i.expectedAdjustmentLow, i.expectedAdjustmentHigh]
          : [i.expectedAdjustmentHigh, i.expectedAdjustmentLow];
      return {
        marketId: i.marketId,
        relevanceScore: i.relevanceScore,
        direction: i.direction,
        impactMagnitude: i.impactMagnitude,
        confidenceScore: i.confidenceScore,
        expectedAdjustmentLow: lo,
        expectedAdjustmentHigh: hi,
        reasoning: i.reasoning,
        signalScore: computeSignal({
          credibility: credibilityBreakdown.credibility,
          impactMagnitude: i.impactMagnitude,
          confidence: i.confidenceScore,
          relevance: i.relevanceScore,
        }),
      };
    })
    // drop impacts for ids that weren't actually candidates (model hallucination guard)
    .filter((i) => topicOf.has(i.marketId));

  return {
    articleId: article.id,
    credibility: credibilityBreakdown.credibility,
    credibilityBreakdown,
    sourcing: { ...parsed.sourcing, sourcingQuality },
    impacts,
    meta: {
      model: MODEL,
      promptVersion: PROMPT_VERSION,
      tableVersion: TABLE_VERSION,
      scoredAt: new Date().toISOString(),
      inputTokens: res.usage?.input_tokens,
      outputTokens: res.usage?.output_tokens,
    },
  };
}

/* ---------- map to Prisma MarketImpacts rows (see README for columns) ---------- */
export function toMarketImpactRows(scored: ScoredArticle) {
  return scored.impacts.map((i) => ({
    articleId: scored.articleId,
    marketId: i.marketId,
    direction: i.direction,
    confidenceScore: i.confidenceScore,
    relevanceScore: i.relevanceScore,
    impactMagnitude: i.impactMagnitude,
    expectedMarketAdjustmentLow: i.expectedAdjustmentLow,
    expectedMarketAdjustmentHigh: i.expectedAdjustmentHigh,
    reasoning: i.reasoning,
    // derived / provenance — add these columns:
    credibility: scored.credibility,
    signalScore: i.signalScore,
    modelVersion: scored.meta.model,
    promptVersion: scored.meta.promptVersion,
    tableVersion: scored.meta.tableVersion,
    scoredAt: scored.meta.scoredAt,
  }));
}
