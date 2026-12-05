"use client";

import { useState } from "react";
import { Area, AreaChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { money, pct } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Restrained palette: champagne first, then cool neutrals. */
export const PALETTE = ["#C9A96E", "#6F9FD8", "#3FB68B", "#B58AD8", "#D9A443", "#5FB7C2", "#C8545C", "#8C96A3", "#E2C78F", "#4E6E9A", "#7C9A72", "#A0766A"];

const tooltipStyle = {
  background: "#171C23",
  border: "1px solid #2A3340",
  borderRadius: 10,
  fontSize: 12,
  color: "#F3F4F6",
  boxShadow: "0 12px 30px -12px rgba(0,0,0,.7)",
};

export function Donut({
  data,
  currency = "USD",
  centerLabel,
  centerValue,
  height = 220,
  stacked = false,
}: {
  data: { name: string; value: number; weight: number }[];
  currency?: string;
  centerLabel?: string;
  centerValue?: string;
  height?: number;
  stacked?: boolean;
}) {
  const [active, setActive] = useState<number | null>(null);
  const a = active !== null ? data[active] : null;
  return (
    <div className={cn("grid grid-cols-1 items-center gap-4", !stacked && "sm:grid-cols-[minmax(180px,220px)_1fr]")}>
      <div className={cn("relative", stacked && "mx-auto w-full max-w-[220px]")} style={{ height }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="68%"
              outerRadius="96%"
              paddingAngle={1.5}
              stroke="none"
              onMouseEnter={(_, i) => setActive(i)}
              onMouseLeave={() => setActive(null)}
              isAnimationActive
              animationDuration={700}
            >
              {data.map((_, i) => (
                <Cell key={i} fill={PALETTE[i % PALETTE.length]} opacity={active === null || active === i ? 1 : 0.35} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <div className="eyebrow">{a ? a.name : centerLabel}</div>
          <div className="num mt-1 text-lg">{a ? pct(a.weight, { decimals: 1 }) : centerValue}</div>
          {a && <div className="num text-xs text-mist">{money(a.value, currency, { compact: true })}</div>}
        </div>
      </div>
      <ul className="space-y-1.5">
        {data.slice(0, 9).map((d, i) => (
          <li
            key={d.name}
            className={cn("flex items-center justify-between gap-3 rounded-md px-2 py-1 text-sm transition-colors", active === i && "bg-slate-hover")}
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive(null)}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} />
              <span className="truncate text-mist">{d.name}</span>
            </span>
            <span className="num text-alabaster">{pct(d.weight, { decimals: 1 })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PerformanceChart({ data, benchmarkLabel, height = 260 }: { data: { t: number; portfolio: number; benchmark: number }[]; benchmarkLabel: string; height?: number }) {
  const [range, setRange] = useState<"1M" | "3M" | "6M" | "1Y">("1Y");
  const days = { "1M": 21, "3M": 63, "6M": 126, "1Y": 9999 }[range];
  const sliced = data.slice(-days);
  const p0 = sliced[0]?.portfolio ?? 100;
  const b0 = sliced[0]?.benchmark ?? 100;
  const rebased = sliced.map((d) => ({ t: d.t, portfolio: (d.portfolio / p0 - 1) * 100, benchmark: (d.benchmark / b0 - 1) * 100 }));
  const last = rebased[rebased.length - 1];
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 px-5">
        <div className="flex items-center gap-5 text-xs">
          <span className="flex items-center gap-2 text-mist">
            <span className="h-0.5 w-4 rounded bg-gold" /> Portfolio <span className={cn("num", (last?.portfolio ?? 0) >= 0 ? "text-emerald" : "text-crimson")}>{last ? `${last.portfolio >= 0 ? "+" : ""}${last.portfolio.toFixed(2)}%` : ""}</span>
          </span>
          <span className="flex items-center gap-2 text-mist">
            <span className="h-0.5 w-4 rounded bg-sky" /> {benchmarkLabel} <span className="num text-alabaster">{last ? `${last.benchmark >= 0 ? "+" : ""}${last.benchmark.toFixed(2)}%` : ""}</span>
          </span>
        </div>
        <div className="flex rounded-lg border border-hairline p-0.5">
          {(["1M", "3M", "6M", "1Y"] as const).map((r) => (
            <button key={r} onClick={() => setRange(r)} className={cn("num rounded-md px-2.5 py-1 text-[11px] transition", r === range ? "bg-slate-hover text-gold" : "text-fog hover:text-alabaster")}>
              {r}
            </button>
          ))}
        </div>
      </div>
      <div style={{ height }}>
        <ResponsiveContainer>
          <AreaChart data={rebased} margin={{ top: 4, right: 20, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="gold-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#C9A96E" stopOpacity={0.28} />
                <stop offset="100%" stopColor="#C9A96E" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#1F2630" vertical={false} />
            <XAxis
              dataKey="t"
              type="number"
              domain={["dataMin", "dataMax"]}
              tickFormatter={(t: number) => new Date(t).toLocaleDateString("en-GB", { month: "short", day: range === "1M" ? "2-digit" : undefined })}
              tick={{ fill: "#6B7480", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              minTickGap={40}
            />
            <YAxis tickFormatter={(v: number) => `${v.toFixed(0)}%`} tick={{ fill: "#6B7480", fontSize: 11 }} axisLine={false} tickLine={false} width={44} />
            <Tooltip
              contentStyle={tooltipStyle}
              labelFormatter={(t) => new Date(Number(t)).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
              formatter={(v: number, n: string) => [`${v >= 0 ? "+" : ""}${v.toFixed(2)}%`, n === "portfolio" ? "Portfolio" : benchmarkLabel]}
              cursor={{ stroke: "#2A3340" }}
            />
            <Area type="monotone" dataKey="benchmark" stroke="#6F9FD8" strokeWidth={1.25} fill="transparent" dot={false} isAnimationActive={false} />
            <Area type="monotone" dataKey="portfolio" stroke="#C9A96E" strokeWidth={1.75} fill="url(#gold-fill)" dot={false} animationDuration={800} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function Sparkline({ data, height = 44, positive }: { data: number[]; height?: number; positive?: boolean }) {
  const color = positive === undefined ? "#C9A96E" : positive ? "#3FB68B" : "#C8545C";
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <LineChart data={data.map((v, i) => ({ i, v }))} margin={{ top: 2, right: 0, left: 0, bottom: 2 }}>
          <YAxis hide domain={["dataMin", "dataMax"]} />
          <Line type="monotone" dataKey="v" stroke={color} strokeWidth={1.5} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
