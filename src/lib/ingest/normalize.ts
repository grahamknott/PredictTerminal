import { createHash } from "crypto";
import type { RawFeedItem, NormalizedArticle } from "./types";

/* ------------------------------------------------------------------ *
 * normalize.ts — turn raw feed items into canonical articles + the
 * helpers used for dedup/clustering.
 * ------------------------------------------------------------------ */

const sha = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 16);

const TRACKING = new Set(["fbclid", "gclid", "ref", "ref_src", "cmpid", "smid", "ito", "mc_cid", "mc_eid"]);

export function canonicalizeUrl(raw: string): string {
  try {
    const u = new URL(raw);
    for (const p of [...u.searchParams.keys()]) {
      const k = p.toLowerCase();
      if (k.startsWith("utm_") || TRACKING.has(k)) u.searchParams.delete(p);
    }
    u.hash = "";
    let s = u.toString();
    if (s.endsWith("/")) s = s.slice(0, -1);
    return s;
  } catch {
    return raw;
  }
}

export function stripHtml(html: string): string {
  return (html || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "to", "of", "in", "on", "for", "with",
  "is", "are", "was", "were", "be", "by", "at", "as", "his", "her", "its",
  "after", "over", "into", "from", "out", "up", "report", "reports", "says", "say",
]);

export function titleTokens(title: string): Set<string> {
  const toks = (title || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOPWORDS.has(t));
  return new Set(toks);
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

export function normalizeItem(it: RawFeedItem): NormalizedArticle | null {
  if (!it.title || !it.link) return null;

  const url = canonicalizeUrl(it.link);
  const source = (it.sourceName || hostOf(url) || "unknown").trim();
  const body = stripHtml(it.content || it.summary || "");
  const summary = stripHtml(it.summary || "").slice(0, 400);
  const publishedAt = it.pubDate ? new Date(it.pubDate).toISOString() : new Date().toISOString();

  const contentHash = sha(`${source}|${it.title}|${publishedAt.slice(0, 10)}`);
  const dedupKey = url || it.guid || contentHash;
  const id = sha(dedupKey);

  return {
    id,
    title: it.title.trim(),
    url,
    source,
    author: it.author ?? null,
    topic: it.topic,
    publishedAt,
    summary,
    body,
    contentHash,
    dedupKey,
    _tokens: titleTokens(it.title),
  };
}

function hostOf(url: string): string | null {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return null; }
}
