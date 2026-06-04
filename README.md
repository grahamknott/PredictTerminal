# PredictTerminal

A news intelligence terminal that tracks how breaking stories may affect prediction markets on [Polymarket](https://polymarket.com) and [Kalshi](https://kalshi.com). Articles are ingested from RSS feeds, scored by Claude for sourcing quality and directional market impact, and surfaced in a real-time research interface.

---

## What it does

- **Ingests** news from Google News RSS and direct outlet feeds (ESPN, NFL.com, CBS Sports, Pro Football Talk, CoinDesk, Reuters, Politico, and more)
- **Deduplicates and clusters** articles into events, filtering by source credibility
- **Scores** each article with Claude — attributing sources, assessing certainty, and estimating the directional impact on relevant prediction markets
- **Links** articles to open markets using entity extraction and a knowledge graph (no LLM required for matching)
- **Displays** everything in a terminal-style UI with two modes:
  - **Research** — browse scored articles by topic, read the full story, see which markets each article affects and by how much
  - **Predict** — monitor open markets, track the signal timeline of events for each market, and see the aggregated implied price adjustment from recent news

The only paid component is the Claude API call — one per article, not per market. Polymarket and Kalshi data are public reads.

---

## Stack

| Layer | Tech |
|---|---|
| Framework | Next.js 15 (App Router) |
| UI | React 19, Recharts, Lucide |
| Scoring | Anthropic Claude (Haiku / Sonnet / Opus) |
| Database | PostgreSQL via Prisma 6 |
| Markets | Polymarket Gamma API, Kalshi Trade API |
| Feeds | RSS Parser, Google News RSS |
| Runtime | Node.js, tsx |

---

## Getting started

### Prerequisites

- Node.js 18+
- Docker (for local Postgres)
- An [Anthropic API key](https://console.anthropic.com)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Open `.env` and fill in your `ANTHROPIC_API_KEY`. The database URL is pre-filled to match the Docker Compose config.

### 3. Start the database

```bash
docker compose up -d
npx prisma migrate dev --name init
npx prisma generate
```

### 4. Seed the database

```bash
npx prisma db seed
```

This creates a dev user and the starter feed sources.

### 5. Bootstrap the knowledge graph (one time)

Create a file `seed-graph.ts` in the root:

```ts
import { prisma } from "@/lib/prisma";
import { seedKnowledgeGraph } from "@/lib/linker/dictionary";

async function main() {
  await seedKnowledgeGraph(prisma);
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
```

Then run it:

```bash
npx tsx seed-graph.ts
```

Delete the file when done.

### 6. Run the first data cycle

```bash
npm run cycle
```

This polls Polymarket and Kalshi for open markets, ingests news from all configured feeds, links articles to markets, and scores each article with Claude. Watch the console for `[poll]`, `[ingest]`, and `[cycle]` summaries.

Verify data is in the DB:

```bash
npx prisma studio
```

### 7. Start the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Running on a schedule

Keep data fresh by looping the cycle automatically:

```bash
npm run cycle:loop
```

This runs a cycle every 5 minutes by default. Adjust the interval with `--every=N` (seconds).

For production, call `runCycle(prisma)` from a Vercel Cron or similar scheduled trigger instead.

---

## Project structure

```
src/
├── app/
│   ├── api/
│   │   ├── articles/        — article list + detail endpoints
│   │   ├── feed/            — scored impact feed endpoint
│   │   ├── markets/         — market watchlist + detail endpoints
│   │   └── score/           — standalone scoring endpoint (optional)
│   └── page.tsx             — mounts PredictTerminal
│
├── components/
│   └── PredictTerminal.tsx  — full UI (Research + Predict modes)
│
├── lib/
│   ├── ingest/              — RSS fetch, normalize, dedup, cluster, pipeline
│   ├── markets/             — Polymarket + Kalshi adapters, price poller
│   ├── linker/              — entity extraction, knowledge graph, article→market matching
│   ├── scoring/             — Claude prompt, schema, source credibility, scoreArticle
│   ├── calibration/         — backtest, Brier score, weight proposals (optional)
│   ├── worker/              — cycle orchestrator, CLI entry point
│   ├── format.ts            — shared formatting helpers
│   ├── hooks.ts             — React fetch hooks
│   └── prisma.ts            — Prisma client singleton
│
├── types/
│   └── dto.ts               — API response shapes shared by server and client
│
prisma/
├── schema.prisma            — full database schema
└── seed.ts                  — dev user + starter feeds
```

---

## API cost

The only thing that costs money is the Claude scoring call — roughly 1,500 input tokens and 800 output tokens per article.

| Model | ~cost/call | 50 articles/day | 100 articles/day |
|---|---|---|---|
| Haiku 4.5 | ~$0.005 | ~$8/mo | ~$15/mo |
| Sonnet 4.6 | ~$0.017 | ~$25/mo | ~$50/mo |
| Opus 4.8 | ~$0.028 | ~$42/mo | ~$83/mo |

The model is set in `src/lib/scoring/scoreArticle.ts`. Haiku handles structured classification well and is the recommended default for personal use.

The `maxScores` cap in `src/lib/worker/cycle.ts` (default 25) limits how many Claude calls fire per cycle, giving you a hard ceiling on cost per run.

---

## Calibration (optional)

After accumulating scored impacts, run the backtest to evaluate how well the scoring engine predicts actual market moves:

```bash
npm run backtest
```

This computes direction hit rate, Brier score, confidence calibration, and signal discrimination across configurable time horizons. It proposes tuned weights for credibility and signal fusion but never applies them automatically — all adjustments are for human review.

---

## Notes

- **No financial advice.** The implied range estimates show how information not yet priced in *may* affect a market. They are not probability estimates and not trading recommendations.
- **Polymarket and Kalshi reads are public.** No API keys are needed for market polling. Kalshi price history (used in the backtest) requires authentication.
- **Source credibility** is seeded from a small hand-curated table in `src/lib/scoring/sourceCredibility.ts`. Unknown sources default to a low prior (30/100) and pass through if corroborated. Extend the table with any outlets you follow.
- **The knowledge graph** starts with a small seed of NFL and crypto entities. Add aliases and relations in `src/lib/linker/dictionary.ts` to improve market matching for other topics.
