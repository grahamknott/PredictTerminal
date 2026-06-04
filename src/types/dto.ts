/* ------------------------------------------------------------------ *
 * dto.ts — response shapes shared by the API routes and the client.
 * These map directly onto what PredictTerminal renders.
 * ------------------------------------------------------------------ */

export type DirectionDTO = "bullish" | "bearish" | "neutral";

export type MarketSummaryDTO = {
  id: string;
  platform: string;
  topic: string;
  title: string;
  currentProbability: number; // 0-100
  lastChange: number | null;  // pp over 24h
  sparkline: number[];        // recent points for the mini chart
};

export type PricePoint = { t: string; v: number }; // ISO time, 0-100

export type TimelineItemDTO = {
  articleId: string;
  headline: string;
  source: string;
  time: string;        // relative, e.g. "6m"
  scoredAt: string;    // ISO, for client-side sort
  direction: DirectionDTO;
  signalScore: number; // 0-100
  credibility: number; // 0-100
  breakdown: { cred: number; impact: number; confidence: number; relevance: number };
  reasoning: string;
};

export type MarketDetailDTO = MarketSummaryDTO & {
  priceHistory: PricePoint[];
  signal: { bullish: number; bearish: number; neutral: number };
  gap: [number, number];        // implied adjustment range (pp)
  impliedRange: [number, number]; // prob + gap, clamped 0-100
  timeline: TimelineItemDTO[];
};

export type MarketBubbleDTO = { id: string; title: string; currentProbability: number; lastChange: number | null };

export type FeedItemDTO = {
  articleId: string;
  topic: string;
  source: string;
  credibility: number;
  time: string;
  headline: string;
  direction: DirectionDTO; // primary (highest-signal) impact
  confidence: number;
  relevance: number;
  impact: number;          // -10..10
  gap: [number, number];
  impacts: MarketBubbleDTO[];
};

export type ArticleListItemDTO = {
  id: string;
  topic: string;
  source: string;
  credibility: number;
  time: string;
  headline: string;
  preview: string;
  primaryDirection: DirectionDTO;
  impacts: MarketBubbleDTO[];
};

export type ArticleImpactDTO = {
  marketId: string;
  platform: string;
  title: string;
  currentProbability: number;
  direction: DirectionDTO;
  confidence: number;
  relevance: number;
  impact: number;
  gap: [number, number];
  reasoning: string;
};

export type ArticleDetailDTO = {
  id: string;
  topic: string;
  source: string;
  author: string | null;
  credibility: number;
  time: string;
  headline: string;
  preview: string;
  body: string[];
  url: string;
  impacts: ArticleImpactDTO[];
};
