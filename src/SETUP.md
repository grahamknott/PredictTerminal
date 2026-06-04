# Scaffold + database setup

This is the foundation everything else bolts onto. Run these once.

## Files here
- `prisma/schema.prisma` — the full database schema (all models).
- `prisma/seed.ts` — dev user + starter feeds, so the app has data on first boot.
- `src/lib/prisma.ts` — the Prisma client (import this everywhere you touch the DB).
- `docker-compose.yml` — local Postgres.
- `.env.example` — copy to `.env` and fill in.

## Steps

1. Create the app (if you haven't):
   ```bash
   npx create-next-app@latest predict-terminal --typescript --tailwind --app --src-dir
   cd predict-terminal
   npm install @anthropic-ai/sdk zod rss-parser prisma @prisma/client
   npm install -D tsx
   ```

2. Drop these files in:
   - `prisma/schema.prisma`, `prisma/seed.ts`
   - `src/lib/prisma.ts`
   - `docker-compose.yml`, `.env.example` → copy to `.env`

3. Start the database and run the migration:
   ```bash
   docker compose up -d
   npx prisma migrate dev --name init
   npx prisma generate
   ```

4. Add the seed config to `package.json`, then seed:
   ```json
   "prisma": { "seed": "tsx prisma/seed.ts" }
   ```
   ```bash
   npx prisma db seed
   ```

5. Confirm it worked:
   ```bash
   npx prisma studio
   ```
   You should see the dev user, four interests, and five feed sources.

## Suggested package.json scripts
```json
"scripts": {
  "dev": "next dev",
  "build": "next build",
  "db:seed": "tsx prisma/seed.ts",
  "ingest": "tsx src/lib/ingest/runIngest.ts",
  "backtest": "tsx src/lib/calibration/runBacktest.ts"
}
```

## How the earlier modules slot in
```
src/lib/
  prisma.ts          (this scaffold)
  scoring/           (scoring engine)
  calibration/       (backtest job)
  ingest/            (news pipeline)
src/components/
  PredictTerminal.tsx
src/app/
  api/...            (routes you'll add)
  page.tsx
```
Update relative imports in the modules to your alias (e.g. `@/lib/scoring/schema`).

## What this does NOT do yet
The schema is ready and the DB runs, but two things still produce no data until built:
- **Market poller** — fills the `Market` table from Polymarket/Kalshi.
- **Candidate-market linker** — fills `Entity` / `MarketEntity` / `ArticleEntity` and unblocks scoring.

Those are the next two steps. After them, the ingest loop has markets to match against and the feed fills in.
