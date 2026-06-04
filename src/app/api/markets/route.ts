import { prisma } from "@/lib/prisma";
import type { MarketSummaryDTO } from "@/types/dto";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/* GET /api/markets?topic=NFL&limit=40 — watchlist */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const topic = url.searchParams.get("topic");
  const limit = Number(url.searchParams.get("limit") ?? 40);

  const markets = await prisma.market.findMany({
    where: { status: "open", ...(topic && topic !== "ALL" ? { topic: topic as any } : {}) },
    orderBy: { updatedAt: "desc" },
    take: limit,
    include: { priceHistory: { orderBy: { at: "asc" }, take: 24 } },
  });

  const data: MarketSummaryDTO[] = markets.map((m) => ({
    id: m.id,
    platform: m.platform,
    topic: m.topic,
    title: m.title,
    currentProbability: m.currentProbability,
    lastChange: m.lastChange,
    sparkline: m.priceHistory.map((p) => p.probability),
  }));

  return Response.json(data);
}
