/* ------------------------------------------------------------------ *
 * shared.ts — types + helpers for the market poller.
 * ------------------------------------------------------------------ */

export type Topic = "NFL" | "NBA" | "ECON" | "CRYPTO" | "POLITICS" | "TECH" | "OTHER";

export type NormalizedMarket = {
  platform: "polymarket" | "kalshi";
  externalId: string;
  title: string;
  description?: string | null;
  currentProbability: number; // 0-100 (YES)
  marketUrl?: string | null;
  status: "open" | "closed" | "resolved";
  topic: Topic;
  clobTokenId?: string | null;  // Polymarket YES token (for price history)
  seriesTicker?: string | null; // Kalshi
  ticker?: string | null;       // Kalshi
  closeTime?: string | null;    // ISO
};

/* ---- topic classification (first match wins) ---- */
const RULES: [RegExp, Topic][] = [
  [/\b(nfl|quarterback|touchdown|super bowl|passing yards|receiving yards|rushing|playoffs?|falcons|chiefs|eagles|cowboys|49ers|penix|london)\b/i, "NFL"],
  [/\b(nba|playoff|finals|three[- ]point|rebounds|lebron|celtics|lakers|warriors)\b/i, "NBA"],
  [/\b(fed|federal reserve|interest rate|rate (cut|hike|decision)|inflation|cpi|pce|gdp|jobs report|recession|unemployment)\b/i, "ECON"],
  [/\b(bitcoin|btc|ethereum|eth|crypto|solana|sol|spot etf|stablecoin|sec (crypto|etf))\b/i, "CRYPTO"],
  [/\b(election|senate|congress|president(ial)?|shutdown|governor|primary|nominee|vote|impeach|supreme court)\b/i, "POLITICS"],
  [/\b(ai|openai|gpt|anthropic|nvidia|chip|semiconductor|apple|google|tesla|ipo)\b/i, "TECH"],
];

export function classifyTopic(text: string): Topic {
  for (const [re, topic] of RULES) if (re.test(text)) return topic;
  return "OTHER";
}

/* ---- fetch with retry + backoff (handles 429 / transient 5xx) ---- */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetchJson(
  url: string,
  opts: { headers?: Record<string, string>; retries?: number } = {}
): Promise<any> {
  const retries = opts.retries ?? 4;
  let attempt = 0;
  for (;;) {
    const res = await fetch(url, { headers: opts.headers });
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      const wait = Math.min(1000 * 2 ** attempt, 15000);
      await sleep(wait);
      attempt++;
      continue;
    }
    throw new Error(`${res.status} ${res.statusText} for ${url}`);
  }
}

export const parseMaybeJsonArray = (v: unknown): any[] => {
  if (Array.isArray(v)) return v;
  if (typeof v === "string") { try { const p = JSON.parse(v); return Array.isArray(p) ? p : []; } catch { return []; } }
  return [];
};
