import { prisma } from "@/lib/prisma";
import type { ArticleDetailDTO, DirectionDTO } from "@/types/dto";
import { relTime, splitParagraphs } from "@/lib/format";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/* GET /api/articles/:id — reading pane + per-market impact */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await prisma.article.findUnique({
    where: { id },
    include: { impacts: { include: { market: true }, orderBy: { signalScore: "desc" } } },
  });
  if (!a) return Response.json({ error: "not found" }, { status: 404 });

  const data: ArticleDetailDTO = {
    id: a.id,
    topic: a.topic,
    source: a.source,
    author: a.author,
    credibility: Math.round(a.credibility ?? 0),
    time: relTime(a.publishedAt),
    headline: a.title,
    preview: a.summary ?? "",
    body: splitParagraphs(a.body ?? a.summary),
    url: a.url,
    impacts: a.impacts.map((i) => ({
      marketId: i.marketId,
      platform: i.market.platform,
      title: i.market.title,
      currentProbability: i.market.currentProbability,
      direction: i.direction as DirectionDTO,
      confidence: i.confidenceScore,
      relevance: i.relevanceScore,
      impact: i.impactMagnitude,
      gap: [i.expectedMarketAdjustmentLow, i.expectedMarketAdjustmentHigh],
      reasoning: i.reasoning,
    })),
  };

  return Response.json(data);
}
