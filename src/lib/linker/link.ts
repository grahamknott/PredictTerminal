import type { PrismaClient } from "@prisma/client";
import { extractEntities, normalizeName, type EntityType } from "./extract";
import type { CandidateMarket } from "@/lib/scoring/prompt";

/* ------------------------------------------------------------------ *
 * link.ts — the stub from runIngest.ts, for real.
 *
 *   article text -> entities -> markets sharing those entities
 *                   (+ one hop through EntityRelation) -> ranked, capped
 *
 * Capping to `budget` is the cost lever: it bounds how many markets go
 * into the single scoring call per article. No LLM here.
 * ------------------------------------------------------------------ */

const TYPE_WEIGHT: Record<EntityType, number> = {
  person: 3, team: 3, asset: 3, organization: 2, policy: 2, league: 1.5, other: 1,
};

export async function getCandidateMarkets(
  prisma: PrismaClient,
  article: { id: string; title: string; body?: string | null; summary?: string | null; topic: string },
  opts?: { budget?: number; relationBonus?: number; persistLinks?: boolean }
): Promise<CandidateMarket[]> {
  const budget = opts?.budget ?? 8;
  const relationWeight = opts?.relationBonus ?? 0.5;
  const text = `${article.title} ${article.body ?? article.summary ?? ""}`.slice(0, 4000);

  const ents = extractEntities(text);
  if (!ents.length) return [];

  // upsert article entities + (best-effort) ArticleEntity links
  const entityIds: string[] = [];
  const weightByEntity = new Map<string, number>();
  for (const e of ents) {
    const entity = await prisma.entity.upsert({
      where: { type_normalizedName: { type: e.type, normalizedName: e.normalizedName } },
      update: {},
      create: { type: e.type, name: e.name, normalizedName: e.normalizedName },
    });
    entityIds.push(entity.id);
    weightByEntity.set(entity.id, TYPE_WEIGHT[e.type]);
    if (opts?.persistLinks !== false) {
      try {
        await prisma.articleEntity.upsert({
          where: { articleId_entityId: { articleId: article.id, entityId: entity.id } },
          update: {},
          create: { articleId: article.id, entityId: entity.id },
        });
      } catch { /* Article row may not exist yet; linkage is non-critical */ }
    }
  }

  // one-hop expansion through known relations (related entities count, discounted)
  const relations = await prisma.entityRelation.findMany({
    where: { OR: [{ fromEntityId: { in: entityIds } }, { toEntityId: { in: entityIds } }] },
  });
  for (const r of relations) {
    const seedId = entityIds.includes(r.fromEntityId) ? r.fromEntityId : r.toEntityId;
    const otherId = seedId === r.fromEntityId ? r.toEntityId : r.fromEntityId;
    if (!weightByEntity.has(otherId)) weightByEntity.set(otherId, (weightByEntity.get(seedId) ?? 1) * relationWeight);
  }

  const matchEntityIds = [...weightByEntity.keys()];

  // inverse-frequency: an entity tied to many markets is less discriminative
  const counts = await prisma.marketEntity.groupBy({ by: ["entityId"], where: { entityId: { in: matchEntityIds } }, _count: { entityId: true } });
  const idf = new Map<string, number>();
  for (const c of counts) idf.set(c.entityId, 1 / Math.log2(2 + c._count.entityId));

  // markets sharing any matched entity (open only)
  const links = await prisma.marketEntity.findMany({
    where: { entityId: { in: matchEntityIds }, market: { status: "open" } },
    include: { market: true },
  });

  // score per market
  const scored = new Map<string, { market: any; score: number }>();
  for (const l of links) {
    const w = (weightByEntity.get(l.entityId) ?? 1) * (idf.get(l.entityId) ?? 1);
    const cur = scored.get(l.marketId);
    if (cur) cur.score += w;
    else scored.set(l.marketId, { market: l.market, score: w });
  }

  return [...scored.values()]
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      // tie-break: same-topic first
      const at = a.market.topic === article.topic ? 1 : 0;
      const bt = b.market.topic === article.topic ? 1 : 0;
      return bt - at;
    })
    .slice(0, budget)
    .map(({ market }) => ({
      id: market.id,
      platform: market.platform,
      title: market.title,
      currentProbability: market.currentProbability,
      topic: market.topic,
      description: market.description,
    }));
}
