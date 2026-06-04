"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  Activity, TrendingUp, TrendingDown, Minus, Search, Bookmark, Clock, Wifi,
  ChevronRight, ChevronDown, Layers, AlertTriangle, ExternalLink, Newspaper,
  ArrowRight, ShieldCheck,
} from "lucide-react";
import { AreaChart, Area, ResponsiveContainer, YAxis, XAxis, Tooltip, CartesianGrid } from "recharts";
import { useMarkets, useMarketDetail, useFeed, useArticles, useArticle } from "@/lib/hooks";
import { WIN_HOURS } from "@/lib/format";
import type { MarketBubbleDTO, DirectionDTO } from "@/types/dto";

const C = {
  bg: "#070a0f", panel: "#0c1119", panel2: "#0f1622",
  line: "#1b2430", lineSoft: "#141b26",
  text: "#c7d2dd", textDim: "#6b7888", textFaint: "#48535f",
  bull: "#39d98a", bullDim: "#173d2e",
  bear: "#ff5d6c", bearDim: "#3d1820",
  neut: "#8a93a0", accent: "#f0b429", accentDim: "#3a2e0e", blue: "#4d8df6",
};
const mono = "ui-monospace, 'SF Mono', 'JetBrains Mono', Menlo, Consolas, monospace";
const sans = "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
const sign = (n: number) => (n > 0 ? `+${n}` : `${n}`);
const sigColor = (s: number) => (s >= 75 ? C.bull : s >= 55 ? C.accent : C.textDim);
const platAbbr = (p: string) => p === "polymarket" ? "PM" : p === "kalshi" ? "KAL" : p.slice(0, 3).toUpperCase();

const WIN_KEYS = ["1H", "6H", "24H", "7D", "30D", "ALL"];
const TOPICS = ["ALL", "NFL", "NBA", "ECON", "CRYPTO", "POLITICS", "TECH", "OTHER"];
const FEED_TOPICS = ["NFL", "NBA", "ECON", "CRYPTO", "POLITICS", "TECH"];

const DIR: Record<DirectionDTO, { c: string; bg: string; Icon: React.ElementType; label: string }> = {
  bullish: { c: C.bull, bg: C.bullDim, Icon: TrendingUp, label: "BULLISH" },
  bearish: { c: C.bear, bg: C.bearDim, Icon: TrendingDown, label: "BEARISH" },
  neutral: { c: C.neut, bg: "#1a212b", Icon: Minus, label: "NEUTRAL" },
};

function Pulse() {
  return (
    <span style={{ position: "relative", display: "inline-flex", width: 9, height: 9 }}>
      <span style={{ position: "absolute", inset: 0, borderRadius: 99, background: C.bull, opacity: 0.5, animation: "pt-ping 1.6s cubic-bezier(0,0,.2,1) infinite" }} />
      <span style={{ position: "relative", width: 9, height: 9, borderRadius: 99, background: C.bull }} />
    </span>
  );
}

function Metric({ label, value, color }: { label: string; value: number | string; color?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <span style={{ fontFamily: mono, fontSize: 10, letterSpacing: 1, color: C.textFaint }}>{label}</span>
      <span style={{ fontFamily: mono, fontSize: 15, fontWeight: 600, color: color ?? C.text }}>{value}</span>
    </div>
  );
}

function GapBar({ gap, label = "IMPLIED Δ" }: { gap: [number, number]; label?: string }) {
  const neg = gap[1] <= 0; const c = neg ? C.bear : C.bull;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <span style={{ fontFamily: mono, fontSize: 11, letterSpacing: 1, color: C.accent, whiteSpace: "nowrap" }}>{label}</span>
      <div style={{ flex: 1, height: 5, background: C.lineSoft, borderRadius: 2, position: "relative", overflow: "hidden" }}>
        <div style={{ position: "absolute", top: 0, bottom: 0, left: neg ? "auto" : "50%", right: neg ? "50%" : "auto", width: `${Math.min(Math.abs(gap[1]) * 5, 50)}%`, background: c, opacity: 0.8 }} />
        <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 1, background: C.line }} />
      </div>
      <span style={{ fontFamily: mono, fontSize: 13, fontWeight: 700, color: c, whiteSpace: "nowrap" }}>{sign(gap[0])}% to {sign(gap[1])}%</span>
    </div>
  );
}

function DirBadge({ dir, sm }: { dir: DirectionDTO; sm?: boolean }) {
  const d = DIR[dir];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, background: d.bg, color: d.c, fontFamily: mono, fontSize: sm ? 10 : 11, letterSpacing: 1, padding: sm ? "2px 7px" : "3px 9px", borderRadius: 3, fontWeight: 700 }}>
      <d.Icon size={sm ? 10 : 12} /> {d.label}
    </span>
  );
}

function Bubble({ market, onJump }: { market: MarketBubbleDTO; onJump: (id: string) => void }) {
  const change = market.lastChange ?? 0;
  return (
    <button onClick={(e) => { e.stopPropagation(); onJump(market.id); }}
      style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 7, background: C.panel2, color: C.text, border: `1px solid ${C.line}`, borderRadius: 99, padding: "5px 12px 5px 13px", fontFamily: mono, fontSize: 12 }}
      onMouseEnter={(e) => { e.currentTarget.style.borderColor = C.accent; e.currentTarget.style.color = C.accent; }}
      onMouseLeave={(e) => { e.currentTarget.style.borderColor = C.line; e.currentTarget.style.color = C.text; }}>
      <span style={{ width: 6, height: 6, borderRadius: 99, background: change >= 0 ? C.bull : C.bear, flexShrink: 0 }} />
      <span style={{ maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{market.title}</span>
      <span style={{ color: C.textFaint }}>{market.currentProbability}%</span>
      <ArrowRight size={12} style={{ opacity: 0.6 }} />
    </button>
  );
}

function MiniBar({ label, val, color }: { label: string; val: number; color: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 7 }}>
      <span style={{ fontFamily: mono, fontSize: 11, letterSpacing: 1, color: C.textFaint, width: 52 }}>{label}</span>
      <div style={{ flex: 1, height: 5, background: C.lineSoft, borderRadius: 2, overflow: "hidden" }}>
        <div style={{ width: `${val}%`, height: "100%", background: color, opacity: 0.85 }} />
      </div>
      <span style={{ fontFamily: mono, fontSize: 12, color: C.text, width: 26, textAlign: "right" }}>{val}</span>
    </div>
  );
}

export default function PredictTerminal() {
  const [mode, setMode] = useState<"research" | "predict">("research");
  const [topic, setTopic] = useState("ALL");
  const [feedTopics, setFeedTopics] = useState<string[]>(FEED_TOPICS);
  const [selected, setSelected] = useState<string | null>(null);
  const [articleId, setArticleId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [win, setWin] = useState("24H");
  const [tlSort, setTlSort] = useState<"impact" | "latest">("impact");
  const [tlOpen, setTlOpen] = useState<string | null>(null);

  const { data: markets } = useMarkets("ALL");
  const { data: marketDetail, loading: detailLoading, error: detailError } = useMarketDetail(selected);
  const { data: feed } = useFeed();
  const { data: articles } = useArticles(topic);
  const { data: article, loading: articleLoading } = useArticle(articleId);

  useEffect(() => {
    if (markets?.length && !selected) setSelected(markets[0].id);
  }, [markets, selected]);

  useEffect(() => {
    if (articles?.length && !articleId) setArticleId(articles[0].id);
  }, [articles, articleId]);

  const jump = (id: string) => { setSelected(id); setMode("predict"); };
  const openArticle = (id: string) => { setArticleId(id); setMode("research"); };
  const toggleFeed = (t: string) => setFeedTopics((s) => s.includes(t) ? s.filter((x) => x !== t) : [...s, t]);

  const filteredArticles = useMemo(() =>
    (articles ?? []).filter((a) =>
      !query || a.headline.toLowerCase().includes(query.toLowerCase()) || a.preview.toLowerCase().includes(query.toLowerCase())
    ), [articles, query]);

  const groupedFeed = useMemo(() => {
    const out = new Map<string, NonNullable<typeof feed>>();
    for (const t of FEED_TOPICS) {
      const items = (feed ?? []).filter((f) => f.topic === t && feedTopics.includes(t));
      if (items.length) out.set(t, items);
    }
    return out;
  }, [feed, feedTopics]);

  const chartResult = useMemo(() => {
    const history = marketDetail?.priceHistory ?? [];
    if (!history.length) return { data: [], start: 0, end: 0, change: 0, windowLabel: "" };
    const hours = WIN_HOURS[win] ?? 24;
    const cutoff = Date.now() - hours * 3_600_000;
    const inWin = hours === Infinity ? history : history.filter((p) => new Date(p.t).getTime() >= cutoff);
    const series = inWin.length >= 2 ? inWin : history.slice(-Math.min(history.length, 50));
    const data = series.map((p) => ({ t: p.t, v: p.v, ms: new Date(p.t).getTime() }));
    const start = data[0]?.v ?? 0;
    const end = data[data.length - 1]?.v ?? 0;
    const actualHours = data.length > 1 ? (data[data.length - 1].ms - data[0].ms) / 3_600_000 : 0;
    const windowLabel = inWin.length < 2 ? `showing ${Math.round(actualHours)}h (insufficient data for ${win})` : "";
    return { data, start, end, change: Math.round((end - start) * 10) / 10, windowLabel };
  }, [marketDetail, win]);

  const timeline = useMemo(() => {
    if (!marketDetail?.timeline) return [];
    return [...marketDetail.timeline].sort((a, b) =>
      tlSort === "impact"
        ? b.signalScore - a.signalScore
        : new Date(a.scoredAt).getTime() - new Date(b.scoredAt).getTime()
    );
  }, [marketDetail, tlSort]);

  const ticker = [...(markets ?? []), ...(markets ?? [])];
  const mkt = marketDetail;
  const signal = mkt?.signal ?? { bullish: 0, bearish: 0, neutral: 0 };

  return (
    <div style={{ background: C.bg, color: C.text, fontFamily: sans, height: "100vh", overflow: "hidden", display: "flex", flexDirection: "column" }}>
      <style>{`
        @keyframes pt-ping { 75%,100% { transform: scale(2.4); opacity: 0; } }
        @keyframes pt-marq { from { transform: translateX(0); } to { transform: translateX(-50%); } }
        .pt-row:hover { background: ${C.panel2} !important; }
        .pt-card:hover { border-color: ${C.line} !important; background: ${C.panel2} !important; }
        .pt-imp:hover { background: ${C.panel2} !important; }
        .pt-scroll::-webkit-scrollbar { width: 8px; height: 8px; }
        .pt-scroll::-webkit-scrollbar-thumb { background: ${C.line}; border-radius: 4px; }
        .pt-scroll::-webkit-scrollbar-track { background: transparent; }
      `}</style>

      {/* ── TOP BAR ── */}
      <div style={{ flexShrink: 0, display: "flex", alignItems: "center", height: 48, borderBottom: `1px solid ${C.line}`, background: C.panel, padding: "0 16px", gap: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Layers size={18} color={C.accent} />
          <span style={{ fontFamily: mono, fontWeight: 700, letterSpacing: 1.5, fontSize: 14 }}>PREDICT<span style={{ color: C.accent }}>TERMINAL</span></span>
        </div>
        <div style={{ display: "flex", background: C.bg, border: `1px solid ${C.line}`, borderRadius: 6, padding: 2, gap: 2 }}>
          {([["research", "RESEARCH", Newspaper], ["predict", "PREDICT", Activity]] as const).map(([k, label, Ico]) => {
            const on = mode === k;
            return (
              <button key={k} onClick={() => setMode(k)}
                style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 6, border: "none", borderRadius: 4, padding: "6px 14px", fontFamily: mono, fontSize: 11, letterSpacing: 1.5, fontWeight: 700, background: on ? C.accentDim : "transparent", color: on ? C.accent : C.textDim }}>
                <Ico size={13} /> {label}
              </button>
            );
          })}
        </div>
        <div style={{ flex: 1, overflow: "hidden", maskImage: "linear-gradient(90deg,transparent,#000 6%,#000 94%,transparent)" }}>
          <div style={{ display: "flex", gap: 30, whiteSpace: "nowrap", animation: "pt-marq 160s linear infinite", width: "max-content" }}>
            {ticker.map((m, i) => {
              const chg = m.lastChange ?? 0;
              return (
                <span key={i} style={{ fontFamily: mono, fontSize: 12, color: C.textDim }}>
                  <span style={{ color: C.textFaint }}>{platAbbr(m.platform)}</span>{" "}
                  {m.title.split(" ").slice(0, 3).join(" ").toUpperCase()}{" "}
                  <span style={{ color: C.text }}>{m.currentProbability}%</span>{" "}
                  <span style={{ color: chg >= 0 ? C.bull : C.bear }}>{chg >= 0 ? "▲" : "▼"}{Math.abs(chg)}</span>
                </span>
              );
            })}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontFamily: mono, fontSize: 12, color: C.textDim }}>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}><Pulse /> LIVE</span>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}><Wifi size={13} /> PM·KAL</span>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}><Clock size={13} /></span>
        </div>
      </div>

      {/* ════ RESEARCH ════ */}
      {mode === "research" && (
        <div style={{ flex: 1, display: "grid", gridTemplateColumns: "200px 420px 1fr", minHeight: 0 }}>
          {/* interests */}
          <div className="pt-scroll" style={{ borderRight: `1px solid ${C.line}`, background: C.panel, overflowY: "auto" }}>
            <div style={{ padding: "13px 16px 11px", borderBottom: `1px solid ${C.lineSoft}`, display: "flex", alignItems: "center", gap: 8 }}>
              <Bookmark size={14} color={C.textDim} />
              <span style={{ fontFamily: mono, fontSize: 11, letterSpacing: 1.5, color: C.textDim }}>YOUR INTERESTS</span>
            </div>
            {TOPICS.map((t) => {
              const on = topic === t;
              return (
                <div key={t} className="pt-row" onClick={() => setTopic(t)}
                  style={{ cursor: "pointer", padding: "12px 16px", borderBottom: `1px solid ${C.lineSoft}`, borderLeft: on ? `3px solid ${C.accent}` : "3px solid transparent", background: on ? C.panel2 : "transparent", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontFamily: mono, fontSize: 13, letterSpacing: 1, color: on ? C.accent : C.text }}>{t}</span>
                </div>
              );
            })}
          </div>

          {/* article list */}
          <div style={{ display: "flex", flexDirection: "column", borderRight: `1px solid ${C.line}`, background: C.bg, overflow: "hidden" }}>
            <div style={{ flexShrink: 0, padding: "11px 16px", borderBottom: `1px solid ${C.line}`, display: "flex", alignItems: "center", gap: 10 }}>
              <Newspaper size={14} color={C.accent} />
              <span style={{ fontFamily: mono, fontSize: 11, letterSpacing: 1.5 }}>RESEARCH FEED</span>
              <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6, border: `1px solid ${C.line}`, borderRadius: 4, padding: "5px 10px", background: C.panel }}>
                <Search size={13} color={C.textFaint} />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="search"
                  style={{ background: "transparent", border: "none", outline: "none", color: C.text, fontFamily: mono, fontSize: 12, width: 100 }} />
              </div>
            </div>
            <div className="pt-scroll" style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
              {filteredArticles.length === 0 && (
                <div style={{ color: C.textFaint, fontFamily: mono, fontSize: 13, textAlign: "center", marginTop: 40 }}>NO ARTICLES</div>
              )}
              {filteredArticles.map((a) => {
                const on = a.id === articleId;
                return (
                  <div key={a.id} className="pt-card" onClick={() => setArticleId(a.id)}
                    style={{ cursor: "pointer", padding: "15px 17px", borderBottom: `1px solid ${C.lineSoft}`, borderLeft: on ? `3px solid ${C.accent}` : "3px solid transparent", background: on ? C.panel2 : "transparent" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                      <span style={{ fontFamily: mono, fontSize: 10, letterSpacing: 1, color: C.textFaint, border: `1px solid ${C.line}`, padding: "2px 6px", borderRadius: 2 }}>{a.topic}</span>
                      <span style={{ fontFamily: mono, fontSize: 12, color: C.textDim }}>{a.source}</span>
                      <DirBadge dir={a.primaryDirection} sm />
                      <span style={{ marginLeft: "auto", fontFamily: mono, fontSize: 11, color: C.textFaint }}>{a.time}</span>
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.35, color: C.text, marginBottom: 7 }}>{a.headline}</div>
                    <div style={{ fontSize: 13, lineHeight: 1.5, color: C.textDim, marginBottom: 11 }}>{a.preview}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {a.impacts.slice(0, 3).map((x) => <Bubble key={x.id} market={x} onJump={jump} />)}
                      {a.impacts.length > 3 && <span style={{ fontFamily: mono, fontSize: 11, color: C.textFaint, alignSelf: "center" }}>+{a.impacts.length - 3}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* reading pane */}
          <div className="pt-scroll" style={{ background: C.panel, overflowY: "auto" }}>
            {articleLoading && (
              <div style={{ color: C.textFaint, fontFamily: mono, fontSize: 13, textAlign: "center", marginTop: 40 }}>LOADING…</div>
            )}
            {!articleLoading && article && (
              <div style={{ padding: "20px 26px 28px", maxWidth: 760 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
                  <span style={{ fontFamily: mono, fontSize: 10, letterSpacing: 1, color: C.accent, background: C.accentDim, padding: "3px 8px", borderRadius: 2 }}>{article.topic}</span>
                  <span style={{ fontFamily: mono, fontSize: 13, color: C.textDim }}>{article.source}</span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: mono, fontSize: 12, color: sigColor(article.credibility) }}><ShieldCheck size={13} /> CRED {article.credibility}</span>
                  <span style={{ fontFamily: mono, fontSize: 12, color: C.textFaint }}>· {article.time} ago</span>
                  {article.url && (
                    <a href={article.url} target="_blank" rel="noopener noreferrer"
                      style={{ marginLeft: "auto", cursor: "pointer", display: "flex", alignItems: "center", gap: 6, background: "transparent", color: C.textDim, border: `1px solid ${C.line}`, borderRadius: 4, padding: "5px 11px", fontFamily: mono, fontSize: 11, letterSpacing: 1, textDecoration: "none" }}>
                      <ExternalLink size={12} /> OPEN ORIGINAL
                    </a>
                  )}
                </div>
                <h1 style={{ fontSize: 26, lineHeight: 1.25, fontWeight: 700, margin: "0 0 16px" }}>{article.headline}</h1>
                <div style={{ fontSize: 15, lineHeight: 1.65, color: C.textDim, fontStyle: "italic", borderLeft: `2px solid ${C.line}`, paddingLeft: 14, marginBottom: 20 }}>{article.preview}</div>
                {article.body.map((p, i) => <p key={i} style={{ fontSize: 15, lineHeight: 1.78, margin: "0 0 16px" }}>{p}</p>)}

                {article.impacts.length > 0 && (
                  <div style={{ marginTop: 26, marginBottom: 20 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      <Activity size={14} color={C.accent} />
                      <span style={{ fontFamily: mono, fontSize: 12, letterSpacing: 1.5 }}>THIS ARTICLE'S IMPLIED-RANGE IMPACT</span>
                    </div>
                    <div style={{ fontSize: 12, color: C.textFaint, marginBottom: 14 }}>Estimated shift in each market's implied range from this article alone — not a probability of the outcome, and not a recommendation to trade.</div>
                    {article.impacts.map((x) => {
                      const lo = Math.round(x.currentProbability + x.gap[0]);
                      const hi = Math.round(x.currentProbability + x.gap[1]);
                      return (
                        <div key={x.marketId} className="pt-imp" onClick={() => jump(x.marketId)}
                          style={{ cursor: "pointer", background: C.bg, border: `1px solid ${C.lineSoft}`, borderRadius: 8, padding: "14px 16px", marginBottom: 10 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 10 }}>
                            <span style={{ fontFamily: mono, fontSize: 10, letterSpacing: 1, color: C.textFaint, border: `1px solid ${C.line}`, padding: "2px 5px", borderRadius: 2 }}>{platAbbr(x.platform)}</span>
                            <span style={{ fontSize: 14, fontWeight: 600 }}>{x.title}</span>
                            <ChevronRight size={15} color={C.textFaint} style={{ marginLeft: "auto" }} />
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 11, marginBottom: 11, fontFamily: mono }}>
                            <span style={{ fontSize: 13, color: C.textDim }}>price <b style={{ color: C.text }}>{x.currentProbability}%</b></span>
                            <ArrowRight size={13} color={C.textFaint} />
                            <span style={{ fontSize: 13, color: C.textDim }}>implied <b style={{ color: C.accent }}>{lo}%–{hi}%</b></span>
                            <div style={{ marginLeft: "auto", display: "flex", gap: 18 }}>
                              <Metric label="CONF" value={x.confidence} color={x.confidence >= 80 ? C.bull : x.confidence >= 65 ? C.accent : C.textDim} />
                              <Metric label="REL" value={x.relevance} />
                              <Metric label="IMP" value={sign(x.impact)} color={x.impact > 0 ? C.bull : x.impact < 0 ? C.bear : C.neut} />
                            </div>
                          </div>
                          <GapBar gap={x.gap} />
                          <div style={{ fontSize: 13, lineHeight: 1.55, color: C.textDim, marginTop: 11 }}>{x.reasoning}</div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div style={{ borderTop: `1px solid ${C.line}`, paddingTop: 17 }}>
                  <span style={{ fontFamily: mono, fontSize: 11, letterSpacing: 1.5, color: C.textDim }}>RELATED MARKETS — JUMP TO PREDICT</span>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 9, marginTop: 13 }}>
                    {article.impacts.map((x) => (
                      <Bubble key={x.marketId} market={{ id: x.marketId, title: x.title, currentProbability: x.currentProbability, lastChange: null }} onJump={jump} />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ════ PREDICT ════ */}
      {mode === "predict" && (
        <div style={{ flex: 1, display: "grid", gridTemplateColumns: "260px 1fr 400px", minHeight: 0 }}>
          {/* watchlist */}
          <div className="pt-scroll" style={{ borderRight: `1px solid ${C.line}`, background: C.panel, overflowY: "auto" }}>
            <div style={{ padding: "13px 15px 11px", borderBottom: `1px solid ${C.lineSoft}`, display: "flex", alignItems: "center", gap: 8 }}>
              <Bookmark size={14} color={C.textDim} />
              <span style={{ fontFamily: mono, fontSize: 11, letterSpacing: 1.5, color: C.textDim }}>WATCHLIST</span>
              <span style={{ marginLeft: "auto", fontFamily: mono, fontSize: 11, color: C.textFaint }}>{markets?.length ?? 0}</span>
            </div>
            {(markets ?? []).map((m) => {
              const on = m.id === selected;
              const chg = m.lastChange ?? 0;
              const sparkData = m.sparkline.map((v, i) => ({ i, v }));
              return (
                <div key={m.id} className="pt-row" onClick={() => setSelected(m.id)}
                  style={{ cursor: "pointer", padding: "11px 15px", borderBottom: `1px solid ${C.lineSoft}`, borderLeft: on ? `3px solid ${C.accent}` : "3px solid transparent", background: on ? C.panel2 : "transparent" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
                    <span style={{ fontFamily: mono, fontSize: 10, letterSpacing: 1, color: C.textFaint, border: `1px solid ${C.line}`, padding: "2px 5px", borderRadius: 2 }}>{platAbbr(m.platform)} · {m.topic}</span>
                    <span style={{ fontFamily: mono, fontSize: 12, color: chg >= 0 ? C.bull : C.bear }}>{sign(chg)}</span>
                  </div>
                  <div style={{ fontSize: 13, lineHeight: 1.35, color: on ? C.text : C.textDim, marginBottom: 8 }}>{m.title}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontFamily: mono, fontSize: 19, fontWeight: 600 }}>{m.currentProbability}<span style={{ fontSize: 12, color: C.textFaint }}>%</span></span>
                    {sparkData.length > 1 && (
                      <div style={{ flex: 1, height: 22 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={sparkData}>
                            <YAxis hide domain={["dataMin-4", "dataMax+4"]} />
                            <Area type="monotone" dataKey="v" stroke={chg >= 0 ? C.bull : C.bear} strokeWidth={1.5} fill="transparent" dot={false} isAnimationActive={false} />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* feed */}
          <div style={{ display: "flex", flexDirection: "column", background: C.bg, minWidth: 0, overflow: "hidden" }}>
            <div style={{ flexShrink: 0, padding: "11px 18px", borderBottom: `1px solid ${C.line}`, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <Activity size={14} color={C.accent} />
              <span style={{ fontFamily: mono, fontSize: 11, letterSpacing: 1.5 }}>MARKET IMPACT FEED</span>
              <div style={{ display: "flex", gap: 5, marginLeft: 4 }}>
                <button onClick={() => setFeedTopics(FEED_TOPICS)}
                  style={{ cursor: "pointer", background: feedTopics.length === FEED_TOPICS.length ? C.accentDim : "transparent", color: feedTopics.length === FEED_TOPICS.length ? C.accent : C.textFaint, border: `1px solid ${feedTopics.length === FEED_TOPICS.length ? C.accent : C.line}`, borderRadius: 3, padding: "4px 10px", fontFamily: mono, fontSize: 10, letterSpacing: 1 }}>ALL</button>
                {FEED_TOPICS.map((t) => {
                  const on = feedTopics.includes(t);
                  return (
                    <button key={t} onClick={() => toggleFeed(t)}
                      style={{ cursor: "pointer", background: on ? C.accentDim : "transparent", color: on ? C.accent : C.textFaint, border: `1px solid ${on ? C.accent : C.line}`, borderRadius: 3, padding: "4px 10px", fontFamily: mono, fontSize: 10, letterSpacing: 1 }}>{t}</button>
                  );
                })}
              </div>
            </div>
            <div className="pt-scroll" style={{ flex: 1, overflowY: "auto", minHeight: 0 }}>
              {groupedFeed.size === 0 && (
                <div style={{ color: C.textFaint, fontFamily: mono, fontSize: 13, textAlign: "center", marginTop: 40 }}>
                  {feedTopics.length === 0 ? "SELECT AN INTEREST ABOVE" : "NO FEED DATA"}
                </div>
              )}
              {[...groupedFeed.entries()].map(([t, items]) => (
                <div key={t}>
                  <div style={{ position: "sticky", top: 0, zIndex: 2, background: C.bg, borderBottom: `1px solid ${C.line}`, padding: "8px 18px", display: "flex", alignItems: "center", gap: 9 }}>
                    <span style={{ fontFamily: mono, fontSize: 11, letterSpacing: 2, color: C.accent }}>{t}</span>
                    <span style={{ fontFamily: mono, fontSize: 10, color: C.textFaint }}>{items.length}</span>
                  </div>
                  <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
                    {items.map((a) => (
                      <div key={a.articleId} className="pt-card" onClick={() => { if (a.impacts[0]) setSelected(a.impacts[0].id); }}
                        style={{ cursor: "pointer", background: C.panel, border: `1px solid ${C.lineSoft}`, borderRadius: 8, padding: "14px 16px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 8 }}>
                          <DirBadge dir={a.direction} />
                          <span style={{ fontFamily: mono, fontSize: 12, color: C.textDim }}>{a.source}</span>
                          <span style={{ fontFamily: mono, fontSize: 11, color: sigColor(a.credibility) }}>CRED {a.credibility}</span>
                          <span style={{ marginLeft: "auto", fontFamily: mono, fontSize: 11, color: C.textFaint }}>{a.time} ago</span>
                        </div>
                        <div style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.35, marginBottom: 12 }}>{a.headline}</div>
                        <div style={{ display: "flex", gap: 26, marginBottom: 13 }}>
                          <Metric label="CONF" value={a.confidence} color={a.confidence >= 80 ? C.bull : a.confidence >= 65 ? C.accent : C.textDim} />
                          <Metric label="REL" value={a.relevance} />
                          <Metric label="IMPACT" value={sign(a.impact)} color={a.impact > 0 ? C.bull : a.impact < 0 ? C.bear : C.neut} />
                        </div>
                        <div style={{ marginBottom: 13 }}><GapBar gap={a.gap} /></div>
                        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                          <span style={{ fontFamily: mono, fontSize: 10, color: C.textFaint, letterSpacing: 1 }}>IMPACTS</span>
                          {a.impacts.map((x) => <Bubble key={x.id} market={x} onJump={(id) => setSelected(id)} />)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* market detail */}
          <div className="pt-scroll" style={{ borderLeft: `1px solid ${C.line}`, background: C.panel, overflowY: "auto" }}>
            {detailLoading && !mkt && (
              <div style={{ color: C.textFaint, fontFamily: mono, fontSize: 13, textAlign: "center", marginTop: 40 }}>LOADING…</div>
            )}
            {detailError && (
              <div style={{ color: C.bear, fontFamily: mono, fontSize: 12, textAlign: "center", marginTop: 40, padding: "0 20px" }}>ERROR: {detailError}</div>
            )}
            {!detailLoading && !detailError && !mkt && (
              <div style={{ color: C.textFaint, fontFamily: mono, fontSize: 13, textAlign: "center", marginTop: 40 }}>SELECT A MARKET</div>
            )}
            {mkt && (
              <>
                <div style={{ padding: "14px 17px", borderBottom: `1px solid ${C.lineSoft}` }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                    <span style={{ fontFamily: mono, fontSize: 10, letterSpacing: 1, color: C.textFaint, border: `1px solid ${C.line}`, padding: "2px 6px", borderRadius: 2 }}>{platAbbr(mkt.platform)} · {mkt.topic}</span>
                    <span style={{ fontFamily: mono, fontSize: 10, color: C.textFaint }}>MARKET DETAIL</span>
                  </div>
                  <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.3, marginBottom: 14 }}>{mkt.title}</div>
                  <div style={{ display: "flex", alignItems: "flex-end", gap: 12, marginBottom: 5 }}>
                    <span style={{ fontFamily: mono, fontSize: 44, fontWeight: 700, lineHeight: 1 }}>{mkt.currentProbability}<span style={{ fontSize: 18, color: C.textFaint }}>%</span></span>
                    <span style={{ fontFamily: mono, fontSize: 16, color: chartResult.change >= 0 ? C.bull : C.bear, marginBottom: 5 }}>
                      {chartResult.change >= 0 ? "▲ " : "▼ "}{sign(chartResult.change)} <span style={{ color: C.textFaint, fontSize: 12 }}>({win})</span>
                    </span>
                  </div>
                  <div style={{ fontFamily: mono, fontSize: 11, color: C.textFaint, marginBottom: 2 }}>
                    {chartResult.start}% → {mkt.currentProbability}%
                    {chartResult.data.length > 1 && (
                      <span style={{ marginLeft: 8, color: C.textFaint }}>
                        {new Date(chartResult.data[0].t).toLocaleDateString()} – {new Date(chartResult.data[chartResult.data.length - 1].t).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  {chartResult.windowLabel && (
                    <div style={{ fontFamily: mono, fontSize: 10, color: C.accent, marginBottom: 4 }}>⚠ {chartResult.windowLabel}</div>
                  )}
                  <div style={{ display: "flex", gap: 4, margin: "8px 0 10px" }}>
                    {WIN_KEYS.map((k) => (
                      <button key={k} onClick={() => setWin(k)}
                        style={{ cursor: "pointer", flex: 1, background: win === k ? C.accentDim : "transparent", color: win === k ? C.accent : C.textDim, border: `1px solid ${win === k ? C.accent : C.line}`, borderRadius: 3, padding: "5px 0", fontFamily: mono, fontSize: 10, letterSpacing: 0.5 }}>{k}</button>
                    ))}
                  </div>
                  {chartResult.data.length > 1 ? (
                    <div style={{ height: 110 }}>
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={chartResult.data} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
                          <defs>
                            <linearGradient id="cg" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor={chartResult.change >= 0 ? C.bull : C.bear} stopOpacity={0.3} />
                              <stop offset="100%" stopColor={chartResult.change >= 0 ? C.bull : C.bear} stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid vertical={false} stroke={C.lineSoft} strokeDasharray="3 3" />
                          <XAxis dataKey="t" hide />
                          <YAxis hide domain={["dataMin - 2", "dataMax + 2"]} />
                          <Tooltip
                            cursor={{ stroke: C.textFaint, strokeWidth: 1, strokeDasharray: "4 2" }}
                            content={({ active, payload }) => {
                              if (!active || !payload?.length) return null;
                              const { t, v } = payload[0].payload;
                              const d = new Date(t);
                              return (
                                <div style={{ background: C.panel2, border: `1px solid ${C.line}`, borderRadius: 5, padding: "7px 12px", fontFamily: mono }}>
                                  <div style={{ fontSize: 11, color: C.textFaint, marginBottom: 3 }}>
                                    {d.toLocaleDateString()} {d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                                  </div>
                                  <div style={{ fontSize: 18, fontWeight: 700, color: chartResult.change >= 0 ? C.bull : C.bear }}>{v}%</div>
                                </div>
                              );
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="v"
                            stroke={chartResult.change >= 0 ? C.bull : C.bear}
                            strokeWidth={2}
                            fill="url(#cg)"
                            dot={false}
                            activeDot={{ r: 4, fill: chartResult.change >= 0 ? C.bull : C.bear, stroke: C.panel, strokeWidth: 2 }}
                            isAnimationActive={false}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div style={{ height: 110, display: "flex", alignItems: "center", justifyContent: "center", color: C.textFaint, fontFamily: mono, fontSize: 12, border: `1px solid ${C.lineSoft}`, borderRadius: 6 }}>
                      NO PRICE HISTORY
                    </div>
                  )}
                </div>

                <div style={{ padding: "14px 17px", borderBottom: `1px solid ${C.lineSoft}` }}>
                  <div style={{ fontFamily: mono, fontSize: 10, letterSpacing: 1.5, color: C.textDim, marginBottom: 11 }}>SIGNAL SUMMARY</div>
                  <div style={{ display: "flex", gap: 9 }}>
                    {([["BULL", signal.bullish, C.bull, C.bullDim], ["BEAR", signal.bearish, C.bear, C.bearDim], ["NEUT", signal.neutral, C.neut, "#1a212b"]] as const).map(([l, n, c, b]) => (
                      <div key={l} style={{ flex: 1, background: b, border: `1px solid ${C.lineSoft}`, borderRadius: 6, padding: "11px 0", textAlign: "center" }}>
                        <div style={{ fontFamily: mono, fontSize: 24, fontWeight: 700, color: c }}>{n}</div>
                        <div style={{ fontFamily: mono, fontSize: 10, letterSpacing: 1, color: C.textFaint }}>{l}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ padding: "14px 17px", borderBottom: `1px solid ${C.lineSoft}` }}>
                  <div style={{ fontFamily: mono, fontSize: 10, letterSpacing: 1.5, color: C.textDim, marginBottom: 11 }}>IMPLIED RANGE</div>
                  <div style={{ background: C.bg, border: `1px solid ${C.line}`, borderRadius: 7, padding: "13px 14px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10, fontFamily: mono, fontSize: 13 }}>
                      <span style={{ color: C.textDim }}>Market price</span>
                      <span style={{ fontWeight: 600 }}>{mkt.currentProbability}%</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 13, fontFamily: mono, fontSize: 13 }}>
                      <span style={{ color: C.textDim }}>Implied range</span>
                      <span style={{ color: C.accent, fontWeight: 600 }}>{mkt.impliedRange[0]}%–{mkt.impliedRange[1]}%</span>
                    </div>
                    <GapBar gap={mkt.gap} />
                    <div style={{ display: "flex", gap: 7, marginTop: 13, color: C.textFaint }}>
                      <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                      <span style={{ fontSize: 11, lineHeight: 1.5 }}>Estimate of information not yet priced in — not a probability of the outcome, and not a recommendation to trade.</span>
                    </div>
                  </div>
                </div>

                <div style={{ padding: "14px 17px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 14 }}>
                    <span style={{ fontFamily: mono, fontSize: 10, letterSpacing: 1.5, color: C.textDim }}>EVENT TIMELINE</span>
                    <div style={{ marginLeft: "auto", display: "flex", border: `1px solid ${C.line}`, borderRadius: 4, overflow: "hidden" }}>
                      {([["impact", "IMPACT"], ["latest", "LATEST"]] as const).map(([k, l]) => (
                        <button key={k} onClick={() => setTlSort(k)}
                          style={{ cursor: "pointer", background: tlSort === k ? C.accentDim : "transparent", color: tlSort === k ? C.accent : C.textDim, border: "none", padding: "4px 11px", fontFamily: mono, fontSize: 10, letterSpacing: 1 }}>{l}</button>
                      ))}
                    </div>
                  </div>

                  {timeline.length === 0 && (
                    <div style={{ color: C.textFaint, fontFamily: mono, fontSize: 12, textAlign: "center", marginTop: 20 }}>NO EVENTS YET</div>
                  )}

                  {timeline.map((item, i) => {
                    const d = DIR[item.direction];
                    const open = tlOpen === item.articleId;
                    return (
                      <div key={item.articleId} style={{ display: "flex", gap: 11, paddingBottom: i === timeline.length - 1 ? 0 : 14 }}>
                        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                          <span style={{ width: 10, height: 10, borderRadius: 99, background: d.c, marginTop: 4, flexShrink: 0 }} />
                          {i !== timeline.length - 1 && <span style={{ width: 1, flex: 1, background: C.line, marginTop: 4 }} />}
                        </div>
                        <div style={{ flex: 1, background: open ? C.bg : "transparent", border: `1px solid ${open ? C.line : "transparent"}`, borderRadius: 7, padding: open ? "11px 13px" : "0", marginTop: open ? -2 : 0 }}>
                          <div onClick={() => setTlOpen(open ? null : item.articleId)} style={{ cursor: "pointer", display: "flex", alignItems: "flex-start", gap: 9 }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ display: "flex", gap: 8, marginBottom: 4, alignItems: "center" }}>
                                <span style={{ fontFamily: mono, fontSize: 11, color: d.c, letterSpacing: 1 }}>{d.label}</span>
                                <span style={{ fontFamily: mono, fontSize: 11, color: C.textFaint }}>{item.time} · {item.source}</span>
                              </div>
                              <div style={{ fontSize: 13, lineHeight: 1.4, color: C.textDim }}>{item.headline}</div>
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", minWidth: 44 }}>
                              <span style={{ fontFamily: mono, fontSize: 18, fontWeight: 700, color: sigColor(item.signalScore), lineHeight: 1 }}>{item.signalScore}</span>
                              <span style={{ fontFamily: mono, fontSize: 9, letterSpacing: 1, color: C.textFaint }}>SIGNAL</span>
                            </div>
                            {open ? <ChevronDown size={14} color={C.textFaint} /> : <ChevronRight size={14} color={C.textFaint} />}
                          </div>

                          {open && (
                            <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${C.lineSoft}` }}>
                              <MiniBar label="CRED" val={item.breakdown.cred} color={C.blue} />
                              <MiniBar label="IMPACT" val={item.breakdown.impact} color={C.accent} />
                              <MiniBar label="CONF" val={item.breakdown.confidence} color={C.textDim} />
                              <MiniBar label="REL" val={item.breakdown.relevance} color={C.textDim} />
                              <div style={{ fontFamily: mono, fontSize: 10, color: C.textFaint, marginTop: 8 }}>SIGNAL = 0.30·CRED + 0.35·IMPACT + 0.20·CONF + 0.15·REL</div>
                              <div style={{ fontSize: 13, lineHeight: 1.55, color: C.textDim, marginTop: 10 }}>{item.reasoning}</div>
                              <button onClick={() => openArticle(item.articleId)}
                                style={{ marginTop: 11, cursor: "pointer", display: "flex", alignItems: "center", gap: 6, background: "transparent", color: C.accent, border: `1px solid ${C.accentDim}`, borderRadius: 4, padding: "5px 11px", fontFamily: mono, fontSize: 10, letterSpacing: 1 }}>
                                READ ARTICLE <ArrowRight size={11} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
