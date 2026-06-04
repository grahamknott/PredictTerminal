import { prisma } from "@/lib/prisma";
import type { ArticleListItemDTO, DirectionDTO } from "@/types/dto";
import { relTime } from "@/lib/format";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/* GET /api/articles?topic=NFL&limit=40 — research feed list */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const topic = url.searchParams.get("topic");
  const limit = Number(url.searchParams.get("limit") ?? 40);

  const articles = await prisma.article.findMany({
    where: { scoredAt: { not: null }, ...(topic && topic !== "ALL" ? { topic: topic as any } : {}) },
    orderBy: { publishedAt: "desc" },
    take: limit,
    include: { impacts: { include: { market: true }, orderBy: { signalScore: "desc" } } },
  });

  const data: ArticleListItemDTO[] = articles.map((a) => {
    const primary = a.impacts[0];
    return {
      id: a.id,
      topic: a.topic,
      source: a.source,
      credibility: Math.round(a.credibility ?? 0),
      time: relTime(a.publishedAt),
      headline: a.title,
      preview: a.summary ?? "",
      primaryDirection: (primary?.direction ?? "neutral") as DirectionDTO,
      impacts: a.impacts.slice(0, 4).map((i) => ({
        id: i.marketId,
        title: i.market.title,
        currentProbability: i.market.currentProbability,
        lastChange: i.market.lastChange,
      })),
    };
  });

  return Response.json(data);
}
