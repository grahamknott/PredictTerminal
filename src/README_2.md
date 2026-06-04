# Ingestion pipeline

Decides which news is real and worth processing — and scores each story only once. This is the "accuracy of news" layer; impact numbers are tuned separately by the calibration job.

```
fetch feeds (RSS + Google News + user feeds)
  -> normalize (canonical URL, strip HTML, hash)
  -> drop already-seen (persisted dedupKeys)
  -> exact dedup (same url/guid/content)
  -> cluster near-dups into one event per story
  -> credibility gate  ← keeps real news, drops uncorroborated junk
  -> one representative per kept cluster + its corroborating outlets -> scorer
```

## Files
- `types.ts` — `FeedSource` → `RawFeedItem` → `NormalizedArticle` → `ArticleCluster`; `DEFAULT_INGEST_CONFIG`.
- `feeds.ts` — RSS/Google News fetch+parse, `DEFAULT_FEEDS`, Google News URL builder.
- `normalize.ts` — canonical URL, HTML strip, hashing, title tokens, Jaccard.
- `dedup.ts` — exact dedup + greedy near-dup clustering.
- `pipeline.ts` — `runIngestPipeline()`: the run, including the credibility gate.
- `runIngest.ts` — cron entrypoint; scores one representative per cluster.

## The credibility gate (the important part)
A cluster is kept if **either**:
- its best source clears `keepFloor` (default 55) — a single credible report passes; **or**
- `corroborationKeep` (default 2) independent outlets carry it — a story confirmed across mid-tier outlets passes.

A lone item below `hardFloor` (default 25) is dropped outright. Net effect: credible single sources and well-corroborated stories get through; uncorroborated low-trust rumors don't. Tune the floors in `DEFAULT_INGEST_CONFIG`.

## Why this is also the efficient path
- **Clustering ⇒ one model call per story**, not per syndicated copy. This is the biggest cost lever.
- **Seen-key skip** never re-ingests the same URL.
- **Gate before scoring** means the model never burns tokens on junk.
- Clustering produces the **corroboration** list passed into the scorer's credibility fuse for free.

## Setup
```bash
npm i rss-parser
npx tsx lib/ingest/runIngest.ts
```
Wire `loadSeenKeys` / `loadUserFeeds` / persistence to Prisma (stubs in `runIngest.ts`).

## Known gaps / honest notes
- **Candidate-market matching is stubbed.** `getCandidateMarkets()` returns `[]` — until the entity/knowledge-graph linker exists, nothing gets scored. That's the next backend piece, and it's what connects an article to "Drake London 1000 yards" etc.
- **Feed bodies are short.** RSS usually gives a summary, not full text. The scorer works off that, but fetching full article text (readability extraction) would improve sourcing assessment — at the cost of latency and politeness/legal care per site.
- **Google News links are redirects** and the outlet name comes from the title suffix / `source` tag; resolving to the true publisher URL is approximate.
- **Near-dup clustering is title-Jaccard** within a time+topic window — fast and decent, but it will occasionally merge or split wrong. If precision matters later, upgrade to embedding similarity or SimHash on body text.
- This filters for credibility and corroboration, **not truth** — it can't detect a well-sourced-looking fabrication. It reduces junk; it doesn't certify facts.
