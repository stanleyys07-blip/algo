// Offline, rule-based "Investment Committee" engine. Every statement is derived
// from the computed portfolio numbers — no external calls. The same findings
// are passed to Claude as ground truth when live AI memos are enabled.

import { periodStats } from "@/lib/finance/performance";
import type { PortfolioSnapshot, SeriesStats } from "@/lib/finance/portfolio";
import type { RiskReport } from "@/lib/finance/risk";
import { PRESETS, runStress } from "@/lib/finance/stress";
import { money, pct } from "@/lib/format";
import type { Severity } from "@/lib/types";
import { sum } from "@/lib/utils";

export type DeskId = "macro" | "equity" | "execution";

export const DESKS: Record<DeskId, { name: string; lead: string }> = {
  macro: { name: "Macro & Asset Allocation Strategy", lead: "Chief Investment Strategist" },
  equity: { name: "Equity Research · Concentration Risk", lead: "Head of Concentration Risk" },
  execution: { name: "Portfolio Execution · Rebalancing", lead: "Senior Execution Advisor" },
};

export interface Finding {
  desk: DeskId;
  severity: Severity;
  title: string;
  detail: string;
  metric?: string;
}

export type ActionKind = "REBALANCE" | "HEDGE" | "WATCHLIST" | "TAX";

export interface Action {
  kind: ActionKind;
  title: string;
  rationale: string;
  sizing?: string;
  severity: Severity;
}

export interface TradeLite {
  ticker: string;
  side: string;
  quantity: number;
  price: number;
  realizedPnl: number | null;
  tradedAt: string;
}

export interface Memo {
  generatedAt: string;
  headline: string;
  summary: string[];
  findings: Finding[];
  actions: Action[];
  topAlert: Finding | null;
  stress: { label: string; impact: number; impactPct: number }[];
  disclaimer: string;
}

export const DISCLAIMER =
  "For personal, educational use only. This memo is generated from your own data by heuristic models and/or an AI system; it is not investment, tax or legal advice, and is not a recommendation to buy or sell any security. Risk figures use simplified assumptions (static correlations, factor betas, long-run vol estimates) and can be materially wrong. Consider your objectives and consult a regulated adviser before acting.";

const RANK: Record<Severity, number> = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };

/** Tickers treated as one "AI compute & semiconductors" theme. */
export const AI_INFRA = new Set(["NVDA", "AMD", "AVGO", "TSM", "SKHY", "ASML", "MU", "ARM", "SMCI", "VRT", "ANET", "MRVL", "QCOM", "INTC", "AMAT", "LRCX", "KLAC"]);

export function buildMemo(input: {
  snapshot: PortfolioSnapshot;
  risk: RiskReport;
  stats: SeriesStats | null;
  trades: TradeLite[];
  riskFreeRate: number;
}): Memo {
  const { snapshot: s, risk: r, stats, trades } = input;
  const ccy = s.baseCurrency;
  const nav = s.totals.nav;
  const f: Finding[] = [];
  const a: Action[] = [];
  const P = s.positions;
  const m = (v: number) => money(v, ccy);

  const equityW = sum(P.filter((p) => ["EQUITY", "ETF", "FUND"].includes(p.assetClass)).map((p) => p.weight));
  const bondW = sum(P.filter((p) => p.assetClass === "BOND").map((p) => p.weight));
  const usW = sum(P.filter((p) => p.geography === "US").map((p) => p.weight));
  const aiNames = P.filter((p) => AI_INFRA.has(p.ticker));
  const aiW = sum(aiNames.map((p) => p.weight));
  const stress = PRESETS.map((pr) => {
    const res = runStress(P, pr.shocks, ccy);
    return { label: pr.label, impact: res.total, impactPct: res.totalPct };
  });
  const crash = runStress(P, { equity: -0.2, tech: 0, ratesBps: 0, gbp: 0, otherFx: 0, crypto: 0 }, ccy);

  // ───────────────────────── Macro & allocation ─────────────────────────
  if (equityW >= 0.9 && bondW < 0.05) {
    f.push({
      desk: "macro",
      severity: "high",
      title: `No defensive ballast — ${pct(equityW, { decimals: 0 })} equities, ${pct(bondW, { decimals: 0 })} bonds`,
      detail: `Portfolio duration is ${r.durationYears.toFixed(1)} yrs and cash is ${pct(r.cashWeight, { decimals: 1 })}. There is nothing that typically rallies in an equity drawdown; a −20% equity shock maps to roughly ${m(crash.total)} (${pct(crash.totalPct, { decimals: 1 })}).`,
      metric: `β ${r.equityBeta.toFixed(2)}`,
    });
    a.push({
      kind: "HEDGE",
      severity: "medium",
      title: "Consider a defensive sleeve (intermediate Treasuries / aggregate bonds)",
      rationale: "Negative-to-low equity correlation dampens drawdowns and creates rebalancing fuel. Size to your horizon: a student with steady contributions may reasonably hold less.",
      sizing: `10% ≈ ${m(nav * 0.1)} via new contributions rather than selling winners`,
    });
  }
  if (r.equityBeta > 1.15)
    f.push({
      desk: "macro",
      severity: r.equityBeta > 1.35 ? "high" : "medium",
      title: `Portfolio beta of ${r.equityBeta.toFixed(2)} amplifies market moves`,
      detail: `For every 10% move in global equities the book is modelled to move ~${(r.equityBeta * 10).toFixed(0)}%. Ex-ante volatility is ${pct(r.expectedVol, { decimals: 1 })} vs ~16% for the S&P 500.`,
      metric: `σ ${pct(r.expectedVol, { decimals: 0 })}`,
    });
  if (r.growthTilt > 0.6)
    f.push({
      desk: "macro",
      severity: "medium",
      title: `Strong growth/duration-of-earnings tilt (${pct(r.growthTilt, { decimals: 0 })})`,
      detail: `Long-duration growth equities de-rate when real yields rise. Modelled "Rates +100bps" impact: ${m(stress[0].impact)} (${pct(stress[0].impactPct, { decimals: 1 })}).`,
    });
  if (r.cashWeight < 0.02)
    a.push({
      kind: "REBALANCE",
      severity: "low",
      title: "Hold a small cash buffer",
      rationale: `Cash is ${pct(r.cashWeight, { decimals: 2 })} of NAV. A modest buffer lets you buy drawdowns without forced selling and absorbs FX on deposits.`,
      sizing: `3–5% ≈ ${m(nav * 0.03)}–${m(nav * 0.05)}`,
    });
  if (usW > 0.8)
    f.push({
      desk: "macro",
      severity: "low",
      title: `US-centric: ${pct(usW, { decimals: 0 })} of NAV is US-listed/US-domiciled`,
      detail: `Non-US exposure is mainly via ${P.filter((p) => p.geography !== "US" && p.assetClass !== "CASH").map((p) => p.ticker).join(", ") || "none"}. Europe, Japan and broad EM are absent.`,
    });
  if (s.secondaryCurrency && s.secondaryCurrency !== ccy) {
    const fx = s.fx[s.secondaryCurrency];
    if (fx)
      f.push({
        desk: "macro",
        severity: "info",
        title: `Home-currency lens: ${money(nav / fx, s.secondaryCurrency)} at ${ccy}/${s.secondaryCurrency} ${(1 / fx).toFixed(3)}`,
        detail: `All assets are ${ccy}-denominated while your spending currency is ${s.secondaryCurrency}; a 5% move in ${ccy}/${s.secondaryCurrency} changes the home-currency value by ~${money((nav / fx) * 0.05, s.secondaryCurrency)} with no change in the underlying assets.`,
      });
  }
  const ytd = periodStats(s.account.points, "YTD");
  if (ytd)
    f.push({
      desk: "macro",
      severity: "info",
      title: `${s.benchmark.source === "mock" ? "[Simulated prices] " : ""}Actual account YTD: ${pct(ytd.twr, { sign: true, decimals: 1 })} time-weighted (${m(ytd.pnl)}) vs ${s.benchmark.label} ${pct(ytd.bench, { sign: true, decimals: 1 })}`,
      detail: `Reconstructed from your trade ledger. Best month ${bestWorst(s.account.months, 1)}, worst ${bestWorst(s.account.months, -1)}. Compare with the backtest below: the gap between the two shows how much of the result came from trading decisions versus what you hold today.`,
    });
  if (stats)
    f.push({
      desk: "macro",
      severity: s.benchmark.source === "mock" ? "info" : stats.excess >= 0 ? "info" : "low",
      title: `${s.benchmark.source === "mock" ? "[Simulated prices] " : ""}1y backtest of current holdings: ${pct(stats.returnP, { sign: true, decimals: 1 })} vs ${s.benchmark.label} ${pct(stats.returnB, { sign: true, decimals: 1 })}`,
      detail: `Realised vol ${pct(stats.volP, { decimals: 1 })} (benchmark ${pct(stats.volB, { decimals: 1 })}), beta ${stats.beta.toFixed(2)}, tracking error ${pct(stats.trackingError, { decimals: 1 })}, max drawdown ${pct(stats.maxDrawdown, { decimals: 1 })}. Sharpe ${stats.sharpeP.toFixed(2)} vs ${stats.sharpeB.toFixed(2)}. (Holds today's quantities constant — not your actual time-weighted return.)`,
    });

  // ─────────────────────── Equity research / concentration ───────────────────────
  if (aiW > 0.3)
    f.push({
      desk: "equity",
      severity: aiW > 0.45 ? "critical" : "high",
      title: `Single-theme concentration: AI compute & semis = ${pct(aiW, { decimals: 1 })} of NAV`,
      detail: `${aiNames.map((p) => `${p.ticker} ${pct(p.weight, { decimals: 1 })}`).join(", ")}. These names share one demand driver (big-tech AI spending) and ${aiCorrText(r, aiNames.map((p) => p.ticker))} — in a spending pause they would likely fall together. "Tech Drawdown −20%" scenario: ${m(stress[1].impact)} (${pct(stress[1].impactPct, { decimals: 1 })}).`,
      metric: `${aiNames.length} names`,
    });
  if (r.maxSector.weight > 0.35)
    f.push({
      desk: "equity",
      severity: r.maxSector.weight > 0.5 ? "high" : "medium",
      title: `${r.maxSector.name} is ${pct(r.maxSector.weight, { decimals: 1 })} of the portfolio`,
      detail: `A diversified global index holds roughly 25–30% in Technology. Sectors with zero exposure: ${absentSectors(P).join(", ") || "none"}.`,
    });
  if (r.topWeight.weight > 0.1)
    f.push({
      desk: "equity",
      severity: r.topWeight.weight > 0.18 ? "high" : "medium",
      title: `Largest single name: ${r.topWeight.ticker} at ${pct(r.topWeight.weight, { decimals: 1 })}`,
      detail: `Top 5 positions = ${pct(r.top5Weight, { decimals: 1 })}. A 30% single-stock drawdown in ${r.topWeight.ticker} would cost ~${m(nav * r.topWeight.weight * 0.3)}.`,
    });
  f.push({
    desk: "equity",
    severity: r.effectiveN < 8 ? "medium" : "info",
    title: `Effective number of positions: ${r.effectiveN.toFixed(1)} (of ${P.filter((p) => p.assetClass !== "CASH").length} held)`,
    detail: `Herfindahl index ${r.hhi.toFixed(3)}. Ex-ante expected return ${pct(r.expectedReturn, { decimals: 1 })}, volatility ${pct(r.expectedVol, { decimals: 1 })}, Sharpe heuristic ${r.sharpe.toFixed(2)} at a ${pct(input.riskFreeRate, { decimals: 2 })} risk-free rate.`,
  });
  const topRisk = r.riskContribution.slice(0, 3);
  if (topRisk.length)
    f.push({
      desk: "equity",
      severity: "info",
      title: `Risk budget: ${topRisk.map((t) => t.ticker).join(", ")} drive ${pct(sum(topRisk.map((t) => t.contribution)), { decimals: 0 })} of variance`,
      detail: topRisk.map((t) => `${t.ticker}: ${pct(t.weight, { decimals: 1 })} of capital → ${pct(t.contribution, { decimals: 1 })} of risk`).join("; ") + ".",
    });
  if (r.highCorrPairs.length)
    f.push({
      desk: "equity",
      severity: "low",
      title: "Correlation overlap",
      detail: r.highCorrPairs.slice(0, 4).map((pp) => `${pp.a}/${pp.b} ρ≈${pp.rho.toFixed(2)} (${pct(pp.combined, { decimals: 1 })} combined)`).join("; ") + ".",
    });
  for (const o of r.overlaps.slice(0, 3))
    f.push({
      desk: "equity",
      severity: "low",
      title: `Look-through overlap in ${o.ticker}`,
      detail: `Held directly at ${pct(o.direct, { decimals: 1 })} and again via ${[...new Set(o.sources)].join(", ")} (+${pct(o.viaFunds, { decimals: 2 })}). True exposure ${pct(o.total, { decimals: 1 })}.`,
    });

  // ─────────────────────────── Execution / rebalancing ───────────────────────────
  const capW = 0.12;
  for (const p of P.filter((p) => p.weight > 0.15 && p.assetClass !== "CASH"))
    a.push({
      kind: "REBALANCE",
      severity: "medium",
      title: `Trim ${p.ticker} toward ${pct(capW, { decimals: 0 })}`,
      rationale: `${p.ticker} is ${pct(p.weight, { decimals: 1 })} of NAV with ${pct(p.unrealizedPct, { sign: true, decimals: 1 })} unrealised. A position cap keeps one earnings print from dominating outcomes.`,
      sizing: `Sell ≈ ${m(p.marketValue - nav * capW)} (${((p.marketValue - nav * capW) / (p.price * p.fx)).toFixed(4)} sh)`,
    });
  for (const p of P.filter((p) => p.unrealizedPct > 0.75 && p.weight > 0.03))
    a.push({
      kind: "REBALANCE",
      severity: "low",
      title: `Bank part of the ${p.ticker} gain`,
      rationale: `${p.ticker} is up ${pct(p.unrealizedPct, { decimals: 0 })} on cost. Trimming back to cost-weight or recycling into under-owned sectors reduces theme concentration without exiting the thesis.`,
      sizing: `Recover cost basis ≈ ${m(p.costBasis)}`,
    });
  const losers = P.filter((p) => p.unrealizedPct < -0.15 && p.assetClass !== "CASH").sort((x, y) => x.unrealizedPct - y.unrealizedPct);
  if (losers.length) {
    f.push({
      desk: "execution",
      severity: "medium",
      title: `${losers.length} position${losers.length > 1 ? "s" : ""} more than 15% under water`,
      detail: losers.map((p) => `${p.ticker} ${pct(p.unrealizedPct, { decimals: 1 })} (${m(p.unrealized)})`).join(", ") + ". Re-underwrite each thesis: would you buy it today at this price and weight?",
    });
    a.push({
      kind: "TAX",
      severity: "low",
      title: "Review loss-harvesting eligibility",
      rationale: `Unrealised losses of ${m(sum(losers.map((p) => p.unrealized)))} may offset realised gains (${m(s.totals.realized)} this ledger). Rules are jurisdiction-specific — e.g. the UK 30-day "bed & breakfast" rule and US wash-sale rule — so confirm your tax residency first.`,
    });
  }
  const recent = trades.filter((t) => Date.now() - new Date(t.tradedAt).getTime() < 90 * 86_400_000);
  if (recent.length) {
    const turnover = sum(recent.map((t) => t.quantity * t.price));
    f.push({
      desk: "execution",
      severity: turnover / Math.max(nav, 1) > 0.5 ? "medium" : "info",
      title: `${recent.length} fills in the last 90 days · turnover ${m(turnover)} (${pct(turnover / Math.max(nav, 1), { decimals: 0 })} of NAV)`,
      detail:
        `Buys: ${[...new Set(recent.filter((t) => t.side === "BUY").map((t) => t.ticker))].join(", ") || "—"}. ` +
        `Sells: ${[...new Set(recent.filter((t) => t.side === "SELL").map((t) => t.ticker))].join(", ") || "—"}.` +
        recentShift(recent),
    });
  }
  const absent = absentSectors(P);
  if (absent.length >= 3)
    a.push({
      kind: "WATCHLIST",
      severity: "low",
      title: "Re-establish a core index sleeve",
      rationale: `A broad ETF (VT for global, VOO for US) adds instant exposure to ${absent.slice(0, 4).join(", ")} and lowers single-theme risk. Direct new contributions there until it reaches your target weight.`,
      sizing: `Target 25–40% core ≈ ${m(nav * 0.25)}–${m(nav * 0.4)}`,
    });
  if (aiW > 0.3)
    a.push({
      kind: "HEDGE",
      severity: "medium",
      title: "Cap the AI-compute theme",
      rationale: `Set a theme ceiling (e.g. 30% of NAV) and route new money elsewhere until it is met. Options-based hedges are rarely economic at this account size; sizing discipline is the efficient hedge.`,
      sizing: `Excess over 30% ≈ ${m((aiW - 0.3) * nav)}`,
    });

  f.sort((x, y) => RANK[x.severity] - RANK[y.severity]);
  a.sort((x, y) => RANK[x.severity] - RANK[y.severity]);
  const topAlert = f[0] ?? null;

  const summary = [
    `NAV ${m(nav)} across ${P.filter((p) => p.assetClass !== "CASH").length} positions; unrealised ${m(s.totals.unrealized)} (${pct(s.totals.unrealizedPct, { sign: true, decimals: 1 })}), realised ${m(s.totals.realized)}.`,
    `Ex-ante: return ${pct(r.expectedReturn, { decimals: 1 })}, volatility ${pct(r.expectedVol, { decimals: 1 })}, beta ${r.equityBeta.toFixed(2)}, effective N ${r.effectiveN.toFixed(1)}.`,
    topAlert ? `Primary concern: ${topAlert.title}.` : "No material concentration flags.",
    `Worst modelled scenario: ${stress.slice().sort((x, y) => x.impact - y.impact)[0].label} at ${m(stress.slice().sort((x, y) => x.impact - y.impact)[0].impact)}.`,
  ];
  const headline =
    topAlert && RANK[topAlert.severity] <= 1
      ? `Committee view: high-conviction, high-concentration book — ${topAlert.title.split(":")[0].toLowerCase()} is the risk to manage.`
      : "Committee view: balanced book; maintain discipline on position sizing.";

  return { generatedAt: new Date().toISOString(), headline, summary, findings: f, actions: a, topAlert, stress, disclaimer: DISCLAIMER };
}

function aiCorrText(r: RiskReport, tickers: string[]) {
  const set = new Set(tickers);
  const ps = r.allPairs.filter((p) => set.has(p.a) && set.has(p.b));
  if (!ps.length) return "tend to move together";
  const avg = ps.reduce((a, p) => a + p.rho, 0) / ps.length;
  return `${r.correlationSource === "assumed" ? "are assumed to have" : "had"} an average correlation of ${avg.toFixed(2)} with each other${r.correlationSource === "assumed" ? "" : " over the last year"}`;
}

function bestWorst(months: { label: string; ret: number }[], dir: 1 | -1) {
  const yr = String(new Date().getFullYear());
  const xs = months.filter((x) => x.label.endsWith(yr));
  if (!xs.length) return "—";
  const pick = xs.reduce((a, b) => (dir * b.ret > dir * a.ret ? b : a));
  return `${pick.label.split(" ")[0]} ${pct(pick.ret, { sign: true, decimals: 1 })}`;
}

function absentSectors(P: { sector: string; weight: number }[]) {
  const core = ["Health Care", "Consumer Staples", "Energy", "Industrials", "Utilities", "Materials", "Real Estate", "Financials"];
  const held = new Set(P.filter((p) => p.weight > 0.01).map((p) => p.sector));
  return core.filter((c) => !held.has(c));
}

function recentShift(recent: TradeLite[]) {
  const buys = recent.filter((t) => t.side === "BUY" && AI_INFRA.has(t.ticker)).length;
  const sellsNonAi = recent.filter((t) => t.side === "SELL" && !AI_INFRA.has(t.ticker)).length;
  return buys >= 2 && sellsNonAi >= 1 ? " Pattern: selling non-AI names while adding AI/semis has increased theme concentration." : "";
}

/** Compact JSON for the LLM prompt — the model is told to treat this as the sole source of numbers. */
export function memoContext(input: { snapshot: PortfolioSnapshot; risk: RiskReport; stats: SeriesStats | null; memo: Memo; trades: TradeLite[] }) {
  const { snapshot: s, risk: r, stats, memo, trades } = input;
  const r2 = (x: number) => Math.round(x * 10000) / 10000;
  return {
    asOf: s.asOf,
    baseCurrency: s.baseCurrency,
    homeCurrency: s.secondaryCurrency,
    fxUsdPerUnit: s.fx,
    totals: Object.fromEntries(Object.entries(s.totals).map(([k, v]) => [k, Math.round(v * 100) / 100])),
    positions: s.positions.map((p) => ({
      ticker: p.ticker,
      name: p.name,
      assetClass: p.assetClass,
      sector: p.sector,
      geography: p.geography,
      currency: p.currency,
      qty: p.quantity,
      avgCost: p.avgCost,
      price: Math.round(p.price * 100) / 100,
      priceSource: p.priceSource,
      marketValue: Math.round(p.marketValue * 100) / 100,
      weight: r2(p.weight),
      unrealizedPct: r2(p.unrealizedPct),
      modelVol: p.risk.vol,
      modelBeta: p.risk.beta,
    })),
    allocation: { sector: s.allocation.sector.map((x) => ({ name: x.name, weight: r2(x.weight) })), geography: s.allocation.geography.map((x) => ({ name: x.name, weight: r2(x.weight) })) },
    riskModel: {
      expectedReturn: r2(r.expectedReturn),
      expectedVol: r2(r.expectedVol),
      sharpeHeuristic: Math.round(r.sharpe * 100) / 100,
      equityBeta: Math.round(r.equityBeta * 100) / 100,
      hhi: r2(r.hhi),
      effectiveN: Math.round(r.effectiveN * 10) / 10,
      top5Weight: r2(r.top5Weight),
      maxSector: r.maxSector,
      durationYears: Math.round(r.durationYears * 100) / 100,
      cashWeight: r2(r.cashWeight),
      highCorrelationPairs: r.highCorrPairs,
      riskContribution: r.riskContribution.slice(0, 6),
    },
    actualAccount: (() => {
      const out: Record<string, unknown> = {};
      for (const per of ["1M", "YTD", "ALL"] as const) {
        const ps = periodStats(s.account.points, per);
        if (ps) out[per] = { pnl: Math.round(ps.pnl * 100) / 100, twr: r2(ps.twr), simple: r2(ps.simple), benchmark: r2(ps.bench) };
      }
      out.months = s.account.months.map((x) => ({ month: x.key, pnl: Math.round(x.pnl * 100) / 100, twr: r2(x.ret) }));
      return out;
    })(),
    backtest1yCurrentHoldings: stats,
    benchmark: s.benchmark.label,
    stressScenarios: memo.stress,
    recentTrades: trades.slice(0, 25),
    quantFindings: memo.findings.map(({ desk, severity, title, detail }) => ({ desk, severity, title, detail })),
    quantActions: memo.actions,
  };
}
