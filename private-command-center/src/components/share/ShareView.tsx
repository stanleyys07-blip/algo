"use client";

import { Download, EyeOff, Trophy } from "lucide-react";
import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { PALETTE } from "@/components/charts/charts";
import { pct, signClass } from "@/lib/format";
import type { PeriodId, ShareData } from "@/lib/share/load";
import { cn } from "@/lib/utils";

const ETFS = [
  { key: "SPY", label: "S&P 500 (SPY)", color: "#6F9FD8" },
  { key: "QQQ", label: "Nasdaq-100 (QQQ)", color: "#B58AD8" },
  { key: "VT", label: "Global stocks (VT)", color: "#5FB7C2" },
] as const;
const PERIOD_LABEL: Record<PeriodId, string> = { "1M": "1 month", "3M": "3 months", YTD: "This year", "1Y": "1 year", ALL: "Since start" };
const p1 = (v: number | null | undefined, sign = true) => (v == null ? "—" : pct(v, { decimals: 1, sign }));

export function ShareView({ d }: { d: ShareData }) {
  const [period, setPeriod] = useState<PeriodId>("YTD");
  const me = `${d.owner} (portfolio)`;

  const chart = useMemo(() => {
    if (!d.series.length) return [];
    const end = d.series[d.series.length - 1];
    const now = new Date(end.t);
    const cutoff =
      period === "ALL" ? -Infinity : period === "YTD" ? Date.UTC(now.getUTCFullYear(), 0, 1) : end.t - { "1M": 30, "3M": 91, "1Y": 365 }[period] * 86_400_000;
    const i = d.series.findIndex((p) => p.t >= cutoff);
    const slice = d.series.slice(period === "ALL" || i <= 0 ? 0 : i - 1);
    const b = slice[0];
    const reb = (v: number | null, base: number | null) => (v && base ? (v / base - 1) * 100 : null);
    return slice.map((p) => ({ t: p.t, account: reb(p.account, b.account), SPY: reb(p.SPY, b.SPY), QQQ: reb(p.QQQ, b.QQQ), VT: reb(p.VT, b.VT) }));
  }, [d.series, period]);

  const per = d.periods.find((p) => p.id === period)!;
  const board = [{ key: "account", label: me, ret: per.account, color: "#C9A96E" }, ...ETFS.map((e) => ({ key: e.key, label: e.label, ret: per.etfs[e.key] ?? null, color: e.color }))]
    .filter((x) => x.ret !== null)
    .sort((a, b) => (b.ret ?? 0) - (a.ret ?? 0));
  const years = [...new Set(d.months.map((m) => m.key.slice(0, 4)))].sort().reverse();
  const [year, setYear] = useState(years[0] ?? "");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald/25 bg-emerald/[0.04] px-5 py-3 text-sm">
        <EyeOff className="h-4 w-4 text-emerald" />
        <span className="text-mist">
          <span className="text-alabaster">Privacy view.</span> Percentages only: no amounts, share counts, prices or cost. Safe to screen-share.
        </span>
        {d.simulated && <span className="text-amber">Prices are simulated right now.</span>}
        <a href="/api/share/snapshot" className="btn-gold ml-auto h-8 text-xs">
          <Download className="h-3.5 w-3.5" /> Download snapshot to send
        </a>
      </div>

      {/* Leaderboard + chart */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <section className="card animate-fade-up">
          <div className="flex items-center justify-between px-5 pt-5">
            <div className="eyebrow flex items-center gap-2">
              <Trophy className="h-3.5 w-3.5 text-gold/80" /> Leaderboard · {PERIOD_LABEL[period]}
            </div>
          </div>
          <ol className="mt-4 space-y-1 px-3 pb-4">
            {board.map((b, i) => (
              <li key={b.key} className={cn("flex items-center gap-3 rounded-lg px-3 py-3", b.key === "account" && "bg-gold/[0.06]")}>
                <span className={cn("num w-6 text-center text-lg", i === 0 ? "text-gold" : "text-fog")}>{i + 1}</span>
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: b.color }} />
                <span className={cn("flex-1 text-sm", b.key === "account" && "font-medium")}>{b.label}</span>
                <span className={cn("num text-lg", signClass(b.ret ?? 0))}>{p1(b.ret)}</span>
              </li>
            ))}
          </ol>
          <div className="border-t border-hairline px-5 py-3 text-[11px] leading-relaxed text-fog">
            Your return is time-weighted: deposits don&apos;t count as gains, so it&apos;s a fair comparison with the ETFs.
          </div>
        </section>

        <section className="card animate-fade-up xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
            <div className="eyebrow">Performance vs popular ETFs</div>
            <div className="flex rounded-lg border border-hairline p-0.5">
              {(["1M", "3M", "YTD", "1Y", "ALL"] as PeriodId[]).map((p) => (
                <button key={p} onClick={() => setPeriod(p)} className={cn("num rounded-md px-2.5 py-1 text-[11px]", p === period ? "bg-slate-hover text-gold" : "text-fog hover:text-alabaster")}>
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-3 h-[300px] px-2">
            <ResponsiveContainer>
              <LineChart data={chart} margin={{ top: 6, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#1F2630" vertical={false} />
                <XAxis
                  dataKey="t"
                  type="number"
                  domain={["dataMin", "dataMax"]}
                  tickFormatter={(t: number) => new Date(t).toLocaleDateString("en-GB", { month: "short", day: period === "1M" ? "2-digit" : undefined })}
                  tick={{ fill: "#6B7480", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={40}
                />
                <YAxis tickFormatter={(v: number) => `${v.toFixed(0)}%`} tick={{ fill: "#6B7480", fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
                <ReferenceLine y={0} stroke="#2A3340" />
                <Tooltip
                  contentStyle={{ background: "#171C23", border: "1px solid #2A3340", borderRadius: 10, fontSize: 12 }}
                  labelFormatter={(t) => new Date(Number(t)).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                  formatter={(v: number, k: string) => [`${v >= 0 ? "+" : ""}${v.toFixed(2)}%`, k === "account" ? me : ETFS.find((e) => e.key === k)?.label ?? k]}
                />
                {ETFS.map((e) => (
                  <Line key={e.key} type="monotone" dataKey={e.key} stroke={e.color} strokeWidth={1.25} dot={false} isAnimationActive={false} connectNulls />
                ))}
                <Line type="monotone" dataKey="account" stroke="#C9A96E" strokeWidth={2.25} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1 px-5 pb-4 pt-2 text-[11px] text-mist">
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded bg-gold" /> {me}
            </span>
            {ETFS.map((e) => (
              <span key={e.key} className="flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded" style={{ background: e.color }} /> {e.label}
              </span>
            ))}
          </div>
        </section>
      </div>

      {/* Period table */}
      <section className="card animate-fade-up overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="table-head">
            <tr>
              <th className="px-5 py-2.5 font-medium" />
              {d.periods.map((p) => (
                <th key={p.id} className="px-3 py-2.5 text-right font-medium">
                  {PERIOD_LABEL[p.id]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="row bg-gold/[0.04]">
              <td className="px-5 py-2.5 font-medium">{me}</td>
              {d.periods.map((p) => (
                <td key={p.id} className={cn("num px-3 text-right", signClass(p.account ?? 0))}>
                  {p1(p.account)}
                </td>
              ))}
            </tr>
            {ETFS.map((e) => (
              <tr key={e.key} className="row">
                <td className="px-5 py-2.5 text-mist">{e.label}</td>
                {d.periods.map((p) => (
                  <td key={p.id} className={cn("num px-3 text-right", signClass(p.etfs[e.key] ?? 0))}>
                    {p1(p.etfs[e.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {/* Holdings */}
        <section className="card animate-fade-up xl:col-span-2">
          <div className="eyebrow px-5 pt-5">Holdings · {d.holdings.length} positions</div>
          <table className="mt-3 w-full text-sm">
            <thead className="table-head">
              <tr>
                <th className="px-5 py-2.5 font-medium">Holding</th>
                <th className="px-3 py-2.5 font-medium">Size of portfolio</th>
                <th className="px-3 py-2.5 text-right font-medium">Since bought</th>
                <th className="px-3 py-2.5 text-right font-medium">Last day</th>
              </tr>
            </thead>
            <tbody>
              {d.holdings.map((h) => (
                <tr key={h.ticker} className="row">
                  <td className="px-5 py-2.5">
                    <span className="num font-medium">{h.ticker}</span> <span className="text-xs text-fog">{h.name} · {h.sector}</span>
                  </td>
                  <td className="px-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-28 overflow-hidden rounded-full bg-hairline">
                        <div className="h-full rounded-full bg-gold" style={{ width: `${Math.min(100, (h.weight / (d.holdings[0]?.weight || 1)) * 100)}%` }} />
                      </div>
                      <span className="num">{pct(h.weight, { decimals: 1 })}</span>
                    </div>
                  </td>
                  <td className={cn("num px-3 text-right", signClass(h.sinceBought))}>{p1(h.sinceBought)}</td>
                  <td className={cn("num px-3 text-right", signClass(h.lastDay))}>{p1(h.lastDay)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {d.cashWeight >= 0.005 && <div className="px-5 py-3 text-xs text-fog">Cash: {pct(d.cashWeight, { decimals: 1 })}</div>}
        </section>

        {/* Sectors + months */}
        <div className="space-y-4">
          <section className="card animate-fade-up p-5">
            <div className="eyebrow mb-4">By sector</div>
            <ul className="space-y-2.5">
              {d.sectors.map((s, i) => (
                <li key={s.name}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="text-mist">{s.name}</span>
                    <span className="num">{pct(s.weight, { decimals: 1 })}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-hairline">
                    <div className="h-full rounded-full" style={{ width: `${s.weight * 100}%`, background: PALETTE[i % PALETTE.length] }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
          {years.length > 0 && (
            <section className="card animate-fade-up p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="eyebrow">Monthly returns</div>
                <select value={year} onChange={(e) => setYear(e.target.value)} className="field num h-7 w-20 text-xs">
                  {years.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {Array.from({ length: 12 }, (_, i) => {
                  const m = d.months.find((x) => x.key === `${year}-${String(i + 1).padStart(2, "0")}`);
                  return (
                    <div key={i} className={cn("rounded-md border px-1 py-1.5 text-center", m ? (m.ret >= 0 ? "border-emerald/20 bg-emerald/[0.05]" : "border-crimson/20 bg-crimson/[0.05]") : "border-hairline opacity-40")}>
                      <div className="text-[10px] text-fog">{new Date(Date.UTC(2000, i, 1)).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</div>
                      <div className={cn("num text-[11px]", m && signClass(m.ret))}>{m ? p1(m.ret) : "—"}</div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
