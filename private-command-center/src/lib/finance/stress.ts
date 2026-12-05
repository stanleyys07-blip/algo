// Factor-based scenario stress tester. Pure and fast enough to run on every
// slider tick in the browser.

import type { Position } from "@/lib/finance/portfolio";
import { sum } from "@/lib/utils";

export interface Shocks {
  equity: number; // broad equity market move, decimal (−0.2 = −20%)
  tech: number; // additional growth/tech-specific move
  ratesBps: number; // parallel shift in yields, basis points
  gbp: number; // GBP vs USD move (+0.1 = sterling +10%)
  otherFx: number; // EUR/JPY/CHF vs USD
  crypto: number; // digital assets move
}

export const ZERO_SHOCKS: Shocks = { equity: 0, tech: 0, ratesBps: 0, gbp: 0, otherFx: 0, crypto: 0 };

export const PRESETS: { id: string; label: string; blurb: string; shocks: Shocks }[] = [
  { id: "rates", label: "Interest rates up 1%", blurb: "Central banks raise rates. Bonds and fast-growing tech stocks usually fall the most.", shocks: { ...ZERO_SHOCKS, ratesBps: 100, equity: -0.04 } },
  { id: "tech", label: "Tech stocks fall 20%", blurb: "Investors sour on AI and big tech. The wider market dips too.", shocks: { ...ZERO_SHOCKS, tech: -0.2, equity: -0.05, crypto: -0.15 } },
  { id: "gbp", label: "Pound up 10% vs dollar", blurb: "Sterling strengthens. UK-listed holdings gain when converted to US dollars.", shocks: { ...ZERO_SHOCKS, gbp: 0.1 } },
  { id: "recession", label: "Global recession", blurb: "Company profits fall, stock markets drop ~25%, interest rates are cut.", shocks: { equity: -0.25, tech: -0.08, ratesBps: -125, gbp: -0.06, otherFx: -0.04, crypto: -0.4 } },
  { id: "stagflation", label: "Inflation shock (like 2022)", blurb: "High inflation forces rate rises: stocks and bonds fall together.", shocks: { equity: -0.18, tech: -0.15, ratesBps: 200, gbp: -0.1, otherFx: -0.08, crypto: -0.55 } },
  { id: "riskon", label: "Strong rally", blurb: "Good economic news and rate cuts: riskier stocks lead the way up.", shocks: { equity: 0.12, tech: 0.08, ratesBps: -50, gbp: 0.03, otherFx: 0.02, crypto: 0.3 } },
];

/** Equity return sensitivity per +100bps by sector / style (decimal). */
function rateSensitivity(p: Position): number {
  switch (p.sector) {
    case "Real Estate":
      return -0.06;
    case "Utilities":
      return -0.04;
    case "Financials":
      return 0.015;
    case "Energy":
      return 0.005;
  }
  switch (p.risk.style) {
    case "growth":
      return -0.045;
    case "defensive":
      return -0.015;
    case "value":
      return -0.01;
    default:
      return -0.025;
  }
}

function techLoading(p: Position): number {
  if (p.sector === "Technology") return 1;
  if (p.sector === "Communication Services" || p.sector === "Consumer Discretionary") return 0.7;
  if (p.risk.style === "growth" && (p.assetClass === "ETF" || p.assetClass === "FUND")) return 0.6;
  if (p.risk.style === "core") return 0.3;
  return 0;
}

export function localReturn(p: Position, s: Shocks): number {
  const dy = s.ratesBps / 100; // in percentage points
  switch (p.assetClass) {
    case "CASH":
      return 0;
    case "BOND":
      // Price ≈ −D·Δy, plus small convexity, plus flight-to-quality via (negative) beta.
      return -p.risk.duration * (dy / 100) + 0.5 * p.risk.duration ** 2 * (dy / 100) ** 2 * 0.5 + p.risk.beta * s.equity;
    case "CRYPTO":
      return s.crypto + 0.4 * s.equity + 0.3 * s.tech;
    case "COMMODITY":
      return p.risk.beta * s.equity - 0.025 * dy;
    default:
      return p.risk.beta * s.equity + techLoading(p) * s.tech + rateSensitivity(p) * dy;
  }
}

export function fxReturn(p: Position, s: Shocks, base = "USD"): number {
  if (p.currency === base) return 0;
  return p.currency === "GBP" ? s.gbp : s.otherFx;
}

export interface StressResult {
  total: number; // base currency P&L
  totalPct: number;
  stressedNav: number;
  byPosition: { ticker: string; name: string; value: number; impact: number; impactPct: number }[];
  bySector: { name: string; impact: number }[];
  worst: { ticker: string; impact: number } | null;
}

export function runStress(positions: Position[], s: Shocks, base = "USD"): StressResult {
  const nav = sum(positions.map((p) => p.marketValue));
  const byPosition = positions.map((p) => {
    const r = (1 + localReturn(p, s)) * (1 + fxReturn(p, s, base)) - 1;
    const rr = Math.max(r, -1);
    return { ticker: p.ticker, name: p.name, value: p.marketValue, impact: p.marketValue * rr, impactPct: rr };
  });
  const total = sum(byPosition.map((b) => b.impact));
  const sec = new Map<string, number>();
  positions.forEach((p, i) => sec.set(p.sector, (sec.get(p.sector) ?? 0) + byPosition[i].impact));
  const sortedImpact = [...byPosition].sort((a, b) => a.impact - b.impact);
  return {
    total,
    totalPct: nav ? total / nav : 0,
    stressedNav: nav + total,
    byPosition: byPosition.sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact)),
    bySector: [...sec.entries()].map(([name, impact]) => ({ name, impact })).sort((a, b) => a.impact - b.impact),
    worst: sortedImpact[0] ? { ticker: sortedImpact[0].ticker, impact: sortedImpact[0].impact } : null,
  };
}
