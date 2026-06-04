# Calibration / backtest job

Closes the loop on the scoring engine. After an article is scored, the market itself eventually tells you whether the call was right — this job captures that realized move, measures how good the scores were, and **proposes** retuned weights and source priors. It never applies them.

```
loadScoredImpacts()              pull impacts old enough to have an outcome
  -> attachRealized(provider)    price at t0 and t0+horizon  -> realized move
  -> metrics per horizon         hit rate, calibration, coverage, discrimination
  -> regression fits             propose FUSE_WEIGHTS / SIGNAL_WEIGHTS
  -> source reliability          per-source hit rate, shrunk, suggested prior
  -> CalibrationReport           (review, then adopt manually)
```

## Files
- `types.ts` — `RawEvalInput` (from DB) → `EvalRecord` (with realized move) → `CalibrationReport`; plus `DEFAULT_CONFIG`.
- `priceHistory.ts` — `PriceProvider` with Kalshi candlestick + Polymarket `prices-history` adapters; returns price as 0-100.
- `metrics.ts` — pure: direction hit rate, Brier, confidence calibration, range coverage, drift capture, signal discrimination.
- `regression.ts` — tiny gradient-descent fitter + normalize-to-weights.
- `sourceReliability.ts` — empirical-Bayes per-source reliability.
- `runCalibration.ts` — orchestrator + `formatReport()`.
- `runBacktest.ts` — example cron/worker entrypoint.

## What it measures
- **Direction hit rate** — of bullish/bearish calls, how many moved the predicted way (flat moves excluded). The most robust metric.
- **Confidence calibration** — are 80%-confidence calls right ~80% of the time? (per bucket, plus Brier).
- **Range coverage / drift capture** — did the realized move land inside `expectedAdjustment[Low,High]`, and at least move toward it? This is the test of the information-gap claim.
- **Signal discrimination** — do high-signal impacts actually move more / hit more, and does signal correlate with realized move?

## What it proposes
- **FUSE_WEIGHTS** — logistic fit of *directional correctness* on `[sourcePrior, sourcingQuality, corroboration]`. If a component gets ~0 weight, it isn't earning its place.
- **SIGNAL_WEIGHTS** — linear fit of *signed realized move* on `[credibility, impact, confidence, relevance]`.
- **Source priors** — each source's hit rate shrunk toward the global mean (so a 5-sample source can't swing), turned into a suggested nudge to its table value.

Tuning is skipped below `minSampleForTuning` (default 200) — early on you'll get metrics only, which is correct.

## Run it
```bash
npm i        # uses global fetch (Node 18+); no extra deps
npx tsx lib/calibration/runBacktest.ts
```
Wire `loadScoredImpacts()` to your DB (Prisma example is in `runBacktest.ts`). Schedule nightly once the longest horizon has elapsed for the batch.

## Honest limitations
- **Attribution is the hard part.** Between t0 and t0+N, other news moves the price too. This job can't fully isolate one article. Mitigate with short horizons and, ideally, by restricting the tuning set to records where the article was the dominant scored event in its window. Read the proposals as evidence, not gospel.
- **Price gaps.** Records without price coverage at either endpoint are dropped; resolved Polymarket markets only serve >=12h granularity, so very short horizons will be sparse there.
- **Never auto-apply.** Weights here influence what surfaces to people making money decisions. Keep adoption a reviewed, versioned change — and because scores are stamped with `promptVersion`/`tableVersion`/`modelVersion`, you can always re-run this against a fixed cohort after a change.
