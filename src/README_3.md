# Candidate-market linker

Connects an article to the markets it could affect — the piece that unblocks scoring. It's pure database + string matching, **no LLM**, so it's effectively free. Its job is recall + cost control: hand the scorer a small, ranked set of plausible markets instead of all several-thousand.

```
poll markets -> indexMarketEntities()      markets become searchable by entity
article       -> getCandidateMarkets()      entities -> shared/related markets -> top N
                                             -> one Claude scoring call on those N
```

## Files
- `extract.ts` — heuristic entity extraction (proper-noun phrases + alias dictionary).
- `dictionary.ts` — seed aliases (fix entity types) + known relations + `seedKnowledgeGraph()`.
- `index.ts` — `indexMarketEntities()` / `indexAllOpenMarkets()`: link market titles to entities.
- `link.ts` — `getCandidateMarkets()`: the function `runIngest.ts` was stubbing.

## Wire-up

One-time bootstrap:
```ts
import { seedKnowledgeGraph } from "@/lib/linker/dictionary";
await seedKnowledgeGraph(prisma);
```

After each market poll, refresh the index:
```ts
import { indexAllOpenMarkets } from "@/lib/linker/index";
await indexAllOpenMarkets(prisma);
```

Replace the stub in `ingest/runIngest.ts`:
```ts
import { getCandidateMarkets } from "@/lib/linker/link";
const markets = await getCandidateMarkets(prisma, article);   // returns CandidateMarket[]
```

That closes the loop: **poll → index → ingest → link → score → impacts in the DB.**

## How it works
1. Pull entities from the article (people, teams, assets, orgs).
2. Find open markets that share those entities (markets were indexed the same way).
3. Expand one hop through `EntityRelation` (e.g. article mentions *Drake London* → reaches *Atlanta Falcons* → playoff markets), counting related entities at a discount.
4. Score each market by matched-entity weight × inverse-frequency (a common entity like "NFL" counts for less), tie-broken by same topic.
5. Return the top `budget` (default 8). **That cap is your scoring-cost ceiling per article.**

## Cost
- The linker itself: DB queries + regex. Free.
- It bounds the scorer: one Claude call per article, prompt size limited to `budget` markets. Lower `budget` = cheaper + more focused; higher = more recall. 8 is a sane default.
- The dedup/credibility gate upstream already minimizes how many articles reach this point.

## Honest limits
- **Extraction is heuristic.** It catches proper nouns and dictionary aliases; it misses entities phrased oddly and over-captures sentence-initial capitalized words. The scorer's `relevanceScore` filters false positives downstream, so recall matters more than precision here — but a genuinely missed entity means a missed market. Upgrade path: a fast NER model or an LLM extraction pass if recall isn't good enough.
- **The graph is only as good as the dictionary.** Relation expansion only fires for seeded relations. Without them you still get direct shared-entity matches (which covers most cases), just not the "related market" reach. Grow `dictionary.ts`, or generate relations from a data source.
- **Entity disambiguation is naive** — two different people with the same name collapse into one entity. Fine at small scale; revisit if it bites.
