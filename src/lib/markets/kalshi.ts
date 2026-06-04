import { fetchJson, classifyTopic, type NormalizedMarket } from "./shared";

/* ------------------------------------------------------------------ *
 * kalshi.ts — market data reads are public (no auth).
 *   GET {base}/markets?status=open
 * Prices are in cents (0-100) and map directly to probability.
 * Base URL may be api.elections.kalshi.com or api.kalshi.com depending
 * on account/region — verify in their docs if you get 404s.
 * ------------------------------------------------------------------ */

const BASE = "https://api.elections.kalshi.com/trade-api/v2";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Best-effort series ticker (the candlestick endpoint wants it). */
function seriesFrom(m: any): string | null {
  if (m.series_ticker) return m.series_ticker;
  const t: string = m.ticker ?? "";
  const dash = t.indexOf("-");
  return dash > 0 ? t.slice(0, dash) : null;
}

export async function fetchKalshiMarkets(opts?: { maxPages?: number; pageSize?: number; pauseMs?: number }): Promise<NormalizedMarket[]> {
  const pageSize = opts?.pageSize ?? 200;
  const maxPages = opts?.maxPages ?? 8;
  const pauseMs = opts?.pauseMs ?? 400; // be gentle with the rate limit
  const out: NormalizedMarket[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < maxPages; page++) {
    const url = `${BASE}/markets?status=open&limit=${pageSize}` + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
    const data = await fetchJson(url);
    const markets: any[] = data?.markets ?? [];
    if (!markets.length) break;

    for (const m of markets) {
      // prefer last traded price; fall back to bid/ask midpoint (all in cents)
      const mid = m.yes_bid != null && m.yes_ask != null ? (m.yes_bid + m.yes_ask) / 2 : null;
      const prob = Number(m.last_price) || mid || 0;

      out.push({
        platform: "kalshi",
        externalId: String(m.ticker),
        title: m.title ?? m.subtitle ?? String(m.ticker),
        description: m.subtitle ?? null,
        currentProbability: Math.round(prob * 10) / 10,
        marketUrl: m.event_ticker ? `https://kalshi.com/markets/${m.event_ticker}` : null,
        status: m.status === "active" ? "open" : m.status === "settled" ? "resolved" : "closed",
        topic: classifyTopic(`${m.title ?? ""} ${m.subtitle ?? ""}`),
        seriesTicker: seriesFrom(m),
        ticker: String(m.ticker),
        closeTime: m.close_time ?? null,
      });
    }

    cursor = data?.cursor;
    if (!cursor) break;
    await sleep(pauseMs);
  }

  return out;
}
