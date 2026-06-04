import type { Topic } from "@/lib/scoring/schema";

/* ------------------------------------------------------------------ *
 * types.ts — ingestion shapes.
 * RawFeedItem -> NormalizedArticle -> ArticleCluster (one event) -> score
 * ------------------------------------------------------------------ */

export type FeedKind = "rss" | "googlenews" | "user";

export type FeedSource = {
  id: string;
  kind: FeedKind;
  topic: Topic;
  /** RSS/user: the feed URL. googlenews: leave url empty and set `query`. */
  url?: string;
  query?: string;
  /** Override source name (else derived from the item / feed). */
  sourceName?: string;
};

export type RawFeedItem = {
  feedId: string;
  topic: Topic;
  title: string;
  link: string;
  guid?: string;
  pubDate?: string;
  summary?: string;
  content?: string;
  author?: string;
  sourceName?: string; // some feeds (Google News) carry the outlet here
};

export type NormalizedArticle = {
  id: string;          // stable hash
  title: string;
  url: string;         // canonical (tracking params stripped)
  source: string;
  author?: string | null;
  topic: Topic;
  publishedAt: string; // ISO
  summary: string;
  body: string;
  contentHash: string;
  dedupKey: string;    // canonical url | guid | contentHash
  /** lowercased, stopword-stripped title tokens — used for near-dup clustering */
  _tokens: Set<string>;
};

export type ArticleCluster = {
  id: string;
  articleIds: string[];
  representativeId: string; // most credible + earliest
  sources: string[];        // distinct outlets in the cluster
  topic: Topic;
  firstSeen: string;        // ISO
  maxSourcePrior: number;   // 0-100
  distinctSourceCount: number;
};

export type IngestResult = {
  /** one representative article per kept cluster, with its corroborating sources */
  scoreworthy: {
    article: NormalizedArticle;
    corroboration: { source: string; topic: Topic; author?: string | null }[];
    cluster: ArticleCluster;
  }[];
  clusters: ArticleCluster[];
  stats: {
    fetched: number;
    afterExactDedup: number;
    clusters: number;
    keptClusters: number;
    droppedLowCredibility: number;
    skippedAlreadySeen: number;
  };
};

export type IngestConfig = {
  /** near-dup title similarity (Jaccard) to merge into the same event */
  simThreshold: number;
  /** only cluster articles within this many hours of each other */
  windowHours: number;
  /** keep a cluster if its best source >= this OR it's corroborated */
  keepFloor: number;
  /** ...or kept anyway if this many independent outlets carry it */
  corroborationKeep: number;
  /** hard floor: single-source clusters below this are always dropped */
  hardFloor: number;
};

export const DEFAULT_INGEST_CONFIG: IngestConfig = {
  simThreshold: 0.55,
  windowHours: 48,
  keepFloor: 35,
  corroborationKeep: 2,
  hardFloor: 15,
};
