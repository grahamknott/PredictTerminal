import { fetchJson, classifyTopic, parseMaybeJsonArray, type NormalizedMarket } from "./shared";

/* ------------------------------------------------------------------ *
 * polymarket.ts — Gamma API market discovery. Public, no auth.
 *   GET https://gamma-api.polymarket.com/markets
 * Binary YES/NO markets only (multi-outcome skipped for now).
 * ------------------------------------------------------------------ */

const GAMMA = "https://gamma-api.polymarket.com";

export async function fetchPolymarketMarkets(opts?: { maxPages?: number; pageSize?: number }): Promise<NormalizedMarket[]> {
  const pageSize = opts?.pageSize ?? 200;
  const maxPages = opts?.maxPages ?? 5;
  const out: NormalizedMarket[] = [];

  for (let page = 0; page < maxPages; page++) {
    const url =
      `${GAMMA}/markets?active=true&closed=false&order=volume24hr&ascending=false` +
      `&limit=${pageSize}&offset=${page * pageSize}`;
    const rows: any[] = await fetchJson(url);
    if (!Array.isArray(rows) || rows.length === 0) break;

    for (const m of rows) {
      const outcomes = parseMaybeJsonArray(m.outcomes).map((s) => String(s).toLowerCase());
      const prices = parseMaybeJsonArray(m.outcomePrices).map(Number);
      const tokens = parseMaybeJsonArray(m.clobTokenIds).map(String);
      if (outcomes.length !== 2 || prices.length !== 2) continue; // binary only

      const yesIdx = outcomes.findIndex((o) => o === "yes");
      const idx = yesIdx >= 0 ? yesIdx : 0;
      const prob = Math.round((prices[idx] ?? 0) * 1000) / 10; // 0-100, 1dp

      out.push({
        platform: "polymarket",
        externalId: String(m.conditionId ?? m.id),
        title: m.question ?? m.title ?? "",
        description: m.description ?? null,
        currentProbability: prob,
        marketUrl: m.slug ? `https://polymarket.com/event/${m.slug}` : null,
        status: m.closed ? "resolved" : "open",
        topic: classifyTopic(`${m.question ?? ""} ${m.description ?? ""}`),
        clobTokenId: tokens[idx] ?? null,
        closeTime: m.endDate ?? null,
      });
    }

    if (rows.length < pageSize) break;
  }

  return out;
}
