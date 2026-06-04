# Worker — the refresh cycle

Runs the whole pipeline in order, on a schedule. This is the engine that keeps the terminal full of fresh data.

```
runCycle(prisma):
  1. poll markets        Polymarket + Kalshi -> Market (+ price snapshots)
  2. index new markets   entity links for markets not yet indexed (incremental)
  3. ingest news         feeds -> dedup -> credibility gate -> representatives
  4. link + score        candidate markets -> Claude -> Article + MarketImpact rows
```

## Files
- `cycle.ts` — `runCycle(prisma, config)`: the full sequence, with stage isolation and the real DB writes.
- `run.ts` — entrypoint (one-shot or `--loop`).

## Prerequisites (one-time)
1. Database is migrated and seeded (`prisma migrate dev`, `prisma db seed`).
2. Knowledge graph is bootstrapped once:
   ```ts
   import { seedKnowledgeGraph } from "@/lib/linker/dictionary";
   await seedKnowledgeGraph(prisma);
   ```
3. `ANTHROPIC_API_KEY` is set (stage 4 calls Claude).

## Run
```bash
# one cycle
npx tsx src/lib/worker/run.ts

# keep it fresh every 5 minutes
npx tsx src/lib/worker/run.ts --loop --every=300
```
On Vercel: a Cron Job hitting an API route that calls `runCycle(prisma)`.

## Verify it worked
After one cycle, open `npx prisma studio` and check:
- **Market** — populated, with rows in **MarketPriceSnapshot**.
- **Entity / MarketEntity** — markets linked to entities.
- **Article** — ingested stories; the scored ones have `credibility` + `scoredAt` set.
- **MarketImpact** — scored impacts with `signalScore` and `priceAtScore`.

The console prints a summary per cycle:
```
[cycle] { polled, indexed, ingested, scored, impacts, errors }
```
Then `npm run dev` + the wired UI should show real markets and feed items.

## Cost control
`maxScores` (default 25) caps Claude calls per cycle — that's your spend ceiling per run. The dedup/credibility gate already trims how many articles reach scoring, and the linker caps markets-per-call, so cost ≈ `min(score-worthy articles, maxScores)` calls of bounded size. Lower `maxScores` or lengthen `--every` to spend less.

## Notes / limits
- **First cycle is slow-ish**: it indexes every open market once. Later cycles only index new ones.
- **Stages are isolated** — if Kalshi rate-limits or a feed is down, the rest of the cycle still runs; check `errors` in the summary.
- **Articles with no candidate markets** are still stored (so they're not re-ingested) but stay unscored and won't appear in the feed.
- **No locking**: don't run two loops at once against the same DB, or you'll double-ingest within a cycle window.
- Clusters aren't persisted as rows in this MVP — corroboration is computed and passed into scoring, which is what matters; add `ArticleCluster` writes later if you want the grouping stored.
