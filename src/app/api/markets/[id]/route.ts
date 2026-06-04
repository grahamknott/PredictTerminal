import { prisma } from "@/lib/prisma";
import type { MarketDetailDTO, TimelineItemDTO, DirectionDTO } from "@/types/dto";
import { relTime, impliedRange, toImplied, impactPart } from "@/lib/format";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/* GET /api/markets/:id — full detail for the right-hand panel */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const market = await prisma.market.findUnique({
    where: { id },
    include: {
      priceHistory: { orderBy: { at: "asc" }, take: 800 }, // client windows this
      impacts: { include: { article: true }, orderBy: { scoredAt: "desc" }, take: 50 },
    },
  });
  if (!market) return Response.json({ error: "not found" }, { status: 404 });

  const signal = { bullish: 0, bearish: 0, neutral: 0 };
  for (const i of market.impacts) signal[i.direction as DirectionDTO]++;

  const gap = impliedRange(market.impacts);

  const timeline: TimelineItemDTO[] = market.impacts.map((i) => ({
    articleId: i.articleId,
    headline: i.article.title,
    source: i.article.source,
    time: relTime(i.scoredAt),
    scoredAt: i.scoredAt.toISOString(),
    direction: i.direction as DirectionDTO,
    signalScore: i.signalScore,
    credibility: Math.round(i.credibility),
    breakdown: {
      cred: Math.round(i.credibility),
      impact: Math.round(impactPart(i.impactMagnitude)),
      confidence: i.confidenceScore,
      relevance: i.relevanceScore,
    },
    reasoning: i.reasoning,
  }));

  const data: MarketDetailDTO = {
    id: market.id,
    platform: market.platform,
    topic: market.topic,
    title: market.title,
    currentProbability: market.currentProbability,
    lastChange: market.lastChange,
    sparkline: market.priceHistory.slice(-24).map((p) => p.probability),
    priceHistory: market.priceHistory.map((p) => ({ t: p.at.toISOString(), v: p.probability })),
    signal,
    gap,
    impliedRange: toImplied(market.currentProbability, gap),
    timeline,
  };

  return Response.json(data);
}
