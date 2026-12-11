// Ex-ante risk analytics on current positions: correlation model, portfolio
// volatility, Sharpe heuristic, concentration (HHI), ETF look-through overlap.

import { pairKey } from "@/lib/finance/estimate";
import type { Position } from "@/lib/finance/portfolio";
import { sum } from "@/lib/utils";

const EQUITY_LIKE = new Set(["EQUITY", "ETF", "FUND"]);
const GROWTH_SECTORS = new Set(["Technology", "Communication Services", "Consumer Discretionary"]);

/** Measured correlation when available, else a heuristic from asset class, sector, style, region and look-through. */
export function correlation(a: Position, b: Position, measured?: Record<string, number>): number {
  if (a.ticker === b.ticker) return 1;
  const m = measured?.[pairKey(a.ticker, b.ticker)];
  if (m !== undefined) return m;
  if (a.assetClass === "CASH" || b.assetClass === "CASH") return 0;
  const ca = a.assetClass;
  const cb = b.assetClass;
  const pair = (x: string, y: string) => (ca === x && cb === y) || (ca === y && cb === x);

  if (EQUITY_LIKE.has(ca) && EQUITY_LIKE.has(cb)) {
    let rho = 0.55;
    if (a.sector === b.sector && a.sector !== "Diversified") rho += 0.22;
    if (a.risk.style === "growth" && b.risk.style === "growth") rho += 0.1;
    if (a.risk.style === "defensive" || b.risk.style === "defensive") rho -= 0.1;
    if (a.geography === b.geography) rho += 0.05;
    if (a.risk.lookThrough?.[b.ticker] || b.risk.lookThrough?.[a.ticker]) rho = Math.max(rho, 0.8);
    if (a.risk.style === "core" && b.risk.style === "core") rho = Math.max(rho, 0.9);
    return Math.min(rho, 0.95);
  }
  if (ca === "BOND" && cb === "BOND") return 0.7;
  if (ca === "CRYPTO" && cb === "CRYPTO") return 0.82;
  if (pair("CRYPTO", "EQUITY") || pair("CRYPTO", "ETF") || pair("CRYPTO", "FUND"))
    return a.risk.style === "growth" || b.risk.style === "growth" ? 0.42 : 0.3;
  if (ca === "BOND" || cb === "BOND") {
    const other = ca === "BOND" ? b : a;
    if (EQUITY_LIKE.has(other.assetClass)) return -0.15;
    if (other.assetClass === "COMMODITY") return 0.2;
    return 0.05;
  }
  if (ca === "COMMODITY" || cb === "COMMODITY") return 0.1;
  return 0.2;
}

export interface Exposure {
  ticker: string;
  direct: number;
  viaFunds: number;
  total: number;
  sources: string[];
}

export function lookThroughExposure(positions: Position[]): Exposure[] {
  const m = new Map<string, Exposure>();
  const get = (t: string) => m.get(t) ?? m.set(t, { ticker: t, direct: 0, viaFunds: 0, total: 0, sources: [] }).get(t)!;
  for (const p of positions) {
    if (p.assetClass === "EQUITY") get(p.ticker).direct += p.weight;
    if (p.risk.lookThrough)
      for (const [t, w] of Object.entries(p.risk.lookThrough)) {
        const e = get(t);
        e.viaFunds += p.weight * w;
        e.sources.push(p.ticker);
      }
  }
  for (const e of m.values()) e.total = e.direct + e.viaFunds;
  return [...m.values()].sort((a, b) => b.total - a.total);
}

export interface RiskReport {
  expectedReturn: number;
  expectedVol: number;
  sharpe: number;
  hhi: number;
  effectiveN: number;
  topWeight: { ticker: string; weight: number };
  top5Weight: number;
  growthTilt: number; // weight in growth-style risk assets
  equityBeta: number;
  durationYears: number; // portfolio-level modified duration
  nonBaseCurrency: number;
  cryptoWeight: number;
  cashWeight: number;
  maxSector: { name: string; weight: number };
  highCorrPairs: { a: string; b: string; rho: number; combined: number }[];
  overlaps: Exposure[];
  riskContribution: { ticker: string; weight: number; contribution: number }[];
  /** Every pair's correlation (measured where history allows). */
  allPairs: { a: string; b: string; rho: number }[];
  correlationSource: "measured" | "assumed" | "mixed";
}

export function riskReport(positions: Position[], rf: number, baseCurrency = "USD", measured?: Record<string, number>): RiskReport {
  const corrOf = (a: Position, b: Position) => correlation(a, b, measured);
  const w = positions.map((p) => p.weight);
  const vols = positions.map((p) => p.risk.vol);
  const n = positions.length;

  // Σ w_i w_j ρ_ij σ_i σ_j
  const marginal = new Array(n).fill(0);
  let variance = 0;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const c = w[i] * w[j] * corrOf(positions[i], positions[j]) * vols[i] * vols[j];
      variance += c;
      marginal[i] += c;
    }
  const expectedVol = Math.sqrt(Math.max(variance, 0));
  const expectedReturn = sum(positions.map((p) => p.weight * p.risk.expReturn));
  const hhi = sum(w.map((x) => x * x));

  const pairs: RiskReport["highCorrPairs"] = [];
  const allPairs: RiskReport["allPairs"] = [];
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const rho = corrOf(positions[i], positions[j]);
      if (positions[i].assetClass !== "CASH" && positions[j].assetClass !== "CASH") allPairs.push({ a: positions[i].ticker, b: positions[j].ticker, rho });
      const combined = w[i] + w[j];
      if (rho >= 0.75 && w[i] >= 0.02 && w[j] >= 0.02) pairs.push({ a: positions[i].ticker, b: positions[j].ticker, rho, combined });
    }
  pairs.sort((x, y) => y.combined * y.rho - x.combined * x.rho);

  const sectors = new Map<string, number>();
  for (const p of positions)
    if (!["Diversified", "Cash", "Fixed Income"].includes(p.sector)) sectors.set(p.sector, (sectors.get(p.sector) ?? 0) + p.weight);
  const maxSector = [...sectors.entries()].sort((a, b) => b[1] - a[1])[0] ?? ["—", 0];

  const sorted = [...positions].sort((a, b) => b.weight - a.weight);
  return {
    expectedReturn,
    expectedVol,
    sharpe: expectedVol ? (expectedReturn - rf) / expectedVol : 0,
    hhi,
    effectiveN: hhi ? 1 / hhi : 0,
    topWeight: { ticker: sorted[0]?.ticker ?? "—", weight: sorted[0]?.weight ?? 0 },
    top5Weight: sum(sorted.slice(0, 5).map((p) => p.weight)),
    growthTilt: sum(positions.filter((p) => p.risk.style === "growth" && p.assetClass !== "CASH").map((p) => p.weight)),
    equityBeta: sum(positions.map((p) => p.weight * p.risk.beta)),
    durationYears: sum(positions.map((p) => p.weight * p.risk.duration)),
    nonBaseCurrency: sum(positions.filter((p) => p.currency !== baseCurrency).map((p) => p.weight)),
    cryptoWeight: sum(positions.filter((p) => p.assetClass === "CRYPTO").map((p) => p.weight)),
    cashWeight: sum(positions.filter((p) => p.assetClass === "CASH").map((p) => p.weight)),
    maxSector: { name: maxSector[0], weight: maxSector[1] },
    highCorrPairs: pairs.slice(0, 6),
    allPairs,
    correlationSource: !measured || !Object.keys(measured).length ? "assumed" : allPairs.every((p) => measured[pairKey(p.a, p.b)] !== undefined) ? "measured" : "mixed",
    overlaps: lookThroughExposure(positions).filter((e) => e.direct > 0 && e.viaFunds > 0.002),
    riskContribution: positions
      .map((p, i) => ({ ticker: p.ticker, weight: p.weight, contribution: variance ? marginal[i] / variance : 0 }))
      .sort((a, b) => b.contribution - a.contribution),
  };
}
