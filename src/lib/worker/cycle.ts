import type { PrismaClient } from "@prisma/client";
import { pollMarkets } from "@/lib/markets/poll";
import { indexMarketEntities } from "@/lib/linker/index";
import { getCandidateMarkets } from "@/lib/linker/link";
import { runIngestPipeline } from "@/lib/ingest/pipeline";
import { DEFAULT_FEEDS } from "@/lib/ingest/feeds";
import type { FeedSource } from "@/lib/ingest/types";
import { scoreArticle } from "@/lib/scoring/scoreArticle";

/* ------------------------------------------------------------------ *
 * cycle.ts — one full refresh of the system, in order:
 *   1. poll markets        (Polymarket + Kalshi -> Market)
 *   2. index new markets   (entity links, incremental)
 *   3. ingest news         (feeds -> dedup -> gate -> representatives)
 *   4. link + score        (candidate markets -> Claude -> MarketImpact)
 *
 * Stages are isolated: a failure in one is logged and the cycle continues.
 * `maxScores` caps Claude calls per cycle so cost stays predictable.
 * ------------------------------------------------------------------ */

export type CycleConfig = { maxScores: number };
export const DEFAULT_CYCLE: CycleConfig = { maxScores: 25 };

export async function runCycle(prisma: PrismaClient, config: CycleConfig = DEFAULT_CYCLE) {
  const stats = { polled: 0, indexed: 0, ingested: 0, scored: 0, impacts: 0, errors: 0 };

  // 1. markets
  try {
    const p = await pollMarkets(prisma, { minProbability: 1 });
    stats.polled = p.upserted;
  } catch (e) { stats.errors++; console.error("[poll] failed:", e); }

  // 2. index markets that don't have entity links yet (incremental, cheap)
  try {
    const unindexed = await prisma.market.findMany({
      where: { status: "open", entityLinks: { none: {} } },
      select: { id: true, title: true, description: true },
      take: 1000,
    });
    for (const m of unindexed) { await indexMarketEntities(prisma, m); stats.indexed++; }
  } catch (e) { stats.errors++; console.error("[index] failed:", e); }

  // 3. ingest
  let scoreworthy: Awaited<ReturnType<typeof runIngestPipeline>>["scoreworthy"] = [];
  try {
    const sources = await loadFeeds(prisma);
    const seenKeys = await loadSeenKeys(prisma);
    const result = await runIngestPipeline(sources, { seenKeys });
    scoreworthy = result.scoreworthy;
    stats.ingested = result.stats.keptClusters;
    console.log("[ingest]", result.stats);
  } catch (e) { stats.errors++; console.error("[ingest] failed:", e); }

  // 4. persist article -> link -> score -> persist impacts (capped)
  for (const { article, corroboration } of scoreworthy.slice(0, config.maxScores)) {
    try {
      // store the article first (also marks it "seen" for next cycle)
      await prisma.article.upsert({
        where: { id: article.id },
        update: {},
        create: {
          id: article.id,
          title: article.title,
          source: article.source,
          author: article.author ?? null,
          url: article.url,
          publishedAt: new Date(article.publishedAt),
          summary: article.summary || null,
          body: article.body || null,
          topic: article.topic as any,
          dedupKey: article.dedupKey,
          contentHash: article.contentHash,
        },
      });

      // candidate markets (this also persists ArticleEntity links)
      const candidates = await getCandidateMarkets(prisma, {
        id: article.id, title: article.title, body: article.body, summary: article.summary, topic: article.topic,
      });
      if (!candidates.length) continue; // ingested + seen, just nothing to score against

      // score
      const scored = await scoreArticle(
        { id: article.id, source: article.source, author: article.author, publishedAt: article.publishedAt, title: article.title, body: article.body || article.summary },
        candidates,
        { corroboration }
      );
      stats.scored++;

      // write sourcing + credibility back onto the article
      await prisma.article.update({
        where: { id: article.id },
        data: {
          attributionType: scored.sourcing.attributionType as any,
          certainty: scored.sourcing.certainty as any,
          distinctSourceCount: scored.sourcing.distinctSourceCount,
          sourcingEvidence: scored.sourcing.evidence,
          sourcingQuality: scored.sourcing.sourcingQuality,
          sourcePrior: scored.credibilityBreakdown.sourcePrior,
          corroboration: scored.credibilityBreakdown.corroboration,
          credibility: scored.credibility,
          scoredAt: new Date(scored.meta.scoredAt),
          modelVersion: scored.meta.model,
          promptVersion: scored.meta.promptVersion,
          tableVersion: scored.meta.tableVersion,
        },
      });

      // write impacts (snapshot the market price at scoring time for calibration)
      const priceMap = new Map(candidates.map((c) => [c.id, c.currentProbability]));
      const rows = scored.impacts.map((i) => ({
        articleId: article.id,
        marketId: i.marketId,
        direction: i.direction as any,
        confidenceScore: i.confidenceScore,
        relevanceScore: i.relevanceScore,
        impactMagnitude: i.impactMagnitude,
        expectedMarketAdjustmentLow: i.expectedAdjustmentLow,
        expectedMarketAdjustmentHigh: i.expectedAdjustmentHigh,
        reasoning: i.reasoning,
        credibility: scored.credibility,
        signalScore: i.signalScore,
        modelVersion: scored.meta.model,
        promptVersion: scored.meta.promptVersion,
        tableVersion: scored.meta.tableVersion,
        scoredAt: new Date(scored.meta.scoredAt),
        priceAtScore: priceMap.get(i.marketId) ?? null,
      }));
      const res = await prisma.marketImpact.createMany({ data: rows, skipDuplicates: true });
      stats.impacts += res.count;
    } catch (e) {
      stats.errors++;
      console.error(`[score] failed for ${article.source} "${article.title.slice(0, 50)}"`, e);
    }
  }

  console.log("[cycle]", stats);
  return stats;
}

/* ---- DB helpers ---- */

async function loadFeeds(prisma: PrismaClient): Promise<FeedSource[]> {
  const rows = await prisma.feedSource.findMany({ where: { enabled: true } });
  if (!rows.length) return DEFAULT_FEEDS;
  return rows.map((r) => ({
    id: r.id, kind: r.kind as any, topic: r.topic as any,
    url: r.url ?? undefined, query: r.query ?? undefined, sourceName: r.sourceName ?? undefined,
  }));
}

async function loadSeenKeys(prisma: PrismaClient): Promise<Set<string>> {
  const rows = await prisma.article.findMany({ select: { dedupKey: true }, take: 50000 });
  return new Set(rows.map((r) => r.dedupKey));
}
