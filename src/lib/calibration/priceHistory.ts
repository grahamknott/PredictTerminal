import type { MarketRef } from "./types";

/* ------------------------------------------------------------------ *
 * priceHistory.ts — read a market's price at a point in time.
 *
 * Uses the endpoints confirmed earlier:
 *   Kalshi:     GET /series/{series}/markets/{ticker}/candlesticks
 *   Polymarket: GET /prices-history  (CLOB)
 *
 * Returns price as a 0-100 percent (both platforms quote 0..1 dollars).
 * Returns null when no data covers the timestamp (e.g. Polymarket only
 * serves >=12h granularity for resolved markets — handle nulls upstream).
 * ------------------------------------------------------------------ */

export interface PriceProvider {
  /** Nearest traded price to tsMs (epoch ms). 0-100, or null if unavailable. */
  priceAt(ref: MarketRef, tsMs: number): Promise<number | null>;
}

const HOUR_MS = 3_600_000;

async function getJson(url: string, headers?: Record<string, string>): Promise<any> {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.json();
}

/* ---------------- Kalshi ---------------- */

export class KalshiPriceProvider implements PriceProvider {
  constructor(
    private baseUrl = "https://api.elections.kalshi.com/trade-api/v2",
    /** Kalshi read endpoints are authenticated; inject signed headers. */
    private authHeaders: () => Record<string, string> = () => ({})
  ) {}

  async priceAt(ref: MarketRef, tsMs: number): Promise<number | null> {
    if (ref.platform !== "kalshi") return null;
    const tsSec = Math.floor(tsMs / 1000);
    // pull a +/- 2h window of hourly candles around the target
    const startTs = tsSec - 2 * 3600;
    const endTs = tsSec + 2 * 3600;
    const url =
      `${this.baseUrl}/series/${ref.seriesTicker}/markets/${ref.ticker}/candlesticks` +
      `?period_interval=60&start_ts=${startTs}&end_ts=${endTs}`;

    const data = await getJson(url, this.authHeaders());
    const candles: any[] = data?.candlesticks ?? [];
    if (!candles.length) return null;

    // closest candle by end_period_ts; use the close price (dollars 0..1)
    let best = candles[0];
    for (const c of candles) {
      if (Math.abs(c.end_period_ts - tsSec) < Math.abs(best.end_period_ts - tsSec)) best = c;
    }
    const close = Number(best?.price?.close ?? best?.price?.close_dollars);
    return Number.isFinite(close) ? close * 100 : null;
  }
}

/* ---------------- Polymarket ---------------- */

export class PolymarketPriceProvider implements PriceProvider {
  constructor(private baseUrl = "https://clob.polymarket.com") {}

  async priceAt(ref: MarketRef, tsMs: number): Promise<number | null> {
    if (ref.platform !== "polymarket") return null;
    const tsSec = Math.floor(tsMs / 1000);
    const startTs = tsSec - 2 * 3600;
    const endTs = tsSec + 2 * 3600;
    const url =
      `${this.baseUrl}/prices-history` +
      `?market=${ref.clobTokenId}&startTs=${startTs}&endTs=${endTs}&fidelity=60`;

    const data = await getJson(url);
    const points: any[] = data?.history ?? [];
    if (!points.length) return null;

    let best = points[0];
    for (const p of points) {
      if (Math.abs(p.t - tsSec) < Math.abs(best.t - tsSec)) best = p;
    }
    const price = Number(best?.p);
    return Number.isFinite(price) ? price * 100 : null;
  }
}

/* ---------------- router ---------------- */

export class CompositePriceProvider implements PriceProvider {
  constructor(private providers: Record<string, PriceProvider>) {}
  priceAt(ref: MarketRef, tsMs: number): Promise<number | null> {
    const p = this.providers[ref.platform];
    if (!p) return Promise.resolve(null);
    return p.priceAt(ref, tsMs).catch(() => null); // a single bad fetch shouldn't kill a batch
  }
}

export function defaultProvider(kalshiAuth?: () => Record<string, string>): CompositePriceProvider {
  return new CompositePriceProvider({
    kalshi: new KalshiPriceProvider(undefined, kalshiAuth),
    polymarket: new PolymarketPriceProvider(),
  });
}
