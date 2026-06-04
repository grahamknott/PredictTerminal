"use client";

import { useEffect, useState } from "react";
import type {
  MarketSummaryDTO, MarketDetailDTO, FeedItemDTO, ArticleListItemDTO, ArticleDetailDTO,
} from "@/types/dto";

/* ------------------------------------------------------------------ *
 * hooks.ts — minimal fetch hooks (no extra deps). Swap for SWR or
 * react-query later if you want caching/revalidation for free.
 * ------------------------------------------------------------------ */

type State<T> = { data: T | null; loading: boolean; error: string | null };

function useFetch<T>(url: string | null): State<T> {
  const [state, setState] = useState<State<T>>({ data: null, loading: !!url, error: null });

  useEffect(() => {
    if (!url) return;
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fetch(url)
      .then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.json(); })
      .then((data) => { if (alive) setState({ data, loading: false, error: null }); })
      .catch((e) => { if (alive) setState({ data: null, loading: false, error: String(e) }); });
    return () => { alive = false; };
  }, [url]);

  return state;
}

export const useMarkets = (topic = "ALL") =>
  useFetch<MarketSummaryDTO[]>(`/api/markets?topic=${encodeURIComponent(topic)}`);

export const useMarketDetail = (id: string | null) =>
  useFetch<MarketDetailDTO>(id ? `/api/markets/${id}` : null);

export const useFeed = () => useFetch<FeedItemDTO[]>(`/api/feed`);

export const useArticles = (topic = "ALL") =>
  useFetch<ArticleListItemDTO[]>(`/api/articles?topic=${encodeURIComponent(topic)}`);

export const useArticle = (id: string | null) =>
  useFetch<ArticleDetailDTO>(id ? `/api/articles/${id}` : null);
