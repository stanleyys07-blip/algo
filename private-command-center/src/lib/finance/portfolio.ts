// Pure portfolio maths: valuation, P&L, allocation and the 1y backtest of
// current holdings vs benchmark. No I/O — safe on server and client.

import type { AssetClass } from "@/lib/types";
import type { AccountPerformance } from "@/lib/finance/performance";
import { resolveRisk, type ResolvedRisk } from "@/lib/market/reference";
import { groupSum, sum } from "@/lib/utils";

export interface HoldingInput {
  id: string;
  ticker: string;
  name: string;
  assetClass: string;
  sector: string;
  geography: string;
  currency: string;
  quantity: number;
  avgCost: number;
  manualPrice: number | null;
  notes?: string | null;
  volOverride?: number | null;
  betaOverride?: number | null;
  expReturnOverride?: number | null;
}

export interface PriceInput {
  price: number;
  prevClose: number;
  source: string;
  history: [number, number][];
}

export interface Position {
  id: string;
  ticker: string;
  name: string;
  assetClass: AssetClass;
  sector: string;
  geography: string;
  currency: string;
  quantity: number;
  avgCost: number;
  manualPrice: number | null;
  price: number; // trading currency
  prevClose: number;
  priceSource: string;
  fx: number; // base per 1 unit of trading currency
  marketValue: number; // base
  costBasis: number; // base
  unrealized: number; // base
  unrealizedPct: number;
  dayChange: number; // base
  dayChangePct: number;
  weight: number;
  risk: ResolvedRisk;
}

export interface Slice {
  name: string;
  value: number;
  weight: number;
}

export interface SeriesPoint {
  t: number;
  portfolio: number;
  benchmark: number;
}

export interface PortfolioSnapshot {
  asOf: string;
  baseCurrency: string;
  secondaryCurrency: string;
  positions: Position[];
  totals: {
    nav: number;
    cost: number;
    unrealized: number;
    unrealizedPct: number;
    realized: number;
    dayChange: number;
    dayChangePct: number;
    cash: number;
    invested: number;
  };
  allocation: { assetClass: Slice[]; sector: Slice[]; geography: Slice[]; currency: Slice[] };
  series: SeriesPoint[];
  /** Actual account performance reconstructed from the trade ledger. */
  account: AccountPerformance;
  /** Measured pairwise correlations of daily returns, keyed "A|B" (A < B). Empty when prices are simulated. */
  correlations: Record<string, number>;
  /** How many positions use measured vs assumed risk figures. */
  riskSources: { measured: number; assumed: number; override: number };
  benchmark: { symbol: string; label: string; source: string };
  fx: Record<string, number>;
  sources: Record<string, number>;
}

export function buildPositions(holdings: HoldingInput[], prices: Map<string, PriceInput>, fx: Record<string, number>): Position[] {
  const rows = holdings
    .filter((h) => h.quantity > 0)
    .map((h) => {
      const assetClass = h.assetClass as AssetClass;
      const q = prices.get(h.ticker);
      const isCash = assetClass === "CASH";
      const price = isCash ? 1 : h.manualPrice ?? q?.price ?? h.avgCost;
      const prevClose = isCash ? 1 : h.manualPrice ? h.manualPrice : q?.prevClose ?? price;
      const priceSource = isCash ? "cash" : h.manualPrice ? "manual" : q?.source ?? "cost";
      const rate = fx[h.currency.toUpperCase()] ?? 1;
      const marketValue = h.quantity * price * rate;
      const costBasis = h.quantity * (isCash ? 1 : h.avgCost) * rate;
      const dayChange = h.quantity * (price - prevClose) * rate;
      return {
        id: h.id,
        ticker: h.ticker,
        name: h.name,
        assetClass,
        sector: h.sector,
        geography: h.geography,
        currency: h.currency.toUpperCase(),
        quantity: h.quantity,
        avgCost: h.avgCost,
        manualPrice: h.manualPrice,
        price,
        prevClose,
        priceSource,
        fx: rate,
        marketValue,
        costBasis,
        unrealized: marketValue - costBasis,
        unrealizedPct: costBasis ? (marketValue - costBasis) / costBasis : 0,
        dayChange,
        dayChangePct: prevClose ? price / prevClose - 1 : 0,
        weight: 0,
        risk: resolveRisk(h.ticker, assetClass, h.sector),
      } satisfies Position;
    });
  const nav = sum(rows.map((r) => r.marketValue));
  for (const r of rows) r.weight = nav ? r.marketValue / nav : 0;
  return rows.sort((a, b) => b.marketValue - a.marketValue);
}

function slices(positions: Position[], key: (p: Position) => string): Slice[] {
  const nav = sum(positions.map((p) => p.marketValue)) || 1;
  return groupSum(positions, key, (p) => p.marketValue).map((s) => ({ ...s, weight: s.value / nav }));
}

export function allocation(positions: Position[]) {
  return {
    assetClass: slices(positions, (p) => p.assetClass),
    sector: slices(positions, (p) => p.sector),
    geography: slices(positions, (p) => p.geography),
    currency: slices(positions, (p) => p.currency),
  };
}

const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * Backtest of *current* holdings over the benchmark's trading calendar,
 * forward-filling each instrument's closes, both rebased to 100.
 */
export function buildSeries(
  positions: Position[],
  histories: Map<string, [number, number][]>,
  fxHistories: Map<string, [number, number][]>,
  benchmarkHistory: [number, number][],
): SeriesPoint[] {
  benchmarkHistory = benchmarkHistory.slice(-252); // 1y window
  if (benchmarkHistory.length < 2) return [];
  const toMap = (h: [number, number][]) => new Map(h.map(([t, c]) => [dayKey(t), c]));
  const posMaps = positions.map((p) => ({ p, m: toMap(histories.get(p.ticker) ?? []), fxm: toMap(fxHistories.get(p.currency) ?? []) }));
  const last = posMaps.map(({ p }) => ({ price: undefined as number | undefined, fx: p.fx }));
  const raw: { t: number; v: number; b: number }[] = [];

  for (const [t, b] of benchmarkHistory) {
    const k = dayKey(t);
    let v = 0;
    posMaps.forEach(({ p, m, fxm }, i) => {
      const c = m.get(k);
      if (c !== undefined) last[i].price = c;
      const f = fxm.get(k);
      if (f !== undefined) last[i].fx = f;
      const px = p.assetClass === "CASH" ? 1 : p.manualPrice ? undefined : last[i].price;
      // Before first observation, use the earliest close we have (or current price).
      const fallback = m.size ? [...m.values()][0] : p.price;
      v += p.quantity * (px ?? (p.manualPrice ?? fallback)) * (p.currency === "USD" ? 1 : last[i].fx);
    });
    raw.push({ t, v, b });
  }
  const v0 = raw[0].v || 1;
  const b0 = raw[0].b || 1;
  return raw.map((r) => ({ t: r.t, portfolio: (r.v / v0) * 100, benchmark: (r.b / b0) * 100 }));
}

export function seriesStats(series: SeriesPoint[], rf: number) {
  if (series.length < 20) return null;
  const rets = (k: "portfolio" | "benchmark") => series.slice(1).map((p, i) => p[k] / series[i][k] - 1);
  const rp = rets("portfolio");
  const rb = rets("benchmark");
  const mean = (x: number[]) => sum(x) / x.length;
  const sd = (x: number[]) => {
    const m = mean(x);
    return Math.sqrt(sum(x.map((v) => (v - m) ** 2)) / (x.length - 1));
  };
  const cov = (x: number[], y: number[]) => {
    const mx = mean(x);
    const my = mean(y);
    return sum(x.map((v, i) => (v - mx) * (y[i] - my))) / (x.length - 1);
  };
  const volP = sd(rp) * Math.sqrt(252);
  const volB = sd(rb) * Math.sqrt(252);
  const totalP = series[series.length - 1].portfolio / 100 - 1;
  const totalB = series[series.length - 1].benchmark / 100 - 1;
  let peak = -Infinity;
  let mdd = 0;
  for (const p of series) {
    peak = Math.max(peak, p.portfolio);
    mdd = Math.min(mdd, p.portfolio / peak - 1);
  }
  const beta = cov(rp, rb) / (sd(rb) ** 2 || 1);
  const te = sd(rp.map((r, i) => r - rb[i])) * Math.sqrt(252);
  return {
    returnP: totalP,
    returnB: totalB,
    excess: totalP - totalB,
    volP,
    volB,
    sharpeP: volP ? (totalP - rf) / volP : 0,
    sharpeB: volB ? (totalB - rf) / volB : 0,
    maxDrawdown: mdd,
    beta,
    trackingError: te,
    correlation: cov(rp, rb) / ((sd(rp) * sd(rb)) || 1),
  };
}
export type SeriesStats = NonNullable<ReturnType<typeof seriesStats>>;
