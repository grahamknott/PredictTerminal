import { prisma } from "@/lib/prisma";
import type { FeedItemDTO, DirectionDTO } from "@/types/dto";
import { relTime } from "@/lib/format";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/* GET /api/feed?limit=60 — recent scored articles, one card each, with their
 * impacted markets. Client groups by topic. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const limit = Number(url.searchParams.get("limit") ?? 60);

  // recent impacts, grouped by article
  const impacts = await prisma.marketImpact.findMany({
    orderBy: { scoredAt: "desc" },
    take: limit * 4,
    include: { article: true, market: true },
  });

  const byArticle = new Map<string, typeof impacts>();
  for (const i of impacts) {
    if (!byArticle.has(i.articleId)) byArticle.set(i.articleId, []);
    byArticle.get(i.articleId)!.push(i);
  }

  const rows: { sortKey: number; item: FeedItemDTO }[] = [];
  for (const group of byArticle.values()) {
    const primary = group.reduce((a, b) => (b.signalScore > a.signalScore ? b : a));
    const a = primary.article;
    rows.push({
      sortKey: primary.scoredAt.getTime(),
      item: {
        articleId: a.id,
        topic: a.topic,
        source: a.source,
        credibility: Math.round(a.credibility ?? 0),
        time: relTime(primary.scoredAt),
        headline: a.title,
        direction: primary.direction as DirectionDTO,
        confidence: primary.confidenceScore,
        relevance: primary.relevanceScore,
        impact: primary.impactMagnitude,
        gap: [primary.expectedMarketAdjustmentLow, primary.expectedMarketAdjustmentHigh],
        impacts: group.map((i) => ({
          id: i.marketId,
          title: i.market.title,
          currentProbability: i.market.currentProbability,
          lastChange: i.market.lastChange,
        })),
      },
    });
  }

  rows.sort((x, y) => y.sortKey - x.sortKey);
  return Response.json(rows.slice(0, limit).map((r) => r.item));
}
