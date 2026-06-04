import type { PrismaClient } from "@prisma/client";
import { extractEntities } from "./extract";

/* ------------------------------------------------------------------ *
 * index.ts — extract entities from market titles and link them
 * (Entity + MarketEntity). Run after the poller so markets are
 * searchable by entity. Cheap; no LLM.
 * ------------------------------------------------------------------ */

async function upsertEntity(prisma: PrismaClient, e: { name: string; normalizedName: string; type: any }) {
  return prisma.entity.upsert({
    where: { type_normalizedName: { type: e.type, normalizedName: e.normalizedName } },
    update: {},
    create: { type: e.type, name: e.name, normalizedName: e.normalizedName },
  });
}

export async function indexMarketEntities(prisma: PrismaClient, market: { id: string; title: string; description?: string | null }) {
  const ents = extractEntities(`${market.title} ${market.description ?? ""}`);
  for (const e of ents) {
    const entity = await upsertEntity(prisma, e);
    await prisma.marketEntity.upsert({
      where: { marketId_entityId: { marketId: market.id, entityId: entity.id } },
      update: {},
      create: { marketId: market.id, entityId: entity.id },
    });
  }
  return ents.length;
}

/** Index every open market. Call after a poll. */
export async function indexAllOpenMarkets(prisma: PrismaClient) {
  const markets = await prisma.market.findMany({ where: { status: "open" }, select: { id: true, title: true, description: true } });
  let linked = 0;
  for (const m of markets) linked += await indexMarketEntities(prisma, m);
  console.log(`indexed ${markets.length} markets, ${linked} entity links`);
}
