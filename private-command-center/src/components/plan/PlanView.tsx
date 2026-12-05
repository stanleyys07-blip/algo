"use client";

import { ArrowRight, Check, Pause, PiggyBank, RotateCcw, Settings2, ShoppingCart } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { PALETTE } from "@/components/charts/charts";
import { openPalette } from "@/components/shell/CommandPalette";
import { useToast } from "@/components/shell/toast";
import { Badge, Card, CardHeader, Progress } from "@/components/ui/primitives";
import { money } from "@/lib/format";
import { classify, type PlanConfig, type PlanResult } from "@/lib/plan/plan";
import { cn } from "@/lib/utils";
import { resetPlanConfig, savePlanBudget, savePlanConfig } from "@/server/actions/general";

const p0 = (x: number) => `${Math.round(x * 100)}%`;

export function PlanView({
  plan,
  config,
  base,
  home,
  homeFx,
  minOrder,
  holdings,
}: {
  plan: PlanResult;
  config: PlanConfig;
  base: string;
  home: string;
  homeFx: number | null;
  minOrder: number;
  holdings: { ticker: string; name: string; assetClass: string; sector: string }[];
}) {
  // Distinct hues per group (skip the second gold tone in the palette).
  const ORDER = [0, 1, 2, 3, 5, 6, 7, 8, 9, 10];
  const color = (id: string) => PALETTE[ORDER[config.groups.findIndex((g) => g.id === id) % ORDER.length]];
  const m = (v: number) => money(v, base, { decimals: 0 });
  const done = plan.remaining <= 0;
  const monthName = new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" });
  const targetDate =
    plan.monthsToTarget !== null && plan.monthsToTarget > 0
      ? new Date(new Date().getFullYear(), new Date().getMonth() + plan.monthsToTarget, 1).toLocaleDateString("en-GB", { month: "short", year: "numeric" })
      : null;

  return (
    <div className="space-y-6">
      {/* This month */}
      <Card className="animate-fade-up overflow-hidden">
        <div className="border-b border-hairline bg-gradient-to-b from-gold/[0.05] to-transparent px-6 py-6 md:px-10">
          <div className="eyebrow text-gold/80">Your plan for {monthName}</div>
          <h2 className="display mt-3 max-w-4xl text-[30px] leading-tight">{plan.headline}</h2>
          <BudgetBar plan={plan} base={base} home={home} homeFx={homeFx} minOrder={minOrder} />
        </div>

        {!done && (
          <div className="divide-y divide-hairline">
            {plan.buys.map((b) => (
              <div key={b.groupId} className="flex flex-wrap items-center gap-4 px-6 py-4 md:px-10">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-hairline bg-obsidian font-mono text-[10px]" style={{ color: color(b.groupId) }}>
                  {b.ticker ? b.ticker.slice(0, 4) : <PiggyBank className="h-4 w-4" />}
                </div>
                <div className="min-w-[220px] flex-1">
                  <div className="text-[15px] font-medium">
                    {b.ticker ? (
                      <>
                        Buy {m(b.amount)} of {b.ticker}
                        {b.tickerName && b.tickerName !== b.ticker && <span className="text-mist"> · {b.tickerName}</span>}
                      </>
                    ) : b.groupId === "cash" ? (
                      <>Keep {m(b.amount)} as cash</>
                    ) : (
                      <>Put {m(b.amount)} into {b.groupName}</>
                    )}
                  </div>
                  <div className="mt-0.5 text-[13px] text-mist">
                    {b.why}
                    {b.approxShares !== null && b.price !== null && (
                      <span className="text-fog">
                        {" "}
                        ≈ {b.approxShares.toFixed(4)} shares at ~{money(b.price, base)}.
                      </span>
                    )}
                    {!b.ticker && b.groupId === "cash" && <span className="text-fog"> Just leave it in your moomoo account — nothing to buy.</span>}
                  </div>
                </div>
                <div className="num text-xl" style={{ color: color(b.groupId) }}>
                  {m(b.amount)}
                </div>
                {b.ticker && (
                  <button
                    className="btn-ghost h-8 text-xs"
                    onClick={() =>
                      openPalette("trade", {
                        ticker: b.ticker!,
                        side: "BUY",
                        quantity: b.approxShares ?? undefined,
                        price: b.price ?? undefined,
                        note: `Monthly plan · ${monthName}`,
                      })
                    }
                  >
                    <ShoppingCart className="h-3.5 w-3.5" /> Record buy
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {plan.paused.length > 0 && (
          <div className="flex items-start gap-3 border-t border-hairline bg-crimson/[0.03] px-6 py-4 md:px-10">
            <Pause className="mt-0.5 h-4 w-4 shrink-0 text-crimson" />
            <div className="text-[13px] text-mist">
              <span className="text-alabaster">Paused this month: </span>
              {plan.paused.map((p, i) => (
                <span key={p.name}>
                  {i > 0 && " · "}
                  {p.name} ({p0(p.weight)} now vs {p0(p.target)} target)
                </span>
              ))}
              . No need to sell — new money going elsewhere brings them down over time.
            </div>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Mix now vs target */}
        <Card className="animate-fade-up">
          <CardHeader eyebrow="Your mix" title="Now → after this month → target" />
          <div className="space-y-5 p-5">
            {plan.groups.map((g) => (
              <div key={g.id}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color(g.id) }} />
                    <span className="text-sm font-medium">{g.name}</span>
                    {g.paused ? <Badge tone="crimson">over target</Badge> : g.weight < g.target - 0.02 ? <Badge tone="emerald">needs more</Badge> : <Badge tone="mist">on track</Badge>}
                  </div>
                  <span className="num text-xs text-mist">
                    {p0(g.weight)} <ArrowRight className="inline h-3 w-3 text-fog" /> {p0(g.afterWeight)} <span className="text-fog">/ target {p0(g.target)}</span>
                  </span>
                </div>
                <div className="relative h-2.5 overflow-hidden rounded-full bg-hairline">
                  <div className="absolute inset-y-0 left-0 rounded-full opacity-40" style={{ width: `${Math.min(100, g.afterWeight * 100)}%`, background: color(g.id) }} />
                  <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, g.weight * 100)}%`, background: color(g.id) }} />
                  <div className="absolute -top-0.5 h-3.5 w-0.5 bg-alabaster" style={{ left: `${g.target * 100}%` }} title={`Target ${p0(g.target)}`} />
                </div>
                <div className="mt-1.5 text-[11px] text-fog">{g.members.length ? g.members.map((x) => x.ticker).join(" · ") : "Nothing here yet"}</div>
              </div>
            ))}
            <p className="text-[11px] text-fog">Solid bar = now · faded = after this month&apos;s plan · white line = target.</p>
          </div>
        </Card>

        {/* Projection */}
        <Card className="animate-fade-up">
          <CardHeader eyebrow="If you stick to it" title={plan.monthsToTarget === 0 ? "You're on target" : targetDate ? `On target in about ${plan.monthsToTarget} months (${targetDate})` : "Target is a long way off at this budget"} />
          <div className="px-5 pt-2 text-[13px] text-mist">
            Investing {m(plan.budget)} every month and never selling. Assumes prices stay where they are — real markets will speed this up or slow it down. Lines that start at the same level overlap.
          </div>
          <div className="h-[280px] px-2 pt-3">
            <ResponsiveContainer>
              <LineChart data={plan.projection.slice(0, 25).map((p) => ({ month: p.month, ...Object.fromEntries(Object.entries(p.weights).map(([k, v]) => [k, v * 100])) }))} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#1F2630" vertical={false} />
                <XAxis dataKey="month" tick={{ fill: "#6B7480", fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v: number) => (v === 0 ? "now" : `${v}m`)} />
                <YAxis tick={{ fill: "#6B7480", fontSize: 11 }} axisLine={false} tickLine={false} width={40} tickFormatter={(v: number) => `${v.toFixed(0)}%`} />
                <Tooltip
                  contentStyle={{ background: "#171C23", border: "1px solid #2A3340", borderRadius: 10, fontSize: 12 }}
                  labelFormatter={(v) => (Number(v) === 0 ? "Now" : `In ${v} month${Number(v) === 1 ? "" : "s"}`)}
                  formatter={(v: number, k: string) => [`${v.toFixed(1)}%`, config.groups.find((g) => g.id === k)?.name ?? k]}
                />
                {plan.monthsToTarget ? <ReferenceLine x={plan.monthsToTarget} stroke="#C9A96E" strokeDasharray="3 3" /> : null}
                {config.groups.map((g) => (
                  <Line key={g.id} type="monotone" dataKey={g.id} stroke={color(g.id)} strokeWidth={1.75} dot={false} isAnimationActive={false} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 px-5 pb-5 pt-2 text-[11px] text-mist">
            {config.groups.map((g) => (
              <span key={g.id} className="flex items-center gap-1.5">
                <span className="h-0.5 w-3 rounded" style={{ background: color(g.id) }} /> {g.name}
              </span>
            ))}
          </div>
        </Card>
      </div>

      <PlanEditor config={config} holdings={holdings} color={color} />

      <Card className="animate-fade-up">
        <CardHeader eyebrow="How this works" title="Rebalancing with new money — no selling" />
        <ol className="grid gap-4 p-5 text-[13px] leading-relaxed text-mist md:grid-cols-3">
          <li>
            <span className="text-alabaster">1. Groups and targets.</span> Your holdings are sorted into a few groups, each with a target share of the portfolio. You choose the targets below.
          </li>
          <li>
            <span className="text-alabaster">2. New money goes where it&apos;s needed.</span> Each month&apos;s budget only goes to groups below target — the further below, the more they get. Groups above target are paused.
          </li>
          <li>
            <span className="text-alabaster">3. Your mix drifts back on its own.</span> Because nothing is sold, there are no extra fees or taxes from selling. Buys you record this month count toward the budget automatically.
          </li>
        </ol>
        <p className="border-t border-hairline px-5 py-3 text-[11px] text-fog">A rule-of-thumb tool on your own data — not personal financial advice. The default targets are a starting point, not a recommendation.</p>
      </Card>
    </div>
  );
}

function BudgetBar({ plan, base, home, homeFx, minOrder }: { plan: PlanResult; base: string; home: string; homeFx: number | null; minOrder: number }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [edit, setEdit] = useState(false);
  const [budget, setBudget] = useState(String(plan.budget));
  const [min, setMin] = useState(String(minOrder));
  const used = Math.min(1, plan.budget ? plan.investedThisMonth / plan.budget : 0);
  return (
    <div className="mt-5 max-w-2xl">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="text-mist">
          Invested this month <span className="num text-alabaster">{money(plan.investedThisMonth, base, { decimals: 0 })}</span> of{" "}
          <span className="num text-alabaster">{money(plan.budget, base, { decimals: 0 })}</span>
          {homeFx && home !== base && <span className="text-fog"> (≈ {money(plan.budget / homeFx, home, { decimals: 0 })} a month)</span>}
        </span>
        {edit ? (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                const r = await savePlanBudget({ monthlyBudget: Number(budget), minOrder: Number(min) });
                toast(r);
                if (r.ok) setEdit(false);
              });
            }}
          >
            <label className="text-xs text-fog">Monthly</label>
            <input value={budget} onChange={(e) => setBudget(e.target.value)} className="field num h-8 w-24 text-xs" inputMode="decimal" />
            <label className="text-xs text-fog">Smallest buy</label>
            <input value={min} onChange={(e) => setMin(e.target.value)} className="field num h-8 w-16 text-xs" inputMode="decimal" />
            <button disabled={pending} className="btn-gold h-8 px-2.5 text-xs">
              <Check className="h-3.5 w-3.5" />
            </button>
          </form>
        ) : (
          <button className="btn-quiet h-7 text-xs" onClick={() => setEdit(true)}>
            Change budget
          </button>
        )}
      </div>
      <Progress value={used} tone={used >= 1 ? "emerald" : "gold"} />
    </div>
  );
}

function PlanEditor({ config, holdings, color }: { config: PlanConfig; holdings: { ticker: string; name: string; assetClass: string; sector: string }[]; color: (id: string) => string }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [groups, setGroups] = useState(config.groups.map((g) => ({ ...g, targetPct: String(Math.round(g.target * 1000) / 10) })));
  const [assign, setAssign] = useState<Record<string, string>>(() => Object.fromEntries(holdings.map((h) => [h.ticker, classify(h, config)])));
  const total = useMemo(() => groups.reduce((a, g) => a + (Number(g.targetPct) || 0), 0), [groups]);

  return (
    <details className="group">
      <summary className="card flex cursor-pointer list-none items-center justify-between px-5 py-4 hover:border-hairline-strong">
        <span className="flex items-center gap-2 text-sm">
          <Settings2 className="h-4 w-4 text-gold/80" /> Customise the plan <span className="text-fog">— targets, what to buy, and which group each holding is in</span>
        </span>
      </summary>
      <Card className="mt-3">
        <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <div className="eyebrow mb-3">Groups & targets</div>
            <div className="space-y-2">
              {groups.map((g, i) => (
                <div key={g.id} className="grid grid-cols-[12px_1fr_90px_110px] items-center gap-3">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color(g.id) }} />
                  <input value={g.name} onChange={(e) => setGroups((xs) => xs.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className="field h-8 text-xs" />
                  <div className="flex items-center gap-1">
                    <input value={g.targetPct} onChange={(e) => setGroups((xs) => xs.map((x, j) => (j === i ? { ...x, targetPct: e.target.value } : x)))} className="field num h-8 text-right text-xs" inputMode="decimal" />
                    <span className="text-xs text-fog">%</span>
                  </div>
                  <input
                    value={g.buyTicker}
                    disabled={g.id === "cash"}
                    onChange={(e) => setGroups((xs) => xs.map((x, j) => (j === i ? { ...x, buyTicker: e.target.value.toUpperCase() } : x)))}
                    placeholder="auto"
                    title="What to buy for this group. Blank = top up the group's smallest holding."
                    className="field num h-8 text-xs uppercase disabled:opacity-40"
                  />
                </div>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-[12px_1fr_90px_110px] gap-3 text-[11px] text-fog">
              <span />
              <span>Group</span>
              <span className={cn("num text-right", Math.abs(total - 100) > 0.5 ? "text-crimson" : "text-emerald")}>Total {total.toFixed(0)}%</span>
              <span>Buy with</span>
            </div>
          </div>
          <div>
            <div className="eyebrow mb-3">Which group is each holding in?</div>
            <div className="max-h-[320px] space-y-1.5 overflow-y-auto pr-1">
              {holdings
                .filter((h) => h.assetClass !== "CASH")
                .map((h) => (
                  <div key={h.ticker} className="flex items-center justify-between gap-3">
                    <span className="num text-xs">{h.ticker}</span>
                    <select value={assign[h.ticker]} onChange={(e) => setAssign((a) => ({ ...a, [h.ticker]: e.target.value }))} className="field h-7 w-52 text-xs">
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
            </div>
          </div>
        </div>
        <div className="flex justify-between gap-2 border-t border-hairline px-5 py-4">
          <button className="btn-quiet text-xs" disabled={pending} onClick={() => confirm("Reset groups and targets to the defaults?") && start(async () => toast(await resetPlanConfig()))}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset to defaults
          </button>
          <button
            className="btn-gold"
            disabled={pending || Math.abs(total - 100) > 0.5}
            onClick={() =>
              start(async () =>
                toast(
                  await savePlanConfig({
                    groups: groups.map(({ targetPct, ...g }) => ({ ...g, target: (Number(targetPct) || 0) / 100 })),
                    assign,
                  }),
                ),
              )
            }
          >
            {pending ? "Saving…" : "Save plan"}
          </button>
        </div>
      </Card>
    </details>
  );
}
