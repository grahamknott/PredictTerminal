-- CreateEnum
CREATE TYPE "Platform" AS ENUM ('polymarket', 'kalshi');

-- CreateEnum
CREATE TYPE "MarketStatus" AS ENUM ('open', 'closed', 'resolved');

-- CreateEnum
CREATE TYPE "Topic" AS ENUM ('NFL', 'NBA', 'ECON', 'CRYPTO', 'POLITICS', 'TECH', 'OTHER');

-- CreateEnum
CREATE TYPE "Direction" AS ENUM ('bullish', 'bearish', 'neutral');

-- CreateEnum
CREATE TYPE "FeedKind" AS ENUM ('rss', 'googlenews', 'user');

-- CreateEnum
CREATE TYPE "AttributionType" AS ENUM ('official_statement', 'named_source', 'multiple_anonymous', 'single_anonymous', 'unsourced_rumor', 'opinion_analysis');

-- CreateEnum
CREATE TYPE "Certainty" AS ENUM ('definitive', 'probable', 'speculative', 'rumor');

-- CreateEnum
CREATE TYPE "EntityType" AS ENUM ('person', 'team', 'organization', 'league', 'policy', 'asset', 'other');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Interest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "entityName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Interest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedMarket" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedMarket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedSource" (
    "id" TEXT NOT NULL,
    "kind" "FeedKind" NOT NULL,
    "topic" "Topic" NOT NULL,
    "url" TEXT,
    "query" TEXT,
    "sourceName" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "addedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Market" (
    "id" TEXT NOT NULL,
    "platform" "Platform" NOT NULL,
    "externalId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "currentProbability" DOUBLE PRECISION NOT NULL,
    "lastChange" DOUBLE PRECISION,
    "marketUrl" TEXT,
    "status" "MarketStatus" NOT NULL DEFAULT 'open',
    "topic" "Topic" NOT NULL,
    "clobTokenId" TEXT,
    "seriesTicker" TEXT,
    "ticker" TEXT,
    "closeTime" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Market_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketPriceSnapshot" (
    "id" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "probability" DOUBLE PRECISION NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketPriceSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Entity" (
    "id" TEXT NOT NULL,
    "type" "EntityType" NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Entity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EntityRelation" (
    "id" TEXT NOT NULL,
    "fromEntityId" TEXT NOT NULL,
    "toEntityId" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EntityRelation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketEntity" (
    "id" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,

    CONSTRAINT "MarketEntity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArticleEntity" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,

    CONSTRAINT "ArticleEntity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArticleCluster" (
    "id" TEXT NOT NULL,
    "topic" "Topic" NOT NULL,
    "firstSeen" TIMESTAMP(3) NOT NULL,
    "representativeArticleId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticleCluster_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Article" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "author" TEXT,
    "url" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL,
    "summary" TEXT,
    "body" TEXT,
    "topic" "Topic" NOT NULL,
    "dedupKey" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "clusterId" TEXT,
    "attributionType" "AttributionType",
    "certainty" "Certainty",
    "distinctSourceCount" INTEGER,
    "sourcingEvidence" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sourcingQuality" DOUBLE PRECISION,
    "sourcePrior" DOUBLE PRECISION,
    "corroboration" DOUBLE PRECISION,
    "credibility" DOUBLE PRECISION,
    "scoredAt" TIMESTAMP(3),
    "modelVersion" TEXT,
    "promptVersion" TEXT,
    "tableVersion" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Article_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketImpact" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "direction" "Direction" NOT NULL,
    "confidenceScore" INTEGER NOT NULL,
    "relevanceScore" INTEGER NOT NULL,
    "impactMagnitude" DOUBLE PRECISION NOT NULL,
    "expectedMarketAdjustmentLow" DOUBLE PRECISION NOT NULL,
    "expectedMarketAdjustmentHigh" DOUBLE PRECISION NOT NULL,
    "reasoning" TEXT NOT NULL,
    "credibility" DOUBLE PRECISION NOT NULL,
    "signalScore" INTEGER NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "tableVersion" TEXT NOT NULL,
    "scoredAt" TIMESTAMP(3) NOT NULL,
    "priceAtScore" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketImpact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalibrationReport" (
    "id" TEXT NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "json" JSONB NOT NULL,

    CONSTRAINT "CalibrationReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Interest_userId_idx" ON "Interest"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "SavedMarket_userId_marketId_key" ON "SavedMarket"("userId", "marketId");

-- CreateIndex
CREATE INDEX "FeedSource_topic_idx" ON "FeedSource"("topic");

-- CreateIndex
CREATE INDEX "Market_topic_status_idx" ON "Market"("topic", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Market_platform_externalId_key" ON "Market"("platform", "externalId");

-- CreateIndex
CREATE INDEX "MarketPriceSnapshot_marketId_at_idx" ON "MarketPriceSnapshot"("marketId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "Entity_type_normalizedName_key" ON "Entity"("type", "normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "EntityRelation_fromEntityId_toEntityId_relation_key" ON "EntityRelation"("fromEntityId", "toEntityId", "relation");

-- CreateIndex
CREATE UNIQUE INDEX "MarketEntity_marketId_entityId_key" ON "MarketEntity"("marketId", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "ArticleEntity_articleId_entityId_key" ON "ArticleEntity"("articleId", "entityId");

-- CreateIndex
CREATE UNIQUE INDEX "Article_dedupKey_key" ON "Article"("dedupKey");

-- CreateIndex
CREATE INDEX "Article_topic_publishedAt_idx" ON "Article"("topic", "publishedAt");

-- CreateIndex
CREATE INDEX "Article_clusterId_idx" ON "Article"("clusterId");

-- CreateIndex
CREATE INDEX "MarketImpact_marketId_scoredAt_idx" ON "MarketImpact"("marketId", "scoredAt");

-- CreateIndex
CREATE UNIQUE INDEX "MarketImpact_articleId_marketId_key" ON "MarketImpact"("articleId", "marketId");

-- AddForeignKey
ALTER TABLE "Interest" ADD CONSTRAINT "Interest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedMarket" ADD CONSTRAINT "SavedMarket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedMarket" ADD CONSTRAINT "SavedMarket_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketPriceSnapshot" ADD CONSTRAINT "MarketPriceSnapshot_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityRelation" ADD CONSTRAINT "EntityRelation_fromEntityId_fkey" FOREIGN KEY ("fromEntityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntityRelation" ADD CONSTRAINT "EntityRelation_toEntityId_fkey" FOREIGN KEY ("toEntityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketEntity" ADD CONSTRAINT "MarketEntity_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketEntity" ADD CONSTRAINT "MarketEntity_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleEntity" ADD CONSTRAINT "ArticleEntity_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleEntity" ADD CONSTRAINT "ArticleEntity_entityId_fkey" FOREIGN KEY ("entityId") REFERENCES "Entity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Article" ADD CONSTRAINT "Article_clusterId_fkey" FOREIGN KEY ("clusterId") REFERENCES "ArticleCluster"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketImpact" ADD CONSTRAINT "MarketImpact_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketImpact" ADD CONSTRAINT "MarketImpact_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;
