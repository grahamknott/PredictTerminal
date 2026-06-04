import Parser from "rss-parser";
import type { FeedSource, RawFeedItem } from "./types";
import type { Topic } from "@/lib/scoring/schema";

/* ------------------------------------------------------------------ *
 * feeds.ts — fetch + parse feeds into RawFeedItem[].
 *
 * Google News RSS is a cheap way to pull topic/entity coverage across
 * many outlets at once, which is exactly what corroboration needs.
 * Its links are redirects and the outlet name is in item.source / the
 * title suffix ("Headline - ESPN") — handled below.
 * ------------------------------------------------------------------ */

const parser = new Parser({
  customFields: { item: [["source", "sourceTag"], ["dc:creator", "creator"]] },
});

export function googleNewsUrl(query: string): string {
  return `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
}

/** Starter registry. Per-topic Google News searches + outlet RSS. Extend / load user feeds from DB. */
export const DEFAULT_FEEDS: FeedSource[] = [
  // Google News topic searches
  { id: "gn-nfl", kind: "googlenews", topic: "NFL", query: "NFL injury OR contract OR trade OR signing" },
  { id: "gn-nba", kind: "googlenews", topic: "NBA", query: "NBA trade OR injury OR signing OR playoffs" },
  { id: "gn-econ", kind: "googlenews", topic: "ECON", query: "Federal Reserve OR inflation OR rate decision" },
  { id: "gn-crypto", kind: "googlenews", topic: "CRYPTO", query: "bitcoin OR ethereum ETF OR SEC crypto" },
  { id: "gn-politics", kind: "googlenews", topic: "POLITICS", query: "Congress OR election OR government shutdown" },

  // Direct RSS — NFL
  { id: "espn-nfl", kind: "rss", topic: "NFL", url: "https://www.espn.com/espn/rss/nfl/news", sourceName: "ESPN" },
  { id: "nfl-news", kind: "rss", topic: "NFL", url: "https://www.nfl.com/rss/rsslanding?searchString=news", sourceName: "NFL.com" },
  { id: "pfr-news", kind: "rss", topic: "NFL", url: "https://www.profootballreference.com/friv/rss.cgi", sourceName: "Pro Football Reference" },
  { id: "pft-news", kind: "rss", topic: "NFL", url: "https://profootballtalk.nbcsports.com/feed/", sourceName: "Pro Football Talk" },
  { id: "cbs-nfl", kind: "rss", topic: "NFL", url: "https://www.cbssports.com/rss/headlines/nfl/", sourceName: "CBS Sports" },

  // Direct RSS — NBA
  { id: "espn-nba", kind: "rss", topic: "NBA", url: "https://www.espn.com/espn/rss/nba/news", sourceName: "ESPN" },
  { id: "cbs-nba", kind: "rss", topic: "NBA", url: "https://www.cbssports.com/rss/headlines/nba/", sourceName: "CBS Sports" },
];

/** Google News titles look like "Headline text - ESPN". Split off the outlet. */
function parseGoogleTitle(title: string): { title: string; source?: string } {
  const idx = title.lastIndexOf(" - ");
  if (idx > 0 && idx > title.length - 40) {
    return { title: title.slice(0, idx).trim(), source: title.slice(idx + 3).trim() };
  }
  return { title };
}

export async function fetchFeed(source: FeedSource): Promise<RawFeedItem[]> {
  const url = source.kind === "googlenews" ? googleNewsUrl(source.query ?? "") : source.url;
  if (!url) return [];

  const feed = await parser.parseURL(url);
  return (feed.items ?? []).map((it: any): RawFeedItem => {
    let title = it.title ?? "";
    let derivedSource: string | undefined =
      source.sourceName ??
      (typeof it.sourceTag === "string" ? it.sourceTag : it.sourceTag?._) ??
      undefined;

    if (source.kind === "googlenews") {
      const parsed = parseGoogleTitle(title);
      title = parsed.title;
      derivedSource = derivedSource ?? parsed.source;
    }

    return {
      feedId: source.id,
      topic: source.topic,
      title,
      link: it.link ?? "",
      guid: it.guid ?? it.id,
      pubDate: it.isoDate ?? it.pubDate,
      summary: it.contentSnippet ?? it.summary,
      content: it["content:encoded"] ?? it.content,
      author: it.creator ?? it.author,
      sourceName: derivedSource,
    };
  });
}

export async function fetchAll(sources: FeedSource[]): Promise<RawFeedItem[]> {
  const results = await Promise.allSettled(sources.map(fetchFeed));
  const items: RawFeedItem[] = [];
  for (const r of results) if (r.status === "fulfilled") items.push(...r.value);
  return items;
}
