"use client";

import { Download, EyeOff } from "lucide-react";
import { useMemo, useState } from "react";
import { Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { PALETTE } from "@/components/charts/charts";
import type { Method, PeriodId, ShareData } from "@/lib/share/load";
import { cn } from "@/lib/utils";

const ETFS = [
  { key: "SPY", label: "S&P 500", color: "#6F9FD8" },
  { key: "QQQ", label: "Nasdaq-100", color: "#B58AD8" },
  { key: "VT", label: "Global", color: "#5FB7C2" },
] as const;
const PERIOD_LABEL: Record<PeriodId, string> = { "1M": "Past month", "3M": "Past 3 months", YTD: "This year", "1Y": "Past year", ALL: "Since start" };
const PERIOD_SHORT: Record<PeriodId, string> = { "1M": "1M", "3M": "3M", YTD: "YTD", "1Y": "1Y", ALL: "All" };
const METHOD_LABEL: Record<Method, string> = { twr: "Time-weighted", simple: "Simple" };

const fmt = (v: number | null | undefined, d = 1) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(d)}%`);
const tone = (v: number | null | undefined) => (v == null ? "text-fog" : v >= 0 ? "text-emerald" : "text-crimson");

function Toggle<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex items-center gap-1 text-[12px]">
      {options.map((o, i) => (
        <span key={o.id} className="flex items-center gap-1">
          {i > 0 && <span className="text-hairline-strong">/</span>}
          <button onClick={() => onChange(o.id)} className={cn("transition-colors", value === o.id ? "text-alabaster" : "text-fog hover:text-mist")}>
            {o.label}
          </button>
        </span>
      ))}
    </div>
  );
}

export function ShareView({ d }: { d: ShareData }) {
  const currencies = Object.keys(d.lenses);
  const [ccy, setCcy] = useState(currencies.includes(d.homeCurrency) ? d.homeCurrency : "USD");
  const [method, setMethod] = useState<Method>("twr");
  const [period, setPeriod] = useState<PeriodId>("YTD");
  const lens = d.lenses[ccy][method];
  const p = lens.periods[period];
  const best = ETFS.map((e) => ({ ...e, ret: p.etfs[e.key] })).filter((e) => e.ret !== null);
  const spy = p.etfs.SPY;
  const lead = p.me !== null && spy !== null ? p.me - spy : null;

  const years = useMemo(() => [...new Set(lens.months.map((m) => m.key.slice(0, 4)))].sort().reverse(), [lens.months]);
  const [year, setYear] = useState(years[0] ?? "");
  const months = Array.from({ length: 12 }, (_, i) => lens.months.find((m) => m.key === `${year}-${String(i + 1).padStart(2, "0")}`) ?? null);

  const snapshotHref = `/api/share/snapshot?ccy=${ccy}&method=${method}&period=${period}`;

  return (
    <div className="mx-auto max-w-5xl">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-hairline pb-4 animate-fade-up">
        <span className="flex items-center gap-2 text-[12px] text-fog">
          <EyeOff className="h-3.5 w-3.5" /> Percentages only — no amounts
          {d.simulated && <span className="text-amber">· prices simulated</span>}
        </span>
        <div className="flex flex-wrap items-center gap-6">
          {currencies.length > 1 && <Toggle value={ccy} onChange={setCcy} options={currencies.map((c) => ({ id: c, label: c }))} />}
          <Toggle value={method} onChange={setMethod} options={(["twr", "simple"] as Method[]).map((m) => ({ id: m, label: METHOD_LABEL[m] }))} />
          <a href={snapshotHref} className="flex items-center gap-1.5 text-[12px] text-fog hover:text-gold" title="Download a shareable snapshot (HTML)">
            <Download className="h-3.5 w-3.5" /> Snapshot
          </a>
        </div>
      </div>

      {/* Hero */}
      <section className="py-12 text-center animate-fade-up">
        <div className="text-[12px] uppercase tracking-[0.2em] text-fog">{PERIOD_LABEL[period]}</div>
        <div className={cn("num mt-4 text-[64px] font-light leading-none tracking-tight md:text-[84px]", tone(p.me))}>{fmt(p.me)}</div>
        <div className="mt-4 text-sm text-mist">
          {lead !== null ? (
            <>
              {lead >= 0 ? "Ahead of" : "Behind"} the S&amp;P 500 by <span className={tone(lead)}>{Math.abs(lead * 100).toFixed(1)} pts</span>
            </>
          ) : (
            " "
          )}
        </div>
        <div className="mt-8 flex justify-center gap-1">
          {(Object.keys(PERIOD_SHORT) as PeriodId[]).map((id) => (
            <button
              key={id}
              onClick={() => setPeriod(id)}
              className={cn("num rounded-full px-3.5 py-1 text-[12px] transition", period === id ? "bg-alabaster/[0.08] text-alabaster" : "text-fog hover:text-mist")}
            >
              {PERIOD_SHORT[id]}
            </button>
          ))}
        </div>
      </section>

      {/* Chart */}
      <section className="animate-fade-up">
        <div className="h-[260px]">
          <ResponsiveContainer>
            <LineChart data={p.chart} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
              <XAxis
                dataKey="t"
                type="number"
                domain={["dataMin", "dataMax"]}
                tickFormatter={(t: number) => new Date(t).toLocaleDateString("en-GB", { month: "short", day: period === "1M" ? "numeric" : undefined })}
                tick={{ fill: "#4B5360", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                minTickGap={60}
              />
              <YAxis hide domain={["auto", "auto"]} />
              <ReferenceLine y={0} stroke="#1F2630" />
              <Tooltip
                cursor={{ stroke: "#2A3340" }}
                contentStyle={{ background: "#12161C", border: "1px solid #1F2630", borderRadius: 10, fontSize: 12 }}
                labelFormatter={(t) => new Date(Number(t)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                formatter={(v: number, k: string) => [`${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`, k === "me" ? d.owner : ETFS.find((e) => e.key === k)?.label ?? k]}
              />
              {ETFS.map((e) => (
                <Line key={e.key} dataKey={e.key} stroke={e.color} strokeOpacity={0.45} strokeWidth={1} dot={false} isAnimationActive={false} connectNulls />
              ))}
              <Line dataKey="me" stroke="#C9A96E" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-hairline md:grid-cols-4">
          <div className="bg-obsidian px-5 py-4">
            <div className="flex items-center gap-2 text-[12px] text-mist">
              <span className="h-1.5 w-1.5 rounded-full bg-gold" /> {d.owner}
            </div>
            <div className={cn("num mt-1 text-xl", tone(p.me))}>{fmt(p.me)}</div>
          </div>
          {best.map((e) => (
            <div key={e.key} className="bg-obsidian px-5 py-4">
              <div className="flex items-center gap-2 text-[12px] text-mist">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: e.color }} /> {e.label} <span className="text-fog">{e.key}</span>
              </div>
              <div className={cn("num mt-1 text-xl", tone(e.ret))}>{fmt(e.ret)}</div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-center text-[11px] text-fog">
          {method === "twr"
            ? "Time-weighted: money you added doesn't count as gains — the fair comparison with ETFs."
            : "Simple: profit ÷ the money you had invested, counting each deposit for the time it was in — like a broker's “Yield · Simple”."}
          {ccy !== "USD" && ` Converted to ${ccy} daily, including currency moves.`}
        </p>
      </section>

      {/* Holdings + allocation */}
      <section className="mt-16 grid grid-cols-1 gap-12 lg:grid-cols-[1.5fr_1fr] animate-fade-up">
        <div>
          <h2 className="mb-5 text-[12px] uppercase tracking-[0.2em] text-fog">Holdings</h2>
          <ul>
            {d.holdings.map((h) => (
              <li key={h.ticker} className="grid grid-cols-[64px_1fr_56px_64px] items-center gap-4 border-b border-hairline/60 py-3 last:border-0">
                <span className="num text-sm">{h.ticker}</span>
                <div className="min-w-0">
                  <div className="truncate text-[13px] text-mist">{h.name}</div>
                  <div className="mt-1.5 h-[3px] rounded-full bg-hairline">
                    <div className="h-full rounded-full bg-gold/70" style={{ width: `${Math.min(100, (h.weight / (d.holdings[0]?.weight || 1)) * 100)}%` }} />
                  </div>
                </div>
                <span className="num text-right text-sm">{(h.weight * 100).toFixed(1)}%</span>
                <span className={cn("num text-right text-[12px]", tone(h.sinceBought))}>{fmt(h.sinceBought, 0)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex justify-end gap-6 text-[11px] text-fog">
            <span>% of portfolio</span>
            <span>since bought</span>
          </div>
        </div>

        <div className="space-y-12">
          <div>
            <h2 className="mb-5 text-[12px] uppercase tracking-[0.2em] text-fog">Mix</h2>
            <div className="flex h-2 overflow-hidden rounded-full">
              {d.sectors.map((s, i) => (
                <div key={s.name} style={{ width: `${s.weight * 100}%`, background: PALETTE[i % PALETTE.length] }} title={`${s.name} ${(s.weight * 100).toFixed(1)}%`} />
              ))}
            </div>
            <ul className="mt-5 space-y-2.5">
              {d.sectors.map((s, i) => (
                <li key={s.name} className="flex items-center justify-between text-[13px]">
                  <span className="flex items-center gap-2.5 text-mist">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
                    {s.name}
                  </span>
                  <span className="num">{(s.weight * 100).toFixed(1)}%</span>
                </li>
              ))}
              {d.cashWeight >= 0.005 && (
                <li className="flex items-center justify-between text-[13px] text-fog">
                  <span>Cash</span>
                  <span className="num">{(d.cashWeight * 100).toFixed(1)}%</span>
                </li>
              )}
            </ul>
          </div>

          {years.length > 0 && (
            <div>
              <div className="mb-5 flex items-center justify-between">
                <h2 className="text-[12px] uppercase tracking-[0.2em] text-fog">Months</h2>
                {years.length > 1 ? (
                  <Toggle value={year} onChange={setYear} options={years.map((y) => ({ id: y, label: y }))} />
                ) : (
                  <span className="num text-[12px] text-fog">{year}</span>
                )}
              </div>
              <div className="grid grid-cols-6 gap-x-3 gap-y-4">
                {months.map((m, i) => (
                  <div key={i} className="text-center">
                    <div className="text-[10px] text-fog">{"JFMAMJJASOND"[i]}</div>
                    <div className={cn("num mt-1 text-[12px]", m ? (Math.abs(m.ret) < 0.005 ? "text-mist" : tone(m.ret)) : "text-hairline-strong")}>{m ? (Math.abs(m.ret) < 0.005 ? "0" : `${m.ret > 0 ? "+" : "−"}${Math.abs(m.ret * 100).toFixed(0)}`) : "·"}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <p className="mt-16 border-t border-hairline pt-5 text-center text-[11px] text-fog">
        {d.inception && `Tracking since ${new Date(d.inception).toLocaleDateString("en-GB", { month: "long", year: "numeric" })} · `}Dividends not included · For fun and discussion, not advice
      </p>
    </div>
  );
}
