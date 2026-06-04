# Scoring engine

The AI impact engine for PredictTerminal. One LLM call per article does **classification only**; everything that turns into a number (credibility, signal, source reputation) is deterministic so it's auditable and the weights are tunable without re-running the model.

```
scoreArticle(article, candidateMarkets)
  1. Claude (claude-opus-4-8) classifies sourcing + per-market impact   ← only LLM step
  2. fuse: sourcePrior(table) + sourcingQuality(rubric) + corroboration → credibility
  3. composite signal per market  (impact DISCOUNTED by credibility)
  4. returns a persist-ready ScoredArticle
```

## Files
- `schema.ts` — Zod + the Anthropic tool `input_schema`. The model/pipeline contract.
- `prompt.ts` — system prompt + message builder. `PROMPT_VERSION` is stamped on every score.
- `sourceCredibility.ts` — source-prior table, sourcing rubric, corroboration, the fuse, the signal.
- `scoreArticle.ts` — orchestration + `toMarketImpactRows()`.
- `route.ts` — example `app/api/score` handler.

Suggested location: `lib/scoring/*` (move `route.ts` to `app/api/score/route.ts`).

## Setup
```bash
npm i @anthropic-ai/sdk zod
export ANTHROPIC_API_KEY=sk-ant-...
```

## Why the model doesn't set credibility
Source reputation is deterministic (`SOURCE_TABLE`, per source × topic, with author overrides) for three reasons: the same outlet scores the same every run, training-data bias can't leak in, and you're not publishing model-invented reputation scores for named outlets. The model only judges what's *in the article text* (`sourcing`), which is what catches a reputable outlet running a thin rumor. Seed the table from a media-reliability dataset, then own it. Unknown / user-added feeds start at `DEFAULT_UNKNOWN_PRIOR`.

## Corroboration is a second pass
On first score there's usually no cluster yet, so corroboration defaults to the single-source baseline. Because credibility is a fuse over **stored components**, once your clustering job links other independent reports of the same event you can recompute `computeCorroboration(...)` → `fuseCredibility(...)` and re-derive the signal **without another model call**.

## Prisma — columns to add to `MarketImpacts`
Your spec already has direction / confidenceScore / relevanceScore / impactMagnitude / expectedMarketAdjustmentLow|High / reasoning. Add provenance + derived:
```prisma
credibility     Float
signalScore     Int
modelVersion    String
promptVersion   String
tableVersion    String
scoredAt        DateTime
```
Store the per-article sourcing assessment (attributionType, certainty, evidence, sourcingQuality, credibilityBreakdown) on `Article` or a `ArticleScore` table so re-fusing later is possible.

## Calibration — the part that makes the numbers real
The scores above are a prior. Prediction markets give you objective ground truth almost no other domain has: after scoring, record the market's actual move over the next N hours and compare to `expectedAdjustment*` and `direction`. Over many articles:
- regress credibility / impact / confidence against realized moves and retune `FUSE_WEIGHTS` / `SIGNAL_WEIGHTS` and the source tiers empirically;
- track calibration (are 80%-confidence calls right ~80% of the time — Brier score).

Because every score is versioned (`modelVersion` / `promptVersion` / `tableVersion`), you can always tell which prompt + table produced a given number when you recalibrate.

## Notes / pitfalls
- Don't double-count: corroboration is its own factor, so the prompt tells the model to judge sourcing from the text, not "everyone's reporting it".
- Independence is the hard part of corroboration — de-dupe syndication and outlets citing each other before calling it.
- Keep the source table internal and documented.
- This engine produces research signals only — it never sizes or recommends a position, by design.
