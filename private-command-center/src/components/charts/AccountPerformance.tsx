"use client";

import { useMemo, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { PerformanceChart } from "@/components/charts/charts";
import { Badge } from "@/components/ui/primitives";
import { periodStats, type AccountPerformance as Perf, type PeriodId } from "@/lib/finance/performance";
import type { SeriesPoint } from "@/lib/finance/portfolio";
import { money, pct, signClass } from "@/lib/format";
import { cn } from "@/lib/utils";

const PERIODS: PeriodId[] = ["1W", "1M", "3M", "YTD", "1Y", "ALL"];
const tooltipStyle = { background: "#171C23", border: "1px solid #2A3340", borderRadius: 10, fontSize: 12, color: "#F3F4F6" };

export function AccountPerformance({
  account,
  backtest,
  benchmarkLabel,
  simulated,
  base,
  home,
  homeFx,
  compact = false,
}: {
  account: Perf;
  backtest: SeriesPoint[];
  benchmarkLabel: string;
  simulated: boolean;
  base: string;
  home: string;
  homeFx: number | null; // base per 1 unit of home currency
  compact?: boolean;
}) {
  const [view, setView] = useState<"actual" | "backtest">("actual");
  const [period, setPeriod] = useState<PeriodId>("YTD");
  const [metric, setMetric] = useState<"pct" | "pnl">("pct");
  const stats = useMemo(() => periodStats(account.points, period), [account.points, period]);
  const toHome = (v: number) => (homeFx && home !== base ? v / homeFx : null);

  const data = useMemo(() => {
    if (!stats) return [];
    const b0 = stats.base ?? stats.slice[0];
    return stats.slice.map((p) => ({
      t: p.t,
      portfolio: (p.index / b0.index - 1) * 100,
      benchmark: (p.bench / b0.bench - 1) * 100,
      pnl: p.pnl - (stats.base?.pnl ?? 0),
    }));
  }, [stats]);

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5">
      <div className="flex rounded-lg border border-hairline p-0.5">
        {(
          [
            ["actual", "Actual account"],
            ["backtest", "Holdings backtest"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} onClick={() => setView(k)} className={cn("rounded-md px-3 py-1 text-xs transition", view === k ? "bg-slate-hover text-gold" : "text-fog hover:text-alabaster")}>
            {l}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        {simulated && <Badge tone="amber">Simulated prices</Badge>}
        {view === "actual" && (
          <div className="flex rounded-lg border border-hairline p-0.5">
            {PERIODS.map((p) => (
              <button key={p} onClick={() => setPeriod(p)} className={cn("num rounded-md px-2.5 py-1 text-[11px] transition", p === period ? "bg-slate-hover text-gold" : "text-fog hover:text-alabaster")}>
                {p}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  if (view === "backtest")
    return (
      <div>
        {header}
        <p className="px-5 pt-3 text-xs text-fog">Today&apos;s quantities held constant for the past year — a check on what you hold now, not your actual return.</p>
        <div className="pt-3">
          <PerformanceChart data={backtest} benchmarkLabel={benchmarkLabel} height={compact ? 230 : 280} />
        </div>
      </div>
    );

  if (!stats)
    return (
      <div>
        {header}
        <div className="px-5 py-16 text-center text-sm text-mist">Record trades in the ledger to see your actual account performance.</div>
      </div>
    );

  const last = data[data.length - 1];
  const homePnl = toHome(stats.pnl);
  return (
    <div>
      {header}
      <div className="mt-4 grid grid-cols-2 gap-4 px-5 md:grid-cols-4">
        <div>
          <div className="eyebrow">Cumulative P/L · {period}</div>
          <div className={cn("num mt-1.5 text-2xl", signClass(stats.pnl))}>{money(stats.pnl, base, { sign: true })}</div>
          {homePnl !== null && <div className={cn("num text-xs", signClass(homePnl))}>{money(homePnl, home, { sign: true })}</div>}
        </div>
        <div title="Time-weighted return: excludes the effect of deposits and withdrawals">
          <div className="eyebrow">Return · time-weighted</div>
          <div className={cn("num mt-1.5 text-2xl", signClass(stats.twr))}>{pct(stats.twr, { sign: true })}</div>
          <div className="num text-xs text-fog" title="P/L divided by opening value plus peak new money — differs from broker 'simple yield' methods">{pct(stats.simple, { sign: true })} on peak capital</div>
        </div>
        <div>
          <div className="eyebrow">{benchmarkLabel}</div>
          <div className={cn("num mt-1.5 text-2xl", signClass(stats.bench))}>{pct(stats.bench, { sign: true })}</div>
        </div>
        <div>
          <div className="eyebrow">vs benchmark</div>
          <div className={cn("num mt-1.5 text-2xl", signClass(stats.twr - stats.bench))}>{pct(stats.twr - stats.bench, { sign: true })}</div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between px-5 text-xs">
        <div className="flex items-center gap-5 text-mist">
          <span className="flex items-center gap-2">
            <span className="h-0.5 w-4 rounded bg-gold" /> {metric === "pct" ? "Account (TWR)" : `Cumulative P/L (${base})`}
          </span>
          {metric === "pct" && (
            <span className="flex items-center gap-2">
              <span className="h-0.5 w-4 rounded bg-sky" /> {benchmarkLabel}
            </span>
          )}
        </div>
        <div className="flex rounded-lg border border-hairline p-0.5">
          {(
            [
              ["pct", "%"],
              ["pnl", base],
            ] as const
          ).map(([k, l]) => (
            <button key={k} onClick={() => setMetric(k)} className={cn("num rounded-md px-2.5 py-1 text-[11px]", metric === k ? "bg-slate-hover text-gold" : "text-fog")}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2" style={{ height: compact ? 220 : 270 }}>
        <ResponsiveContainer>
          <AreaChart data={data} margin={{ top: 6, right: 20, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="acct-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#C9A96E" stopOpacity={0.28} />
                <stop offset="100%" stopColor="#C9A96E" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#1F2630" vertical={false} />
            <XAxis
              dataKey="t"
              type="number"
              domain={["dataMin", "dataMax"]}
              tickFormatter={(t: number) => new Date(t).toLocaleDateString("en-GB", { day: period === "1W" || period === "1M" ? "2-digit" : undefined, month: "short" })}
              tick={{ fill: "#6B7480", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              minTickGap={40}
            />
            <YAxis
              tickFormatter={(v: number) => (metric === "pct" ? `${v.toFixed(0)}%` : money(v, base, { compact: true, decimals: 0 }))}
              tick={{ fill: "#6B7480", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={52}
            />
            <ReferenceLine y={0} stroke="#2A3340" />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ stroke: "#2A3340" }}
              labelFormatter={(t) => new Date(Number(t)).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric" })}
              formatter={(v: number, n: string) =>
                n === "pnl" ? [money(v, base, { sign: true }), "P/L"] : [`${v >= 0 ? "+" : ""}${v.toFixed(2)}%`, n === "portfolio" ? "Account" : benchmarkLabel]
              }
            />
            {/* Recharts only sees direct children — no fragments here. */}
            {metric === "pct" && <Area type="monotone" dataKey="benchmark" stroke="#6F9FD8" strokeWidth={1.25} fill="transparent" dot={false} isAnimationActive={false} />}
            {metric === "pct" && <Area type="monotone" dataKey="portfolio" stroke="#C9A96E" strokeWidth={1.75} fill="url(#acct-fill)" dot={false} animationDuration={600} />}
            {metric === "pnl" && (
              <Area type="monotone" dataKey="pnl" stroke={(last?.pnl ?? 0) >= 0 ? "#3FB68B" : "#C8545C"} strokeWidth={1.75} fill="url(#acct-fill)" dot={false} animationDuration={600} />
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {!compact && <MonthlyCalendar months={account.months} base={base} home={home} homeFx={homeFx} />}
    </div>
  );
}

function MonthlyCalendar({ months, base, home, homeFx }: { months: Perf["months"]; base: string; home: string; homeFx: number | null }) {
  const years = [...new Set(months.map((m) => m.key.slice(0, 4)))].sort().reverse();
  const [year, setYear] = useState(years[0] ?? String(new Date().getFullYear()));
  const rows = months.filter((m) => m.key.startsWith(year));
  const total = rows.reduce((s, m) => s + m.pnl, 0);
  const totalRet = rows.reduce((acc, m) => acc * (1 + m.ret), 1) - 1;
  const showHome = homeFx && home !== base;
  if (!months.length) return null;
  return (
    <div className="mt-2 border-t border-hairline px-5 py-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="eyebrow">P/L calendar</div>
        <select value={year} onChange={(e) => setYear(e.target.value)} className="field num h-7 w-24 text-xs">
          {years.map((y) => <option key={y}>{y}</option>)}
        </select>
        <span className="num ml-auto text-xs text-mist">
          {year} P/L <span className={signClass(total)}>{money(total, base, { sign: true })}</span>
          {showHome && <span className={cn("ml-2", signClass(total))}>({money(total / homeFx!, home, { sign: true })})</span>} · TWR{" "}
          <span className={signClass(totalRet)}>{pct(totalRet, { sign: true })}</span>
        </span>
      </div>
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
          {Array.from({ length: 12 }, (_, i) => {
            const key = `${year}-${String(i + 1).padStart(2, "0")}`;
            const m = rows.find((r) => r.key === key);
            return (
              <div key={key} className={cn("rounded-lg border px-2.5 py-2.5 text-center", m ? (m.pnl >= 0 ? "border-emerald/20 bg-emerald/[0.04]" : "border-crimson/20 bg-crimson/[0.04]") : "border-hairline opacity-40")}>
                <div className="text-xs font-medium">{new Date(Date.UTC(Number(year), i, 1)).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</div>
                {m ? (
                  <>
                    <div className={cn("num mt-1 whitespace-nowrap text-[12px]", signClass(m.pnl))}>{money(m.pnl, base, { sign: true, decimals: Math.abs(m.pnl) >= 100 ? 0 : 2 })}</div>
                    <div className={cn("num text-[11px]", signClass(m.ret))}>{pct(m.ret, { sign: true })}</div>
                  </>
                ) : (
                  <div className="num mt-1 text-[11px] text-fog">—</div>
                )}
              </div>
            );
          })}
        </div>
        <div className="h-[120px]">
          <ResponsiveContainer>
            <BarChart data={rows.map((m) => ({ ...m, m: m.key.slice(5) }))} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
              <XAxis dataKey="m" tick={{ fill: "#6B7480", fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis hide />
              <ReferenceLine y={0} stroke="#2A3340" />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "#1A2029" }} formatter={(v: number) => [money(v, base, { sign: true }), "P/L"]} labelFormatter={(_, p) => (p?.[0]?.payload as { label?: string })?.label ?? ""} />
              <Bar dataKey="pnl" radius={[2, 2, 2, 2]} isAnimationActive={false}>
                {rows.map((m) => (
                  <Cell key={m.key} fill={m.pnl >= 0 ? "#3FB68B" : "#C8545C"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
      <p className="mt-3 text-[11px] text-fog">
        Reconstructed from your trade ledger at daily closes. Buys count as deposits and sells as withdrawals, so P/L isn&apos;t inflated by new money. Dividends and fees not in the ledger are excluded, so figures can differ slightly from your broker.
      </p>
    </div>
  );
}
