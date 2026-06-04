import { runCalibration, formatReport } from "./runCalibration";
import { defaultProvider } from "./priceHistory";
import { DEFAULT_CONFIG, type RawEvalInput } from "./types";
// import { prisma } from "../prisma";
// import { kalshiAuthHeaders } from "../kalshi/auth";

/* ------------------------------------------------------------------ *
 * runBacktest.ts — run as a cron / queue worker (e.g. nightly).
 *
 *   npx tsx lib/calibration/runBacktest.ts
 *
 * Pulls scored impacts old enough to have a realized outcome, evaluates
 * them, and writes the report. Adopting any proposed weights stays manual.
 * ------------------------------------------------------------------ */

async function loadScoredImpacts(): Promise<RawEvalInput[]> {
  // Example Prisma shape — adjust to your schema. Pull impacts whose article
  // was scored long enough ago that the longest horizon has elapsed, and that
  // haven't already been evaluated.
  //
  // const rows = await prisma.marketImpacts.findMany({
  //   where: { scoredAt: { lte: new Date(Date.now() - 72 * 3600_000) } },
  //   include: { market: true, article: true },
  // });
  // return rows.map((r) => ({
  //   impactId: r.id, articleId: r.articleId, marketId: r.marketId,
  //   marketRef: r.market.platform === "kalshi"
  //     ? { platform: "kalshi", seriesTicker: r.market.seriesTicker, ticker: r.market.ticker }
  //     : { platform: "polymarket", clobTokenId: r.market.clobTokenId },
  //   source: r.article.source, topic: r.market.topic, author: r.article.author,
  //   scoredAt: r.scoredAt.toISOString(),
  //   sourcePrior: r.sourcePrior, sourcingQuality: r.sourcingQuality, corroboration: r.corroboration,
  //   credibility: r.credibility, impactMagnitude: r.impactMagnitude,
  //   confidenceScore: r.confidenceScore, relevanceScore: r.relevanceScore, signalScore: r.signalScore,
  //   direction: r.direction,
  //   expectedAdjustmentLow: r.expectedMarketAdjustmentLow,
  //   expectedAdjustmentHigh: r.expectedMarketAdjustmentHigh,
  //   priceAtScore: r.priceAtScore ?? undefined,
  // }));
  return [];
}

async function main() {
  const provider = defaultProvider(/* kalshiAuthHeaders */);
  const report = await runCalibration(loadScoredImpacts, provider, DEFAULT_CONFIG);

  console.log(formatReport(report));
  // await prisma.calibrationReport.create({ data: { json: report, generatedAt: new Date() } });
}

main().catch((e) => { console.error(e); process.exit(1); });
