# PredictTerminal — Complete Project Map

Everything from this conversation, in the exact layout a Next.js 15 app expects.


## File tree

```
predict-terminal/
│
├── .env                              ← copy from .env.example, fill in keys
├── docker-compose.yml                ← local Postgres
├── package.json                      ← created by create-next-app + deps below
├── tsconfig.json                     ← ensure "@/*": ["./src/*"] path alias
│
├── prisma/
│   ├── schema.prisma                 ← full database schema
│   └── seed.ts                       ← dev user + starter feeds
│
└── src/
    ├── types/
    │   └── dto.ts                    ← API response shapes (shared server + client)
    │
    ├── lib/
    │   ├── prisma.ts                 ← Prisma client singleton
    │   ├── format.ts                 ← relTime, windowSlice, impliedRange helpers
    │   ├── hooks.ts                  ← React fetch hooks (useMarkets, useFeed, etc.)
    │   │
    │   ├── scoring/
    │   │   ├── schema.ts             ← Zod + Anthropic tool input_schema
    │   │   ├── sourceCredibility.ts  ← source table, sourcing rubric, fuse, signal
    │   │   ├── prompt.ts             ← system prompt + message builder
    │   │   └── scoreArticle.ts       ← orchestration: call Claude, validate, fuse, return
    │   │
    │   ├── ingest/
    │   │   ├── types.ts              ← FeedSource, NormalizedArticle, ArticleCluster
    │   │   ├── feeds.ts              ← RSS + Google News fetch/parse
    │   │   ├── normalize.ts          ← canonical URL, HTML strip, hashing, Jaccard
    │   │   ├── dedup.ts              ← exact dedup + near-dup clustering
    │   │   └── pipeline.ts           ← runIngestPipeline (fetch → gate → representatives)
    │   │
    │   ├── markets/
    │   │   ├── shared.ts             ← NormalizedMarket type, topic classifier, fetchJson
    │   │   ├── polymarket.ts         ← Gamma API adapter (public, no auth)
    │   │   ├── kalshi.ts             ← Kalshi adapter (public reads, cursor pagination)
    │   │   └── poll.ts               ← pollMarkets: fetch both, upsert, snapshot prices
    │   │
    │   ├── linker/
    │   │   ├── extract.ts            ← heuristic entity extraction (no LLM)
    │   │   ├── dictionary.ts         ← alias seeds + known relations + seedKnowledgeGraph()
    │   │   ├── index.ts              ← indexMarketEntities / indexAllOpenMarkets
    │   │   └── link.ts              ← getCandidateMarkets (article → ranked markets)
    │   │
    │   ├── calibration/
    │   │   ├── types.ts
    │   │   ├── priceHistory.ts       ← Kalshi/Polymarket price-at-timestamp adapters
    │   │   ├── metrics.ts            ← hit rate, Brier, calibration, coverage
    │   │   ├── regression.ts         ← gradient-descent fitter
    │   │   ├── sourceReliability.ts  ← per-source empirical Bayes
    │   │   ├── runCalibration.ts     ← the backtest orchestrator
    │   │   └── runBacktest.ts        ← CLI entrypoint
    │   │
    │   └── worker/
    │       ├── cycle.ts              ← runCycle: poll → index → ingest → link → score → persist
    │       └── run.ts                ← CLI entrypoint (one-shot or --loop)
    │
    ├── components/
    │   └── PredictTerminal.tsx        ← rename from .jsx; wire hooks per the web README
    │
    └── app/
        ├── page.tsx                   ← (next step — renders PredictTerminal)
        ├── layout.tsx                 ← (auto-created by create-next-app)
        └── api/
            ├── score/
            │   └── route.ts           ← POST scoring endpoint (optional, from scoring/)
            ├── markets/
            │   ├── route.ts           ← GET watchlist
            │   └── [id]/
            │       └── route.ts       ← GET market detail + history + timeline
            ├── feed/
            │   └── route.ts           ← GET predict-mode impact feed
            └── articles/
                ├── route.ts           ← GET research list
                └── [id]/
                    └── route.ts       ← GET article detail + per-market impacts
```


## Files NOT in the tree (reference only)

The per-module `README.md` files and standalone runner scripts (`ingest/runIngest.ts`,
`markets/runPoll.ts`) are superseded by `worker/cycle.ts` for day-to-day use. Keep them
as reference docs alongside the modules if you want, but they don't need to be in `src/`.


## Setup sequence

### 1. Create the project
```bash
npx create-next-app@latest predict-terminal --typescript --tailwind --app --src-dir
cd predict-terminal
```

### 2. Install dependencies
```bash
npm install @anthropic-ai/sdk zod rss-parser prisma @prisma/client recharts lucide-react
npm install -D tsx
```

### 3. Drop in the files
Copy everything from the download folder into the tree above. Then fix imports:
all modules reference each other with relative paths like `../scoring/schema`.
With the `@/*` → `src/*` alias in `tsconfig.json` (create-next-app sets this up),
change those to `@/lib/scoring/schema`, `@/lib/linker/link`, etc.

### 4. Environment
```bash
cp .env.example .env
# fill in ANTHROPIC_API_KEY — the only key you need
# Polymarket + Kalshi reads are public (no credentials)
```

### 5. Database
```bash
docker compose up -d
npx prisma migrate dev --name init
npx prisma generate
```

### 6. Seed
Add to `package.json`:
```json
"prisma": { "seed": "tsx prisma/seed.ts" }
```
```bash
npx prisma db seed
```

### 7. Bootstrap the knowledge graph (one time)
Open `npx prisma studio` or run a one-off script:
```ts
import { prisma } from "@/lib/prisma";
import { seedKnowledgeGraph } from "@/lib/linker/dictionary";
await seedKnowledgeGraph(prisma);
```

### 8. Run the first cycle
```bash
npx tsx src/lib/worker/run.ts
```
Check the console summary, then `npx prisma studio` to confirm Market, Article,
and MarketImpact tables are populated.

### 9. Start the app
```bash
npm run dev
```

### 10. Suggested package.json scripts
```json
"scripts": {
  "dev": "next dev",
  "build": "next build",
  "db:seed": "tsx prisma/seed.ts",
  "cycle": "tsx src/lib/worker/run.ts",
  "cycle:loop": "tsx src/lib/worker/run.ts --loop --every=300",
  "backtest": "tsx src/lib/calibration/runBacktest.ts"
}
```


## Anthropic API cost (the only paid piece)

Polymarket, Kalshi, RSS feeds, Postgres, and all the matching/dedup/ranking logic are free.
The only thing that costs money is the Claude scoring call — one per article, not per market.

### Current pricing (per million tokens, as of May 2026)

| Model              | Input   | Output  | Best for                          |
|--------------------|---------|---------|-----------------------------------|
| Claude Haiku 4.5   | $1.00   | $5.00   | classification, extraction, speed |
| Claude Sonnet 4.6  | $3.00   | $15.00  | balanced quality + cost           |
| Claude Opus 4.6    | $5.00   | $25.00  | hardest reasoning                 |

### Budget recommendation: switch to Haiku

The scoring engine currently uses `claude-opus-4-8` (the model string in `scoreArticle.ts`).
For a personal project, **Haiku 4.5 handles structured classification and tool use well**
and costs 5x less than Opus. The prompt, schema, and tool all work identically — you change
one line:

```ts
// in src/lib/scoring/scoreArticle.ts
const MODEL = "claude-haiku-4-5-20251001";   // was "claude-opus-4-8"
```

If you find Haiku's reasoning too thin (e.g., hedging/certainty detection suffers), step up
to Sonnet 4.6 (`claude-sonnet-4-6`) — still 40% cheaper than Opus.

### Rough monthly estimate

A scoring call is roughly ~1,500 input tokens (system prompt + article + candidate markets)
and ~800 output tokens (the tool response). Per call:

| Model   | ~cost per call | 50 articles/day | 100 articles/day |
|---------|---------------|-----------------|------------------|
| Haiku   | ~$0.005       | ~$8/month       | ~$15/month       |
| Sonnet  | ~$0.017       | ~$25/month      | ~$50/month       |
| Opus    | ~$0.028       | ~$42/month      | ~$83/month       |

### Further cost levers

- **Prompt caching** — the system prompt + tool schema are identical every call (~500 tokens).
  Enable prompt caching and cached input drops by 90%, knocking another ~30% off. See
  docs.anthropic.com for the `cache_control` parameter.
- **maxScores** — the worker caps Claude calls per cycle (default 25). Lower it or lengthen
  the cycle interval to spend less.
- **Dedup + gate** — the ingestion pipeline already minimizes what reaches the scorer. The
  tighter your credibility gate floors, the fewer calls.
- **Batch API** — if near-real-time isn't critical, batch processing is 50% off across all
  models (responses come back within hours, not seconds).

### Bottom line

On Haiku with 50-100 articles/day: **roughly $8–15/month**. That's the full operating cost
of the intelligence engine for a personal project.
