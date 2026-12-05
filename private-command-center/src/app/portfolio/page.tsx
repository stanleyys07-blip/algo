import { Activity, Layers, PieChart, ShieldAlert } from "lucide-react";

import { AccountPerformance } from "@/components/charts/AccountPerformance";
import { AllocationTabs } from "@/components/portfolio/AllocationTabs";
import { HoldingsTable } from "@/components/portfolio/HoldingsTable";
import { RefreshButton } from "@/components/portfolio/RefreshButton";
import { Badge, Card, CardHeader, PageHeader, Stat } from "@/components/ui/primitives";
import { getAdvisoryBundle } from "@/lib/advisory/load";
import { money, pct, signClass } from "@/lib/format";
import { cn } from "@/lib/utils";

export default async function PortfolioPage() {
  const { snapshot: s, risk: r, stats, settings } = await getAdvisoryBundle();
  const t = s.totals;
  const ccy = s.baseCurrency;
  const sec = s.secondaryCurrency;
  const live = (s.sources.yahoo ?? 0) + (s.sources.cache ?? 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Portfolio · Holdings & Performance"
        title={
          <>
            {settings.ownerName}&apos;s <span className="italic text-gold">Portfolio</span>
          </>
        }
        subtitle={
          <>
            {s.positions.filter((p) => p.assetClass !== "CASH").length} positions · base currency {ccy}
            {sec !== ccy ? ` · ${sec} shown for reference` : ""} · quotes {live ? "live (delayed) via Yahoo Finance" : "simulated — live feed unreachable"}
          </>
        }
        right={<RefreshButton />}
      />

      <Card className="animate-fade-up">
        <div className="grid grid-cols-2 gap-6 p-6 md:grid-cols-3 xl:grid-cols-6">
          <div className="col-span-2 md:col-span-1 xl:col-span-2">
            <div className="eyebrow">Net asset value</div>
            <div className="num mt-2 text-[40px] leading-none">{money(t.nav, ccy)}</div>
            <div className="num mt-2 text-xs text-mist">
              {sec !== ccy && s.fx[sec] ? `≈ ${money(t.nav / s.fx[sec], sec)} · ` : ""}cost {money(t.cost, ccy)}
            </div>
          </div>
          <Stat label="Today" value={money(t.dayChange, ccy, { sign: true })} tone={t.dayChange >= 0 ? "pos" : "neg"} sub={pct(t.dayChangePct, { sign: true })} />
          <Stat label="Unrealised P&L" value={money(t.unrealized, ccy, { sign: true })} tone={t.unrealized >= 0 ? "pos" : "neg"} sub={pct(t.unrealizedPct, { sign: true })} />
          <Stat label="Realised P&L" value={money(t.realized, ccy, { sign: true })} tone={t.realized >= 0 ? "pos" : "neg"} sub="from trade ledger" />
          <Stat label="Cash" value={money(t.cash, ccy)} sub={pct(r.cashWeight, { decimals: 2 }) + " of NAV"} />
        </div>
      </Card>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        <Card className="animate-fade-up xl:col-span-2">
          <CardHeader eyebrow="Performance" icon={Activity} title={`Your account vs ${s.benchmark.label}`} className="pb-4" />
          <AccountPerformance
            account={s.account}
            backtest={s.series}
            benchmarkLabel={s.benchmark.label}
            simulated={s.benchmark.source === "mock"}
            base={ccy}
            home={sec}
            homeFx={s.fx[sec] ?? null}
          />
        </Card>
        <div className="space-y-4">
          <Card className="animate-fade-up">
            <CardHeader eyebrow="Allocation" icon={PieChart} title="Exposure breakdown" />
            <div className="p-5">
              <AllocationTabs allocation={s.allocation} currency={ccy} nav={money(t.nav, ccy, { compact: true })} />
            </div>
          </Card>
          {stats && (
            <Card className="animate-fade-up">
              <CardHeader eyebrow="Current holdings · 1y backtest" title="How today's basket behaved" />
              <div className="grid grid-cols-3 gap-4 px-5 py-4">
                <Stat size="sm" label="1y return" value={pct(stats.returnP, { sign: true, decimals: 1 })} tone={stats.returnP >= 0 ? "pos" : "neg"} />
                <Stat size="sm" label="vs bench" value={pct(stats.excess, { sign: true, decimals: 1 })} tone={stats.excess >= 0 ? "pos" : "neg"} />
                <Stat size="sm" label="Realised vol" value={pct(stats.volP, { decimals: 1 })} />
                <Stat size="sm" label="Sharpe" value={stats.sharpeP.toFixed(2)} sub={`bench ${stats.sharpeB.toFixed(2)}`} />
                <Stat size="sm" label="Beta" value={stats.beta.toFixed(2)} />
                <Stat size="sm" label="Max DD" value={pct(stats.maxDrawdown, { decimals: 1 })} tone="neg" />
              </div>
              <p className="px-5 pb-4 text-[11px] text-fog">Today&apos;s quantities held constant for a year — a risk check on what you own now, not your actual return.</p>
            </Card>
          )}
        </div>
      </div>

      <Card className="animate-fade-up">
        <CardHeader eyebrow="Holdings manager" icon={Layers} title="Positions" right={<span className="flex items-center gap-3 text-[11px] text-fog"><Legend c="bg-emerald" t="live" /><Legend c="bg-sky" t="cached" /><Legend c="bg-amber" t="simulated" /><Legend c="bg-gold" t="manual" /></span>} />
        <div className="pt-4">
          <HoldingsTable positions={s.positions} base={ccy} />
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="animate-fade-up">
          <CardHeader eyebrow="Ex-ante risk model" icon={ShieldAlert} title="Risk & concentration" />
          <dl className="mt-3 divide-y divide-hairline/70 px-5 pb-4 text-sm">
            {[
              ["Expected return", pct(r.expectedReturn, { decimals: 1 })],
              ["Expected volatility", pct(r.expectedVol, { decimals: 1 })],
              ["Sharpe (heuristic)", r.sharpe.toFixed(2)],
              ["Equity beta", r.equityBeta.toFixed(2)],
              ["Herfindahl (HHI)", r.hhi.toFixed(3)],
              ["Effective positions", r.effectiveN.toFixed(1)],
              ["Top-5 weight", pct(r.top5Weight, { decimals: 1 })],
              ["Largest sector", `${r.maxSector.name} ${pct(r.maxSector.weight, { decimals: 0 })}`],
              ["Duration", `${r.durationYears.toFixed(1)} yrs`],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-2">
                <dt className="text-mist">{k}</dt>
                <dd className="num">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card className="animate-fade-up">
          <CardHeader eyebrow="Risk budget" title="Contribution to variance" />
          <ul className="mt-4 space-y-2.5 px-5 pb-5">
            {r.riskContribution.slice(0, 9).map((x) => (
              <li key={x.ticker} className="grid grid-cols-[56px_1fr_52px] items-center gap-3 text-sm">
                <span className="num text-xs">{x.ticker}</span>
                <div className="relative h-2 overflow-hidden rounded-full bg-hairline">
                  <div className="absolute inset-y-0 left-0 rounded-full bg-hairline-strong" style={{ width: `${x.weight * 100 * 2.5}%` }} />
                  <div className={cn("absolute inset-y-0 left-0 rounded-full", x.contribution > x.weight * 1.2 ? "bg-crimson/80" : "bg-gold/80")} style={{ width: `${x.contribution * 100 * 2.5}%`, height: "50%", top: "25%" }} />
                </div>
                <span className="num text-right text-xs">{pct(x.contribution, { decimals: 1 })}</span>
              </li>
            ))}
          </ul>
          <p className="px-5 pb-5 text-[11px] text-fog">Grey = capital weight · gold/red = share of portfolio variance (red when risk share exceeds 1.2× capital).</p>
        </Card>
        <Card className="animate-fade-up">
          <CardHeader eyebrow="Correlation overlap" title="Clustered exposures" />
          <ul className="mt-3 divide-y divide-hairline/70 px-5 pb-4 text-sm">
            {r.highCorrPairs.map((p) => (
              <li key={p.a + p.b} className="flex items-center justify-between py-2">
                <span className="num">
                  {p.a} <span className="text-fog">↔</span> {p.b}
                </span>
                <span className="num text-xs text-mist">
                  ρ {p.rho.toFixed(2)} · <span className={signClass(-p.combined)}>{pct(p.combined, { decimals: 1 })}</span>
                </span>
              </li>
            ))}
            {r.overlaps.map((o) => (
              <li key={o.ticker} className="flex items-center justify-between py-2">
                <span>
                  <span className="num">{o.ticker}</span> <span className="text-xs text-fog">look-through via {[...new Set(o.sources)].join(", ")}</span>
                </span>
                <span className="num text-xs">{pct(o.total, { decimals: 1 })}</span>
              </li>
            ))}
            {r.highCorrPairs.length + r.overlaps.length === 0 && <li className="py-6 text-center text-mist">No clustered pairs above ρ 0.75.</li>}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Legend({ c, t }: { c: string; t: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("h-1.5 w-1.5 rounded-full", c)} />
      {t}
    </span>
  );
}
