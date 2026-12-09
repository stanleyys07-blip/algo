"use client";

import { ArrowDownRight, ArrowUpRight, CalendarDays, ExternalLink, Newspaper, RefreshCw, Target, TrendingUp } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { useToast } from "@/components/shell/toast";
import { money, pct, signClass } from "@/lib/format";
import { RATING_LABEL, type Research } from "@/lib/research/parse";
import { cn } from "@/lib/utils";
import { refreshResearch } from "@/server/actions/research";

export interface DeskProps {
  rows: {
    ticker: string;
    name: string;
    weight: number;
    value: number;
    quantity: number;
    avgCost: number;
    price: number;
    currency: string;
    dayChangePct: number;
    unrealizedPct: number;
    research: Research | null;
    researchStale: boolean;
    upside: number | null;
    rangePos: number | null;
    daysToEarnings: number | null;
    history: [number, number][];
  }[];
  catalysts: { ticker: string; kind: string; date: string; windowEnd: string | null; days: number; weight: number }[];
  feed: { id: string; ticker: string; title: string; publisher: string; link: string; publishedAt: string }[];
  street: { low: number; mean: number; high: number; nav: number; covered: number };
  recentChanges: { ticker: string; firm: string; from: string | null; to: string; action: string; date: string }[];
  brief: { tag: string; text: string }[];
  status: { tone: "live" | "partial" | "stale" | "fixture" | "down"; text: string };
  base: string;
  home: string;
  homeFx: number | null;
  simulatedPrices: boolean;
}

const big = (v: number | null | undefined) => {
  if (v == null) return "—";
  const a = Math.abs(v);
  return a >= 1e12 ? `${(v / 1e12).toFixed(2)}T` : a >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : a >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v.toFixed(0);
};
const x2 = (v: number | null | undefined, suffix = "") => (v == null ? "—" : `${v.toFixed(2)}${suffix}`);
const p1 = (v: number | null | undefined, sign = false) => (v == null ? "—" : pct(v, { decimals: 1, sign }));
const ago = (iso: string) => {
  const m = (Date.now() - new Date(iso).getTime()) / 60000;
  return m < 60 ? `${Math.max(1, Math.round(m))}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};
const RATING_TONE: Record<string, string> = { strong_buy: "text-emerald", buy: "text-emerald", hold: "text-amber", underperform: "text-crimson", sell: "text-crimson" };

export function DeskView(d: DeskProps) {
  const [sel, setSel] = useState(d.rows[0]?.ticker ?? "");
  const [newsFilter, setNewsFilter] = useState<"all" | "selected">("all");
  const [sort, setSort] = useState<"weight" | "day" | "upside" | "earnings">("weight");
  const row = d.rows.find((r) => r.ticker === sel) ?? d.rows[0];
  const toast = useToast();
  const [pending, start] = useTransition();

  const rows = useMemo(() => {
    const xs = [...d.rows];
    if (sort === "day") xs.sort((a, b) => b.dayChangePct - a.dayChangePct);
    else if (sort === "upside") xs.sort((a, b) => (b.upside ?? -9) - (a.upside ?? -9));
    else if (sort === "earnings") xs.sort((a, b) => (a.daysToEarnings ?? 999) - (b.daysToEarnings ?? 999));
    else xs.sort((a, b) => b.weight - a.weight);
    return xs;
  }, [d.rows, sort]);
  const news = newsFilter === "selected" ? d.feed.filter((n) => n.ticker === sel) : d.feed;
  const statusTone = { live: "bg-emerald", partial: "bg-amber", stale: "bg-amber", fixture: "bg-sky", down: "bg-crimson" }[d.status.tone];

  return (
    <div className="space-y-3 font-mono text-[12.5px]">
      {/* Ticker tape */}
      <div className="relative overflow-hidden rounded-lg border border-hairline bg-black/40">
        <div className="flex w-max animate-[tape_60s_linear_infinite] gap-8 whitespace-nowrap px-4 py-2 hover:[animation-play-state:paused]">
          {[...d.rows, ...d.rows].map((r, i) => (
            <button key={i} onClick={() => setSel(r.ticker)} className="flex items-center gap-2">
              <span className="text-gold">{r.ticker}</span>
              <span className="tabular-nums">{r.price.toFixed(2)}</span>
              <span className={cn("tabular-nums", signClass(r.dayChangePct))}>{p1(r.dayChangePct, true)}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Status line */}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-fog">
        <span className="flex items-center gap-1.5">
          <span className={cn("h-1.5 w-1.5 rounded-full", statusTone)} /> {d.status.text}
        </span>
        {d.simulatedPrices && <span className="text-amber">· prices simulated (live feed unreachable)</span>}
        <span>· research cached up to 6h, news 30 min</span>
        <button
          className="ml-auto flex items-center gap-1.5 rounded border border-hairline px-2 py-1 text-mist hover:border-gold/50 hover:text-gold"
          disabled={pending}
          onClick={() => start(async () => toast(await refreshResearch()))}
        >
          <RefreshCw className={cn("h-3 w-3", pending && "animate-spin")} /> {pending ? "REFRESHING…" : "REFRESH <GO>"}
        </button>
      </div>

      {/* Brief + street */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Panel title="MORNING BRIEF" icon={TrendingUp} className="xl:col-span-2">
          {d.brief.length ? (
            <ul className="space-y-2 font-sans text-[13.5px] leading-relaxed">
              {d.brief.map((b) => (
                <li key={b.tag} className="flex gap-3">
                  <span className="mt-0.5 w-20 shrink-0 font-mono text-[10px] uppercase tracking-wider text-gold">{b.tag}</span>
                  <span className="text-alabaster/90">{b.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>No research loaded yet — press REFRESH.</Empty>
          )}
        </Panel>
        <Panel title="STREET PROJECTIONS" icon={Target}>
          <div className="space-y-2.5">
            {(
              [
                ["Bear (low targets)", d.street.low],
                ["Base (average targets)", d.street.mean],
                ["Bull (high targets)", d.street.high],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between">
                <span className="text-mist">{k}</span>
                <span className="tabular-nums">
                  {money(v, d.base, { decimals: 0 })} <span className={signClass(v - d.street.nav)}>{p1(v / d.street.nav - 1, true)}</span>
                </span>
              </div>
            ))}
            <div className="border-t border-hairline pt-2 font-sans text-[11px] leading-relaxed text-fog">
              Your portfolio&apos;s value today is {money(d.street.nav, d.base, { decimals: 0 })}. These are what it would be worth if each stock hit analysts&apos; 12-month price targets ({pct(d.street.covered, { decimals: 0 })} of holdings covered). Targets are opinions, often wrong — treat as a sentiment gauge.
            </div>
          </div>
        </Panel>
      </div>

      {/* Screener */}
      <Panel
        title="HOLDINGS MONITOR"
        right={
          <div className="flex gap-1">
            {(
              [
                ["weight", "WGT"],
                ["day", "CHG"],
                ["upside", "UPSIDE"],
                ["earnings", "EARNINGS"],
              ] as const
            ).map(([k, l]) => (
              <button key={k} onClick={() => setSort(k)} className={cn("rounded px-1.5 py-0.5 text-[10px]", sort === k ? "bg-gold/15 text-gold" : "text-fog hover:text-alabaster")}>
                {l}
              </button>
            ))}
          </div>
        }
        flush
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px]">
            <thead className="text-left text-[10px] uppercase tracking-wider text-fog">
              <tr className="border-b border-hairline">
                {["Ticker", "Last", "Chg", "Wgt", "Mkt cap", "Fwd P/E", "52-week range", "Consensus", "Target (mean)", "Upside", "Next earnings", "Your P&L"].map((h, i) => (
                  <th key={h} className={cn("px-3 py-2 font-normal", i > 0 && i !== 6 && i !== 7 && "text-right")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const rs = r.research;
                return (
                  <tr
                    key={r.ticker}
                    onClick={() => setSel(r.ticker)}
                    className={cn("cursor-pointer border-b border-hairline/60 tabular-nums transition-colors hover:bg-slate-hover/70", sel === r.ticker && "bg-gold/[0.06]")}
                  >
                    <td className="px-3 py-2">
                      <span className={cn(sel === r.ticker ? "text-gold" : "text-alabaster")}>{r.ticker}</span>
                      <span className="ml-2 hidden font-sans text-[11px] text-fog 2xl:inline">{(rs?.name ?? r.name).slice(0, 22)}</span>
                    </td>
                    <td className="px-3 text-right">{r.price.toFixed(2)}</td>
                    <td className={cn("px-3 text-right", signClass(r.dayChangePct))}>{p1(r.dayChangePct, true)}</td>
                    <td className="px-3 text-right text-mist">{p1(r.weight)}</td>
                    <td className="px-3 text-right text-mist">{big(rs?.marketCap)}</td>
                    <td className="px-3 text-right">{x2(rs?.forwardPE, "×")}</td>
                    <td className="px-3">
                      <RangeBar pos={r.rangePos} low={rs?.low52} high={rs?.high52} />
                    </td>
                    <td className={cn("px-3", RATING_TONE[rs?.recommendationKey ?? ""] ?? "text-fog")}>
                      {rs?.recommendationKey ? RATING_LABEL[rs.recommendationKey] ?? rs.recommendationKey : "—"}
                      {rs?.analysts ? <span className="ml-1 text-fog">({rs.analysts})</span> : null}
                    </td>
                    <td className="px-3 text-right">{x2(rs?.targetMean)}</td>
                    <td className={cn("px-3 text-right", r.upside != null && signClass(r.upside))}>{p1(r.upside, true)}</td>
                    <td className={cn("px-3 text-right", r.daysToEarnings != null && r.daysToEarnings <= 7 ? "text-amber" : "text-mist")}>
                      {rs?.nextEarnings ? `${new Date(rs.nextEarnings).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })} · ${r.daysToEarnings}d` : "—"}
                    </td>
                    <td className={cn("px-3 text-right", signClass(r.unrealizedPct))}>{p1(r.unrealizedPct, true)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Detail + news */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        {row && <Detail row={row} base={d.base} />}
        <Panel
          title="NEWS"
          icon={Newspaper}
          right={
            <div className="flex gap-1">
              {(
                [
                  ["all", "ALL"],
                  ["selected", sel],
                ] as const
              ).map(([k, l]) => (
                <button key={k} onClick={() => setNewsFilter(k)} className={cn("rounded px-1.5 py-0.5 text-[10px]", newsFilter === k ? "bg-gold/15 text-gold" : "text-fog hover:text-alabaster")}>
                  {l}
                </button>
              ))}
            </div>
          }
          flush
        >
          <ul className="max-h-[640px] divide-y divide-hairline/60 overflow-y-auto">
            {news.map((n) => (
              <li key={n.id}>
                <a href={n.link} target="_blank" rel="noreferrer" className="group block px-4 py-2.5 hover:bg-slate-hover/60">
                  <div className="flex items-center gap-2 text-[10px] text-fog">
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        setSel(n.ticker);
                      }}
                      className="text-gold hover:underline"
                    >
                      {n.ticker}
                    </button>
                    <span>{n.publisher}</span>
                    <span className="ml-auto">{ago(n.publishedAt)} ago</span>
                  </div>
                  <div className="mt-1 font-sans text-[13px] leading-snug text-alabaster/90 group-hover:text-alabaster">
                    {n.title} <ExternalLink className="inline h-3 w-3 text-fog opacity-0 group-hover:opacity-100" />
                  </div>
                </a>
              </li>
            ))}
            {!news.length && <Empty>No headlines {newsFilter === "selected" ? `for ${sel}` : ""} — the news feed may be unreachable.</Empty>}
          </ul>
        </Panel>
      </div>

      {/* Catalysts */}
      <Panel title="CATALYST CALENDAR · NEXT 60 DAYS" icon={CalendarDays} flush>
        {d.catalysts.length ? (
          <div className="grid grid-cols-1 divide-y divide-hairline/60 md:grid-cols-2 md:divide-y-0 xl:grid-cols-3">
            {d.catalysts.map((c, i) => (
              <button key={i} onClick={() => setSel(c.ticker)} className="flex items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-hover/60">
                <div className="w-12 shrink-0 text-center">
                  <div className="text-[9px] uppercase text-fog">{new Date(c.date).toLocaleDateString("en-GB", { month: "short" })}</div>
                  <div className="text-lg leading-none">{new Date(c.date).getDate()}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <div>
                    <span className="text-gold">{c.ticker}</span> <span className="font-sans text-mist">{c.kind === "earnings" ? "reports earnings" : "goes ex-dividend"}</span>
                  </div>
                  <div className="text-[11px] text-fog">
                    {c.windowEnd ? `window to ${new Date(c.windowEnd).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} · ` : ""}
                    {pct(c.weight, { decimals: 1 })} of portfolio
                  </div>
                </div>
                <span className={cn("rounded border px-1.5 py-0.5 text-[10px]", c.days <= 7 ? "border-amber/40 text-amber" : "border-hairline text-fog")}>{c.days <= 0 ? "today" : `${c.days}d`}</span>
              </button>
            ))}
          </div>
        ) : (
          <Empty>No earnings or dividend dates found in the next 60 days.</Empty>
        )}
      </Panel>
    </div>
  );
}

function Detail({ row, base }: { row: DeskProps["rows"][number]; base: string }) {
  const r = row.research;
  const [range, setRange] = useState<"1M" | "6M" | "1Y">("6M");
  const n = { "1M": 22, "6M": 126, "1Y": 260 }[range];
  const data = row.history.slice(-n).map(([t, c]) => ({ t, c }));
  const first = data[0]?.c ?? row.price;
  const chg = row.price / first - 1;
  const ratings = r?.ratings;
  const totalR = ratings ? ratings.strongBuy + ratings.buy + ratings.hold + ratings.sell + ratings.strongSell : 0;

  return (
    <Panel
      title={`${row.ticker} · ${r?.name ?? row.name}`}
      className="xl:col-span-2"
      right={
        <span className="tabular-nums">
          <span className="text-alabaster">{row.price.toFixed(2)}</span> <span className={signClass(row.dayChangePct)}>{p1(row.dayChangePct, true)}</span>
          {r?.exchange && <span className="ml-2 text-fog">{r.exchange}</span>}
        </span>
      }
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <div className="mb-1 flex items-center justify-between text-[11px]">
            <span className={cn("tabular-nums", signClass(chg))}>
              {range} {p1(chg, true)}
            </span>
            <div className="flex gap-1">
              {(["1M", "6M", "1Y"] as const).map((k) => (
                <button key={k} onClick={() => setRange(k)} className={cn("rounded px-1.5 py-0.5 text-[10px]", range === k ? "bg-gold/15 text-gold" : "text-fog")}>
                  {k}
                </button>
              ))}
            </div>
          </div>
          <div className="h-[200px]">
            <ResponsiveContainer>
              <AreaChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="desk-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={chg >= 0 ? "#3FB68B" : "#C8545C"} stopOpacity={0.25} />
                    <stop offset="100%" stopColor={chg >= 0 ? "#3FB68B" : "#C8545C"} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} hide />
                <YAxis domain={["auto", "auto"]} tick={{ fill: "#6B7480", fontSize: 10 }} axisLine={false} tickLine={false} width={44} />
                <Tooltip
                  contentStyle={{ background: "#171C23", border: "1px solid #2A3340", borderRadius: 8, fontSize: 11 }}
                  labelFormatter={(t) => new Date(Number(t)).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" })}
                  formatter={(v: number) => [v.toFixed(2), "Close"]}
                />
                <ReferenceLine y={row.avgCost} stroke="#9AA3AF" strokeDasharray="3 3" label={{ value: "your cost", fill: "#9AA3AF", fontSize: 9, position: "insideBottomLeft" }} />
                {r?.targetMean ? <ReferenceLine y={r.targetMean} stroke="#C9A96E" strokeDasharray="3 3" label={{ value: "avg target", fill: "#C9A96E", fontSize: 9, position: "insideTopLeft" }} /> : null}
                <Area type="monotone" dataKey="c" stroke={chg >= 0 ? "#3FB68B" : "#C8545C"} strokeWidth={1.5} fill="url(#desk-fill)" dot={false} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-x-4 gap-y-2 text-[11px]">
            {(
              [
                ["Mkt cap", big(r?.marketCap)],
                ["P/E (trailing)", x2(r?.trailingPE, "×")],
                ["P/E (forward)", x2(r?.forwardPE, "×")],
                ["PEG", x2(r?.peg)],
                ["EV/EBITDA", x2(r?.evToEbitda, "×")],
                ["Beta", x2(r?.beta)],
                ["Rev growth", p1(r?.revenueGrowth, true)],
                ["EPS growth", p1(r?.earningsGrowth, true)],
                ["Profit margin", p1(r?.profitMargin)],
                ["Div yield", p1(r?.dividendYield)],
                ["52w low", x2(r?.low52)],
                ["52w high", x2(r?.high52)],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 border-b border-hairline/50 pb-1">
                <span className="text-fog">{k}</span>
                <span className="tabular-nums">{v}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 font-sans text-[11px] text-fog">
            You hold {row.quantity} sh · avg cost {money(row.avgCost, row.currency)} · {pct(row.weight, { decimals: 1 })} of portfolio ·{" "}
            <span className={signClass(row.unrealizedPct)}>{p1(row.unrealizedPct, true)} on cost</span>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <div className="mb-2 text-[10px] uppercase tracking-wider text-fog">Analyst consensus {r?.analysts ? `· ${r.analysts} analysts` : ""}</div>
            {ratings && totalR ? (
              <>
                <div className="flex h-2.5 overflow-hidden rounded-full">
                  {(
                    [
                      [ratings.strongBuy, "#2E9B72"],
                      [ratings.buy, "#3FB68B"],
                      [ratings.hold, "#D9A443"],
                      [ratings.sell, "#C8545C"],
                      [ratings.strongSell, "#9E3A41"],
                    ] as const
                  ).map(([v, c], i) => (
                    <div key={i} style={{ width: `${(v / totalR) * 100}%`, background: c }} />
                  ))}
                </div>
                <div className="mt-1.5 flex justify-between text-[10px] text-fog">
                  <span className="text-emerald">Buy {ratings.strongBuy + ratings.buy}</span>
                  <span className="text-amber">Hold {ratings.hold}</span>
                  <span className="text-crimson">Sell {ratings.sell + ratings.strongSell}</span>
                </div>
              </>
            ) : (
              <div className="text-fog">No analyst ratings (common for ETFs).</div>
            )}
          </div>

          <div>
            <div className="mb-2 text-[10px] uppercase tracking-wider text-fog">12-month price targets</div>
            {r?.targetLow && r.targetHigh && r.targetMean ? (
              <TargetBar low={r.targetLow} mean={r.targetMean} high={r.targetHigh} price={row.price} cost={row.avgCost} />
            ) : (
              <div className="text-fog">No price targets available.</div>
            )}
          </div>

          <div>
            <div className="mb-1.5 text-[10px] uppercase tracking-wider text-fog">Estimates (what analysts expect)</div>
            {r?.estimates.length ? (
              <table className="w-full text-[11px]">
                <thead className="text-fog">
                  <tr>
                    <th className="py-1 text-left font-normal" />
                    <th className="py-1 text-right font-normal">EPS</th>
                    <th className="py-1 text-right font-normal">EPS growth</th>
                    <th className="py-1 text-right font-normal">Revenue</th>
                    <th className="py-1 text-right font-normal">Rev growth</th>
                  </tr>
                </thead>
                <tbody>
                  {r.estimates.map((e) => (
                    <tr key={e.period} className="border-t border-hairline/50 tabular-nums">
                      <td className="py-1 font-sans text-mist">{e.label}</td>
                      <td className="py-1 text-right">{x2(e.epsAvg)}</td>
                      <td className={cn("py-1 text-right", e.epsGrowth != null && signClass(e.epsGrowth))}>{p1(e.epsGrowth, true)}</td>
                      <td className="py-1 text-right">{big(e.revenueAvg)}</td>
                      <td className={cn("py-1 text-right", e.revenueGrowth != null && signClass(e.revenueGrowth))}>{p1(e.revenueGrowth, true)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="text-fog">No estimates available.</div>
            )}
          </div>

          <div>
            <div className="mb-1.5 text-[10px] uppercase tracking-wider text-fog">Recent rating changes</div>
            {r?.ratingChanges.length ? (
              <ul className="space-y-1 text-[11px]">
                {r.ratingChanges.slice(0, 5).map((c, i) => (
                  <li key={i} className="flex items-center gap-2">
                    {c.action === "up" ? <ArrowUpRight className="h-3 w-3 text-emerald" /> : c.action === "down" ? <ArrowDownRight className="h-3 w-3 text-crimson" /> : <span className="w-3 text-center text-fog">·</span>}
                    <span className="text-fog">{new Date(c.date).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}</span>
                    <span className="truncate font-sans">{c.firm}</span>
                    <span className="ml-auto whitespace-nowrap text-mist">
                      {c.from && c.from !== c.to ? `${c.from} → ` : ""}
                      {c.to}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="text-fog">None recently.</div>
            )}
          </div>
        </div>
      </div>
      {row.researchStale && <div className="mt-3 text-[11px] text-amber">Showing the last saved research — the live feed didn&apos;t respond.</div>}
      {base !== row.currency && <div className="mt-1 text-[11px] text-fog">Prices in {row.currency}.</div>}
    </Panel>
  );
}

function TargetBar({ low, mean, high, price, cost }: { low: number; mean: number; high: number; price: number; cost: number }) {
  const lo = Math.min(low, price, cost) * 0.97;
  const hi = Math.max(high, price, cost) * 1.03;
  const x = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  return (
    <div>
      <div className="relative h-8">
        <div className="absolute top-3.5 h-1 rounded-full bg-gold/25" style={{ left: x(low), width: `calc(${x(high)} - ${x(low)})` }} />
        <Marker at={x(mean)} color="bg-gold" label={`avg ${mean.toFixed(0)}`} top />
        <Marker at={x(price)} color="bg-alabaster" label={`now ${price.toFixed(0)}`} />
        <Marker at={x(cost)} color="bg-fog" label={`cost ${cost.toFixed(0)}`} top={Math.abs(cost - mean) > (hi - lo) * 0.15} />
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-fog">
        <span>low {low.toFixed(0)}</span>
        <span className={signClass(mean / price - 1)}>avg target {pct(mean / price - 1, { sign: true, decimals: 0 })} from here</span>
        <span>high {high.toFixed(0)}</span>
      </div>
    </div>
  );
}

function Marker({ at, color, label, top }: { at: string; color: string; label: string; top?: boolean }) {
  return (
    <div className="absolute" style={{ left: at }}>
      <div className={cn("absolute top-2.5 h-3 w-0.5 -translate-x-1/2", color)} />
      <div className={cn("absolute -translate-x-1/2 whitespace-nowrap text-[9px] text-mist", top ? "-top-1" : "top-6")}>{label}</div>
    </div>
  );
}

function RangeBar({ pos, low, high }: { pos: number | null; low?: number | null; high?: number | null }) {
  if (pos === null) return <span className="text-fog">—</span>;
  return (
    <div className="flex items-center gap-1.5 text-[10px] text-fog" title={`52w ${low?.toFixed(2)} – ${high?.toFixed(2)}`}>
      <span className="tabular-nums">{low?.toFixed(0)}</span>
      <div className="relative h-1 w-20 rounded-full bg-hairline">
        <div className="absolute -top-0.5 h-2 w-1 -translate-x-1/2 rounded-sm bg-gold" style={{ left: `${pos * 100}%` }} />
      </div>
      <span className="tabular-nums">{high?.toFixed(0)}</span>
    </div>
  );
}

function Panel({
  title,
  icon: Icon,
  right,
  children,
  className,
  flush,
}: {
  title: string;
  icon?: React.ComponentType<{ className?: string }>;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  flush?: boolean;
}) {
  return (
    <section className={cn("overflow-hidden rounded-lg border border-hairline bg-[#0E1116]", className)}>
      <header className="flex items-center justify-between gap-3 border-b border-hairline bg-black/30 px-4 py-2">
        <span className="flex items-center gap-2 text-[11px] uppercase tracking-[0.14em] text-gold">
          {Icon && <Icon className="h-3.5 w-3.5" />}
          {title}
        </span>
        {right && <span className="text-[11px]">{right}</span>}
      </header>
      <div className={flush ? "" : "p-4"}>{children}</div>
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-4 py-8 text-center font-sans text-[13px] text-mist">{children}</div>;
}
