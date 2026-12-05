"use client";

import { RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { Position } from "@/lib/finance/portfolio";
import { PRESETS, runStress, ZERO_SHOCKS, type Shocks } from "@/lib/finance/stress";
import { money, pct } from "@/lib/format";
import { cn } from "@/lib/utils";

const SLIDERS: { key: keyof Shocks; label: string; min: number; max: number; step: number; fmt: (v: number) => string }[] = [
  { key: "equity", label: "Whole stock market", min: -0.5, max: 0.3, step: 0.01, fmt: (v) => pct(v, { sign: true, decimals: 0 }) },
  { key: "tech", label: "Extra move in tech & AI stocks", min: -0.5, max: 0.3, step: 0.01, fmt: (v) => pct(v, { sign: true, decimals: 0 }) },
  { key: "ratesBps", label: "Interest rates", min: -300, max: 300, step: 25, fmt: (v) => `${v > 0 ? "+" : ""}${v}bps` },
  { key: "gbp", label: "British pound vs US dollar", min: -0.2, max: 0.2, step: 0.01, fmt: (v) => pct(v, { sign: true, decimals: 0 }) },
  { key: "otherFx", label: "Other currencies vs US dollar", min: -0.2, max: 0.2, step: 0.01, fmt: (v) => pct(v, { sign: true, decimals: 0 }) },
  { key: "crypto", label: "Crypto", min: -0.8, max: 0.5, step: 0.05, fmt: (v) => pct(v, { sign: true, decimals: 0 }) },
];

export function StressTester({ positions, base, home, homeFx }: { positions: Position[]; base: string; home?: string; homeFx?: number | null }) {
  const [shocks, setShocks] = useState<Shocks>(PRESETS[1].shocks);
  const [preset, setPreset] = useState<string | null>(PRESETS[1].id);
  const res = useMemo(() => runStress(positions, shocks, base), [positions, shocks, base]);
  const nav = res.stressedNav - res.total;
  const bars = res.byPosition.filter((b) => Math.abs(b.impact) > 0.005).slice(0, 12);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div>
        <div className="mb-4 flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              title={p.blurb}
              onClick={() => (setShocks(p.shocks), setPreset(p.id))}
              className={cn("rounded-md border px-2.5 py-1 text-xs transition", preset === p.id ? "border-gold/50 bg-gold-soft text-gold" : "border-hairline text-mist hover:border-hairline-strong hover:text-alabaster")}
            >
              {p.label}
            </button>
          ))}
          <button onClick={() => (setShocks(ZERO_SHOCKS), setPreset(null))} className="btn-quiet h-7 text-xs">
            <RotateCcw className="h-3 w-3" /> Reset
          </button>
        </div>
        <p className="mb-4 text-xs text-fog">{preset ? PRESETS.find((p) => p.id === preset)?.blurb : "Drag the sliders to build your own scenario."}</p>
        <div className="space-y-4">
          {SLIDERS.map((s) => (
            <div key={s.key}>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="text-mist">{s.label}</span>
                <span className={cn("num", shocks[s.key] > 0 ? "text-emerald" : shocks[s.key] < 0 ? "text-crimson" : "text-fog")}>{s.fmt(shocks[s.key])}</span>
              </div>
              <input
                type="range"
                min={s.min}
                max={s.max}
                step={s.step}
                value={shocks[s.key]}
                onChange={(e) => (setShocks((x) => ({ ...x, [s.key]: Number(e.target.value) })), setPreset(null))}
                className="w-full accent-[#C9A96E]"
              />
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="grid grid-cols-3 gap-4 rounded-xl border border-hairline bg-obsidian/50 p-4">
          <div>
            <div className="eyebrow">Estimated impact</div>
            <div className={cn("num mt-1.5 text-2xl", res.total >= 0 ? "text-emerald" : "text-crimson")}>{money(res.total, base, { sign: true })}</div>
          </div>
          <div>
            <div className="eyebrow">% of NAV</div>
            <div className={cn("num mt-1.5 text-2xl", res.total >= 0 ? "text-emerald" : "text-crimson")}>{pct(res.totalPct, { sign: true, decimals: 1 })}</div>
          </div>
          <div>
            <div className="eyebrow">Stressed NAV</div>
            <div className="num mt-1.5 text-2xl">{money(res.stressedNav, base)}</div>
            <div className="num text-[11px] text-fog">from {money(nav, base)}</div>
          </div>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-alabaster/90">
          {Math.abs(res.total) < 0.5 ? (
            "No meaningful impact — pick a scenario or move a slider."
          ) : (
            <>
              If this happened, your portfolio would likely {res.total < 0 ? "fall" : "rise"} by about{" "}
              <span className={res.total < 0 ? "text-crimson" : "text-emerald"}>
                {money(Math.abs(res.total), base, { decimals: 0 })} ({pct(Math.abs(res.totalPct), { decimals: 0 })})
              </span>
              {home && homeFx && home !== base ? ` — roughly ${money(Math.abs(res.total) / homeFx, home, { decimals: 0 })}` : ""}.
              {res.worst && res.total < 0 ? ` ${res.worst.ticker} would be hit hardest.` : ""}
            </>
          )}
        </p>
        <div className="mt-4" style={{ height: Math.max(180, bars.length * 26) }}>
          <ResponsiveContainer>
            <BarChart data={bars} layout="vertical" margin={{ left: 0, right: 16, top: 0, bottom: 0 }}>
              <XAxis type="number" hide domain={[(min: number) => Math.min(0, min), (max: number) => Math.max(0, max)]} />
              <YAxis type="category" dataKey="ticker" width={64} tick={{ fill: "#9AA3AF", fontSize: 11, fontFamily: "JetBrains Mono Variable" }} axisLine={false} tickLine={false} />
              <Tooltip
                cursor={{ fill: "#1A2029" }}
                contentStyle={{ background: "#171C23", border: "1px solid #2A3340", borderRadius: 10, fontSize: 12 }}
                formatter={(v: number, _n, item) => [`${money(v, base, { sign: true })} (${pct((item.payload as { impactPct: number }).impactPct, { sign: true, decimals: 1 })})`, "Impact"]}
              />
              <Bar dataKey="impact" radius={[3, 3, 3, 3]} barSize={14} isAnimationActive={false}>
                {bars.map((b) => (
                  <Cell key={b.ticker} fill={b.impact >= 0 ? "#3FB68B" : "#C8545C"} fillOpacity={0.85} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-fog">
          Rough estimate: each holding&apos;s sensitivity to the market (beta), how tech-heavy it is, and how it typically reacts to interest rates and currencies. Real crashes can be worse — use it to compare scenarios, not as a forecast.
        </p>
      </div>
    </div>
  );
}
