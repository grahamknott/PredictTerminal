import type { PrismaClient } from "@prisma/client";
import type { NormalizedMarket } from "./shared";
import { fetchPolymarketMarkets } from "./polymarket";
import { fetchKalshiMarkets } from "./kalshi";

/* ------------------------------------------------------------------ *
 * poll.ts — pull both platforms, upsert into Market, snapshot price,
 * and recompute the 24h change for the watchlist.
 * ------------------------------------------------------------------ */

const DAY_MS = 86_400_000;

export type PollStats = {
  fetched: { polymarket: number; kalshi: number };
  upserted: number;
  errors: number;
};

export async function pollMarkets(
  prisma: PrismaClient,
  opts?: { minProbability?: number } // skip ~0% noise markets
): Promise<PollStats> {
  const minProb = opts?.minProbability ?? 0;

  const [pmRes, kalRes] = await Promise.allSettled([fetchPolymarketMarkets(), fetchKalshiMarkets()]);
  const pm = pmRes.status === "fulfilled" ? pmRes.value : [];
  const kal = kalRes.status === "fulfilled" ? kalRes.value : [];
  if (pmRes.status === "rejected") console.error("polymarket fetch failed:", pmRes.reason);
  if (kalRes.status === "rejected") console.error("kalshi fetch failed:", kalRes.reason);

  const all: NormalizedMarket[] = [...pm, ...kal].filter((m) => m.currentProbability >= minProb && m.title);

  let upserted = 0, errors = 0;
  const now = new Date();

  for (const m of all) {
    try {
      const market = await prisma.market.upsert({
        where: { platform_externalId: { platform: m.platform, externalId: m.externalId } },
        update: {
          title: m.title,
          description: m.description ?? undefined,
          currentProbability: m.currentProbability,
          marketUrl: m.marketUrl ?? undefined,
          status: m.status,
          topic: m.topic,
          clobTokenId: m.clobTokenId ?? undefined,
          seriesTicker: m.seriesTicker ?? undefined,
          ticker: m.ticker ?? undefined,
          closeTime: m.closeTime ? new Date(m.closeTime) : undefined,
        },
        create: {
          platform: m.platform,
          externalId: m.externalId,
          title: m.title,
          description: m.description ?? null,
          currentProbability: m.currentProbability,
          marketUrl: m.marketUrl ?? null,
          status: m.status,
          topic: m.topic,
          clobTokenId: m.clobTokenId ?? null,
          seriesTicker: m.seriesTicker ?? null,
          ticker: m.ticker ?? null,
          closeTime: m.closeTime ? new Date(m.closeTime) : null,
        },
      });

      // record a snapshot for history + calibration
      await prisma.marketPriceSnapshot.create({
        data: { marketId: market.id, probability: m.currentProbability, at: now },
      });

      // 24h change = current - the snapshot closest to ~24h ago
      const prior = await prisma.marketPriceSnapshot.findFirst({
        where: { marketId: market.id, at: { lte: new Date(now.getTime() - DAY_MS) } },
        orderBy: { at: "desc" },
      });
      if (prior) {
        await prisma.market.update({
          where: { id: market.id },
          data: { lastChange: Math.round((m.currentProbability - prior.probability) * 10) / 10 },
        });
      }

      upserted++;
    } catch (e) {
      errors++;
      console.error(`upsert failed for ${m.platform}:${m.externalId}`, e);
    }
  }

  return { fetched: { polymarket: pm.length, kalshi: kal.length }, upserted, errors };
}
