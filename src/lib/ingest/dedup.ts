import type { NormalizedArticle, ArticleCluster, IngestConfig } from "./types";
import { jaccard } from "./normalize";
import { getSourcePrior } from "@/lib/scoring/sourceCredibility";

/* ------------------------------------------------------------------ *
 * dedup.ts
 *  - exact dedup: same canonical url / guid / content hash
 *  - near-dup clustering: same story across outlets -> one event
 * Clustering is what lets us (a) score each story once (efficiency) and
 * (b) count INDEPENDENT outlets for corroboration (news accuracy).
 * ------------------------------------------------------------------ */

/** Keep the earliest article per dedupKey. */
export function dedupExact(articles: NormalizedArticle[]): NormalizedArticle[] {
  const byKey = new Map<string, NormalizedArticle>();
  for (const a of articles) {
    const prev = byKey.get(a.dedupKey);
    if (!prev || a.publishedAt < prev.publishedAt) byKey.set(a.dedupKey, a);
  }
  return [...byKey.values()];
}

const HOUR = 3_600_000;

/** Greedy single-linkage clustering within a time + topic window. */
export function clusterArticles(articles: NormalizedArticle[], cfg: IngestConfig): ArticleCluster[] {
  const sorted = [...articles].sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));
  const clusters: (ArticleCluster & { _members: NormalizedArticle[] })[] = [];

  for (const a of sorted) {
    const aTime = Date.parse(a.publishedAt);
    let target = null as (typeof clusters)[number] | null;

    for (const c of clusters) {
      if (c.topic !== a.topic) continue;
      if (aTime - Date.parse(c.firstSeen) > cfg.windowHours * HOUR) continue;
      // compare to the most similar existing member
      let best = 0;
      for (const m of c._members) best = Math.max(best, jaccard(a._tokens, m._tokens));
      if (best >= cfg.simThreshold) { target = c; break; }
    }

    if (target) {
      target._members.push(a);
    } else {
      clusters.push({
        id: a.id,
        articleIds: [],
        representativeId: a.id,
        sources: [],
        topic: a.topic,
        firstSeen: a.publishedAt,
        maxSourcePrior: 0,
        distinctSourceCount: 0,
        _members: [a],
      });
    }
  }

  // finalize: pick representative (highest source prior, then earliest)
  return clusters.map((c) => {
    const members = c._members;
    const ranked = [...members].sort((x, y) => {
      const px = getSourcePrior({ source: x.source, topic: x.topic, author: x.author });
      const py = getSourcePrior({ source: y.source, topic: y.topic, author: y.author });
      if (py !== px) return py - px;
      return x.publishedAt.localeCompare(y.publishedAt);
    });
    const rep = ranked[0];
    const sources = [...new Set(members.map((m) => m.source))];
    const maxSourcePrior = Math.max(
      ...members.map((m) => getSourcePrior({ source: m.source, topic: m.topic, author: m.author }))
    );
    return {
      id: c.id,
      articleIds: members.map((m) => m.id),
      representativeId: rep.id,
      sources,
      topic: c.topic,
      firstSeen: c.firstSeen,
      maxSourcePrior,
      distinctSourceCount: sources.length,
    };
  });
}
