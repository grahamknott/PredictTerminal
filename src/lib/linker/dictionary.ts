import type { PrismaClient } from "@prisma/client";
import type { EntityType } from "./extract";
import { normalizeName } from "./extract";

/* ------------------------------------------------------------------ *
 * dictionary.ts — a small seed of known aliases + relations.
 *
 * This is a bootstrap, not a complete ontology. Aliases improve recall
 * and fix entity TYPES (e.g. "btc" -> asset). Relations let an article
 * about one entity reach markets about a related one (Drake London ->
 * Atlanta Falcons -> playoff markets). Grow it over time, or generate it.
 * ------------------------------------------------------------------ */

export const ALIASES: Record<string, { canonical: string; type: EntityType }> = {
  "falcons": { canonical: "Atlanta Falcons", type: "team" },
  "atlanta falcons": { canonical: "Atlanta Falcons", type: "team" },
  "drake london": { canonical: "Drake London", type: "person" },
  "michael penix": { canonical: "Michael Penix Jr", type: "person" },
  "michael penix jr": { canonical: "Michael Penix Jr", type: "person" },
  "penix": { canonical: "Michael Penix Jr", type: "person" },
  "jamarr chase": { canonical: "Ja'Marr Chase", type: "person" },
  "ja'marr chase": { canonical: "Ja'Marr Chase", type: "person" },
  "nfc south": { canonical: "NFC South", type: "league" },
  "nfl": { canonical: "NFL", type: "league" },
  "bitcoin": { canonical: "Bitcoin", type: "asset" },
  "btc": { canonical: "Bitcoin", type: "asset" },
  "ethereum": { canonical: "Ethereum", type: "asset" },
  "eth": { canonical: "Ethereum", type: "asset" },
  "the fed": { canonical: "Federal Reserve", type: "organization" },
  "federal reserve": { canonical: "Federal Reserve", type: "organization" },
  "fed": { canonical: "Federal Reserve", type: "organization" },
  "congress": { canonical: "US Congress", type: "organization" },
};

export const KNOWN_RELATIONS: { from: string; to: string; relation: string }[] = [
  { from: "Drake London", to: "Atlanta Falcons", relation: "plays_for" },
  { from: "Michael Penix Jr", to: "Atlanta Falcons", relation: "plays_for" },
  { from: "Atlanta Falcons", to: "NFC South", relation: "member_of" },
  { from: "NFC South", to: "NFL", relation: "part_of" },
];

/** Bootstrap the graph: upsert seed entities + relations. Run once. */
export async function seedKnowledgeGraph(prisma: PrismaClient) {
  // entities from aliases (canonical only)
  const seen = new Set<string>();
  for (const { canonical, type } of Object.values(ALIASES)) {
    const norm = normalizeName(canonical);
    if (seen.has(norm)) continue;
    seen.add(norm);
    await prisma.entity.upsert({
      where: { type_normalizedName: { type, normalizedName: norm } },
      update: {},
      create: { type, name: canonical, normalizedName: norm },
    });
  }

  // relations
  for (const r of KNOWN_RELATIONS) {
    const from = await findEntity(prisma, r.from);
    const to = await findEntity(prisma, r.to);
    if (!from || !to) continue;
    await prisma.entityRelation.upsert({
      where: { fromEntityId_toEntityId_relation: { fromEntityId: from.id, toEntityId: to.id, relation: r.relation } },
      update: {},
      create: { fromEntityId: from.id, toEntityId: to.id, relation: r.relation },
    });
  }
  console.log("seeded knowledge graph");
}

async function findEntity(prisma: PrismaClient, name: string) {
  return prisma.entity.findFirst({ where: { normalizedName: normalizeName(name) } });
}
