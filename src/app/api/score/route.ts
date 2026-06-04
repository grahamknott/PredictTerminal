import { NextRequest, NextResponse } from "next/server";
import { scoreArticle, toMarketImpactRows } from "@/lib/scoring/scoreArticle";
import type { ArticleInput, CandidateMarket } from "@/lib/scoring/prompt";
// import { prisma } from "@/lib/prisma";

/* ------------------------------------------------------------------ *
 * app/api/score/route.ts  (example)
 *
 * POST { article, markets, corroboration? }
 * In production you'd fetch the article + candidate markets from the DB
 * by id rather than trusting the request body, and persist the result.
 * ------------------------------------------------------------------ */

export const runtime = "nodejs";       // SDK needs Node, not Edge
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      article: ArticleInput;
      markets: CandidateMarket[];
      corroboration?: { source: string; topic: CandidateMarket["topic"]; author?: string | null }[];
    };

    if (!body?.article?.id || !Array.isArray(body?.markets)) {
      return NextResponse.json({ error: "article and markets are required" }, { status: 400 });
    }

    const scored = await scoreArticle(body.article, body.markets, {
      corroboration: body.corroboration,
    });

    // const rows = toMarketImpactRows(scored);
    // await prisma.marketImpacts.createMany({ data: rows, skipDuplicates: true });

    return NextResponse.json(scored);
  } catch (err) {
    console.error("scoring error", err);
    const msg = err instanceof Error ? err.message : "scoring failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
