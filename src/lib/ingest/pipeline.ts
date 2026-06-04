import type { FeedSource, IngestConfig, IngestResult, NormalizedArticle } from "./types";
import { DEFAULT_INGEST_CONFIG } from "./types";
import { fetchAll } from "./feeds";
import { normalizeItem } from "./normalize";
import { dedupExact, clusterArticles } from "./dedup";

/* ------------------------------------------------------------------ *
 * pipeline.ts — the ingestion run.
 *
 *   fetch feeds
 *   -> normalize
 *   -> drop already-seen (persisted dedupKeys)
 *   -> exact dedup
 *   -> cluster near-dups into events
 *   -> credibility gate (THIS is the "is the news real" filter)
 *   -> emit one representative per kept cluster, + corroboration list
 *
 * Gate logic: keep a cluster if its best source clears `keepFloor`, OR if
 * `corroborationKeep`+ independent outlets carry it. Lone items below
 * `hardFloor` are dropped outright. So a single credible report passes, a
 * story confirmed by several mid-tier outlets passes, and an uncorroborated
 * low-trust rumor does not.
 * ------------------------------------------------------------------ */

export async function runIngestPipeline(
  sources: FeedSource[],
  opts?: { seenKeys?: Set<string>; config?: Partial<IngestConfig> }
): Promise<IngestResult> {
  const cfg: IngestConfig = { ...DEFAULT_INGEST_CONFIG, ...(opts?.config ?? {}) };
  const seen = opts?.seenKeys ?? new Set<string>();

  const raw = await fetchAll(sources);

  const normalized = raw
    .map(normalizeItem)
    .filter((a): a is NormalizedArticle => a !== null);

  const fresh = normalized.filter((a) => !seen.has(a.dedupKey));
  const skippedAlreadySeen = normalized.length - fresh.length;

  const deduped = dedupExact(fresh);
  const byId = new Map(deduped.map((a) => [a.id, a]));

  const clusters = clusterArticles(deduped, cfg);

  let droppedLowCredibility = 0;
  const scoreworthy: IngestResult["scoreworthy"] = [];

  for (const c of clusters) {
    const corroborated = c.distinctSourceCount >= cfg.corroborationKeep;
    const credibleSource = c.maxSourcePrior >= cfg.keepFloor;
    const junk = c.maxSourcePrior < cfg.hardFloor && !corroborated;

    if (junk || (!credibleSource && !corroborated)) {
      droppedLowCredibility++;
      continue;
    }

    const rep = byId.get(c.representativeId);
    if (!rep) continue;

    // corroboration = the OTHER outlets in the cluster (computeCorroboration de-dupes by source)
    const corroboration = c.sources
      .filter((s) => s !== rep.source)
      .map((s) => ({ source: s, topic: c.topic, author: null as string | null }));

    scoreworthy.push({ article: rep, corroboration, cluster: c });
  }

  return {
    scoreworthy,
    clusters,
    stats: {
      fetched: raw.length,
      afterExactDedup: deduped.length,
      clusters: clusters.length,
      keptClusters: scoreworthy.length,
      droppedLowCredibility,
      skippedAlreadySeen,
    },
  };
}
