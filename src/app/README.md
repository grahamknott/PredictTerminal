# API routes + frontend wiring

Read API + client layer that makes the terminal show real data instead of the mock arrays.

## Files
```
src/types/dto.ts                      response shapes (shared server+client)
src/lib/format.ts                     relTime, windowSlice, impliedRange, splitParagraphs
src/lib/hooks.ts                      useMarkets / useMarketDetail / useFeed / useArticles / useArticle
src/app/api/markets/route.ts          GET watchlist
src/app/api/markets/[id]/route.ts     GET market detail (history, signals, implied range, timeline)
src/app/api/feed/route.ts             GET predict-mode impact feed
src/app/api/articles/route.ts         GET research feed list
src/app/api/articles/[id]/route.ts    GET article detail (reading pane + per-market impact)
```
All routes assume `@/lib/prisma` and the path alias `@/*` → `src/*` (set in `tsconfig.json`).

## Wiring the component

`PredictTerminal.jsx` → rename to `.tsx`, keep `"use client"` at the top, and swap the hardcoded data for hooks. The rendering/styling stays exactly as-is — you're only changing where data comes from.

**1. Watchlist + ticker** — replace the `MARKETS` constant:
```tsx
import { useMarkets, useMarketDetail, useFeed, useArticles, useArticle } from "@/lib/hooks";

const { data: markets, loading } = useMarkets();          // MarketSummaryDTO[]
// mini chart: use m.sparkline.map((v,i)=>({i,v})) instead of the synthetic series
```

**2. Market detail (Predict right panel)** — replace the synthetic `mkt`/`SERIES`:
```tsx
const { data: detail } = useMarketDetail(selected);       // MarketDetailDTO | null
// price window now slices by TIME, not point count:
import { windowSlice } from "@/lib/format";
const winSlice = detail ? windowSlice(detail.priceHistory, win) : null;
// signal summary -> detail.signal; implied range -> detail.gap / detail.impliedRange
// timeline -> detail.timeline (already carries signalScore + breakdown for the expand panel)
```
The `IMPACT`/`LATEST` toggle still sorts client-side: by `signalScore` or by `scoredAt`.

**3. Predict feed** — replace `ARTICLES` in the feed column:
```tsx
const { data: feed } = useFeed();                         // FeedItemDTO[]
// group by topic as before: REAL.filter(t => active).map(t => feed.filter(f => f.topic === t))
```

**4. Research list + reading pane** — replace `ARTICLES` / `art`:
```tsx
const { data: articleList } = useArticles(topic);         // ArticleListItemDTO[]
const { data: article } = useArticle(articleId);          // ArticleDetailDTO | null
// reading pane body -> article.body (already split into paragraphs)
// per-market impact rows -> article.impacts (gap, conf, rel, impact, reasoning)
```

**5. Loading / empty states** — add guards the prototype didn't need with mock data:
```tsx
if (loading) return <Spinner/>;
if (!markets?.length) return <Empty label="No markets yet — run the poller" />;
```

## One real behavior change
The time-window selector used to slice a fixed 60-point synthetic array by count. With real data it slices `priceHistory` by **elapsed time** (`windowSlice`). So 1H/6H windows will look sparse until enough snapshots accumulate, and a brand-new market shows a near-flat line until the poller has run a few times.

## You won't see data until the pipeline has run
These endpoints read the DB. Empty until: poller has populated `Market`, the linker has matched, and the scorer has written `MarketImpact`. Order to bring it to life locally:
```bash
docker compose up -d && npx prisma migrate dev   # db
npx tsx src/lib/markets/runPoll.ts               # markets
# then index + ingest + score (wire seedKnowledgeGraph + indexAllOpenMarkets + getCandidateMarkets)
npm run dev                                       # see it
```

## Notes
- **Implied range is aggregated**, signal-weighted, across an article's recent impacts on a market (`impliedRange` in `format.ts`). It's a heuristic choice — adjust if you'd rather show only the single highest-signal impact (your "most edge" idea).
- Hooks are dependency-free fetch+state. For caching/auto-refresh, drop in SWR (`useSWR(url, fetcher)`) with the same URLs.
- Routes are `force-dynamic` (always fresh). Add a short `revalidate` if you want light caching.
