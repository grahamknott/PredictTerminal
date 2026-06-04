# Market poller

Pulls live markets from Polymarket and Kalshi into the `Market` table, snapshots each price, and keeps a 24h change for the watchlist. This is what gives the UI real markets to show.

## Cost: free
- **Polymarket** Gamma API — public, no auth, no key.
- **Kalshi** market-data reads — public, no auth, no key. (Keys are only needed if you later place trades.)

So this module needs **no credentials**. The only constraint is Kalshi's rate limit, which the Kalshi adapter respects by paging gently and backing off on 429s.

## Files
- `shared.ts` — `NormalizedMarket` type, topic classifier (keyword-based), `fetchJson` with retry/backoff.
- `polymarket.ts` — Gamma `/markets` (binary YES/NO markets; stores the YES `clobTokenId` for price history).
- `kalshi.ts` — `/markets?status=open` with cursor pagination (stores `ticker` + best-effort `seriesTicker`).
- `poll.ts` — `pollMarkets(prisma)`: fetch both, upsert, snapshot, recompute 24h change.
- `runPoll.ts` — cron entrypoint.

## Run
```bash
npx tsx src/lib/markets/runPoll.ts
```
Then check `npx prisma studio` — the `Market` table should fill up, with a row in `MarketPriceSnapshot` per poll.

Schedule it every few minutes (local: `node-cron` or a loop; Vercel: a Cron Job hitting an API route that calls `pollMarkets`).

## Notes / honest limits
- **Probability source.** Polymarket uses the YES `outcomePrices` value; Kalshi uses `last_price`, falling back to the bid/ask midpoint when there are no trades. Thinly-traded markets will have noisy prices.
- **Binary markets only.** Multi-outcome Polymarket markets are skipped for now — they don't map cleanly to a single YES probability.
- **Topic classification is keyword-based** (`classifyTopic` in `shared.ts`) and approximate; unmatched markets land in `OTHER`. Expand the rules as you add coverage, or replace with the entity linker later.
- **Kalshi base URL** may be `api.elections.kalshi.com` or `api.kalshi.com` depending on account/region — switch in `kalshi.ts` if you get 404s.
- **24h change** needs ~a day of snapshots before it's meaningful; until then `lastChange` stays null and the UI should treat null as "—".
- **Volume of markets.** Both platforms list thousands of markets. The page caps (5×200 Polymarket, 8×200 Kalshi) keep a poll bounded; raise them, or filter by topic/volume, as needed.
