import type { PricePoint } from "@/types/dto";

/* ------------------------------------------------------------------ *
 * format.ts — small shared helpers used by routes and the client.
 * ------------------------------------------------------------------ */

const r1 = (x: number) => Math.round(x * 10) / 10;
const clampPct = (x: number) => Math.max(0, Math.min(100, x));

/** "6m", "3h", "2d" */
export function relTime(date: Date | string): string {
  const ms = Date.now() - new Date(date).getTime();
  const m = Math.floor(ms / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

/** Time-window selector for the market chart (replaces the old count-based slice). */
export const WIN_HOURS: Record<string, number> = { "1H": 1, "6H": 6, "24H": 24, "7D": 168, "30D": 720, ALL: Infinity };

export function windowSlice(points: PricePoint[], win: string) {
  const hours = WIN_HOURS[win] ?? 24;
  const cutoff = Date.now() - hours * 3_600_000;
  const inWin = hours === Infinity ? points : points.filter((p) => new Date(p.t).getTime() >= cutoff);
  const series = inWin.length >= 2 ? inWin : points.slice(-2);
  const data = series.map((p, i) => ({ i, v: p.v }));
  const start = series[0]?.v ?? 0;
  const end = series[series.length - 1]?.v ?? 0;
  return { data, start, end, change: r1(end - start) };
}

/** Aggregate per-article expected adjustments into one market-level implied range,
 *  weighted by signal so the most meaningful recent news dominates. */
export function impliedRange(
  impacts: { expectedMarketAdjustmentLow: number; expectedMarketAdjustmentHigh: number; signalScore: number }[]
): [number, number] {
  if (!impacts.length) return [0, 0];
  let wSum = 0, lo = 0, hi = 0;
  for (const i of impacts) {
    const w = Math.max(i.signalScore, 1);
    lo += i.expectedMarketAdjustmentLow * w;
    hi += i.expectedMarketAdjustmentHigh * w;
    wSum += w;
  }
  return [r1(lo / wSum), r1(hi / wSum)];
}

export const toImplied = (prob: number, gap: [number, number]): [number, number] =>
  [Math.round(clampPct(prob + gap[0])), Math.round(clampPct(prob + gap[1]))];

/** Split stored body text into paragraphs for the reading pane. */
export function splitParagraphs(body: string | null | undefined): string[] {
  if (!body) return [];
  const byNewline = body.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  if (byNewline.length > 1) return byNewline;
  // fall back to grouping sentences if it's one blob
  const sentences = body.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < sentences.length; i += 3) out.push(sentences.slice(i, i + 3).join(" "));
  return out;
}

export const impactPart = (mag: number) => Math.min(Math.abs(mag) * 10, 100);
