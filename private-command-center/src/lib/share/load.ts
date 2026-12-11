// "Privacy view": performance and holdings expressed ONLY as percentages.
// Computed on the server; the returned object contains no money amounts,
// quantities, prices or cost bases — safe to show or share.
//
// Two lenses, so the numbers can line up with a broker app:
//   currency  USD  — the investment return in the stocks' own currency
//             MYR  — converted daily at USD/MYR, like moomoo's MYR view
//   method    twr    — time-weighted (Modified Dietz, chained): the fair way to
//                      compare with funds, ignores when money was added
//             simple — money-weighted (Modified Dietz): P&L ÷ (starting value + money
//                      added, each deposit weighted by how long it was invested)
import "server-only";

import { getAdvisoryBundle } from "@/lib/advisory/load";
import type { AccountPoint } from "@/lib/finance/performance";
import { fxSymbol, getQuotes } from "@/lib/market/quotes";

export const COMPARE_ETFS = [
  { symbol: "SPY", label: "S&P 500", short: "SPY" },
  { symbol: "QQQ", label: "Nasdaq-100", short: "QQQ" },
  { symbol: "VT", label: "Global stocks", short: "VT" },
] as const;
type Etf = (typeof COMPARE_ETFS)[number]["symbol"];

export type PeriodId = "1M" | "3M" | "YTD" | "1Y" | "ALL";
export type Method = "twr" | "simple";
export const PERIODS: PeriodId[] = ["1M", "3M", "YTD", "1Y", "ALL"];
const DAY = 86_400_000;
const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);

export interface ChartPoint {
  t: number;
  me: number | null;
  SPY: number | null;
  QQQ: number | null;
  VT: number | null;
}

export interface Lens {
  periods: Record<PeriodId, { me: number | null; etfs: Record<Etf, number | null>; chart: ChartPoint[] }>;
  months: { key: string; ret: number }[];
}

export interface ShareData {
  owner: string;
  asOf: string;
  inception: string | null;
  simulated: boolean;
  homeCurrency: string;
  lenses: Record<string, Record<Method, Lens>>; // currency → method → lens
  holdings: { ticker: string; name: string; sector: string; weight: number; sinceBought: number }[];
  sectors: { name: string; weight: number }[];
  cashWeight: number;
}

interface Day {
  t: number;
  value: number; // in lens currency
  invested: number; // cumulative net money added, lens currency
  etf: Record<Etf, number | null>; // ETF prices in lens currency
}

/** Convert the USD account series (and ETF prices) into another currency at each day's rate. */
function toCurrency(points: AccountPoint[], etf: Record<Etf, Map<string, number>>, rate: Map<string, number> | null): Day[] {
  const lastE: Record<Etf, number | null> = { SPY: null, QQQ: null, VT: null };
  let lastR = rate ? [...rate.values()][0] ?? 1 : 1;
  let invested = 0;
  let prevInvUsd = 0;
  return points.map((p) => {
    const k = dayKey(p.t);
    if (rate?.has(k)) lastR = rate.get(k)!;
    for (const s of Object.keys(lastE) as Etf[]) {
      const v = etf[s].get(k);
      if (v !== undefined) lastE[s] = v;
    }
    const r = rate ? lastR : 1; // USD per 1 unit of lens currency
    invested += (p.invested - prevInvUsd) / r; // each day's net money converted at that day's rate
    prevInvUsd = p.invested;
    return {
      t: p.t,
      value: p.value / r,
      invested,
      etf: { SPY: lastE.SPY && lastE.SPY / r, QQQ: lastE.QQQ && lastE.QQQ / r, VT: lastE.VT && lastE.VT / r },
    };
  });
}

/** Time-weighted index (Modified Dietz daily, chained). */
function twrIndex(days: Day[]) {
  const idx: number[] = [];
  let level = 100;
  days.forEach((d, i) => {
    if (i > 0) {
      const prev = days[i - 1];
      const flow = d.invested - prev.invested;
      const denom = prev.value + Math.max(flow, 0);
      if (denom > 1e-9) {
        const r = (d.value - prev.value - flow) / denom;
        if (Number.isFinite(r)) level *= 1 + r;
      }
    }
    idx.push(level);
  });
  return idx;
}

function startIndex(days: Day[], period: PeriodId) {
  if (period === "ALL" || !days.length) return -1;
  const end = days[days.length - 1].t;
  const now = new Date(end);
  const cutoff = period === "YTD" ? Date.UTC(now.getUTCFullYear(), 0, 1) : end - { "1M": 30, "3M": 91, "1Y": 365 }[period] * DAY;
  const first = days.findIndex((d) => d.t >= cutoff);
  return first <= 0 ? -1 : first - 1; // base = last day before the window
}

function downsample<T>(xs: T[], max = 130) {
  if (xs.length <= max) return xs;
  const step = (xs.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => xs[Math.round(i * step)]);
}

function buildLens(days: Day[]): Record<Method, Lens> {
  const idx = twrIndex(days);
  const out = { twr: { periods: {}, months: [] }, simple: { periods: {}, months: [] } } as unknown as Record<Method, Lens>;
  const pctOf = (a: number | null, b: number | null) => (a && b ? (a / b - 1) * 100 : null);

  for (const period of PERIODS) {
    const b = startIndex(days, period);
    const slice = days.slice(Math.max(0, b));
    const base = b >= 0 ? days[b] : null;
    const baseIdx = b >= 0 ? idx[b] : 100;
    const baseEtf = slice[0]?.etf;
    const etfChart = (d: Day) => ({ SPY: pctOf(d.etf.SPY, baseEtf?.SPY ?? null), QQQ: pctOf(d.etf.QQQ, baseEtf?.QQQ ?? null), VT: pctOf(d.etf.VT, baseEtf?.VT ?? null) });

    // Time-weighted
    const twrChart = slice.map((d, i) => ({ t: d.t, me: (idx[Math.max(0, b) + i] / baseIdx - 1) * 100, ...etfChart(d) }));
    // Simple (money-weighted, Modified Dietz): P&L since start ÷ (starting value +
    // money added, each deposit weighted by how long it was invested).
    const v0 = base?.value ?? 0;
    const pnl0 = base ? base.value - base.invested : 0;
    const t0 = (base ?? slice[0])?.t ?? 0;
    const flows = slice.map((d, i) => ({ t: d.t, f: d.invested - (i === 0 ? (base?.invested ?? 0) : slice[i - 1].invested) }));
    const capitalAt = (d: Day, j: number) => {
      const span = d.t - t0;
      let capital = v0;
      for (let i = 0; i <= j; i++) capital += flows[i].f * (span > 0 ? (d.t - flows[i].t) / span : 1);
      return capital;
    };
    const caps = slice.map((d, j) => capitalAt(d, j));
    const maxCap = Math.max(0, ...caps);
    // Hide the first days when only a sliver of money was in: tiny bases make the % meaningless.
    const simpleAt = (d: Day, j: number) => (caps[j] > 1e-9 && caps[j] >= 0.1 * maxCap ? ((d.value - d.invested - pnl0) / caps[j]) * 100 : null);
    const simpleChart = slice.map((d, j) => ({ t: d.t, me: simpleAt(d, j), ...etfChart(d) }));

    const last = slice[slice.length - 1];
    const etfs = last ? (Object.fromEntries((["SPY", "QQQ", "VT"] as Etf[]).map((s) => [s, etfChart(last)[s] === null ? null : etfChart(last)[s]! / 100])) as Record<Etf, number | null>) : { SPY: null, QQQ: null, VT: null };
    out.twr.periods[period] = { me: twrChart.length ? twrChart[twrChart.length - 1].me! / 100 : null, etfs, chart: downsample(twrChart) };
    const lastSimple = simpleChart.length ? simpleChart[simpleChart.length - 1].me : null;
    out.simple.periods[period] = { me: lastSimple === null ? null : lastSimple / 100, etfs, chart: downsample(simpleChart) };
  }

  // Monthly returns for both methods.
  const months = new Map<string, { first: number; last: number }>();
  days.forEach((d, i) => {
    const k = dayKey(d.t).slice(0, 7);
    const m = months.get(k);
    if (!m) months.set(k, { first: i, last: i });
    else m.last = i;
  });
  for (const [key, { first, last }] of months) {
    const b = first > 0 ? first - 1 : -1;
    const base = b >= 0 ? days[b] : null;
    const endD = days[last];
    out.twr.months.push({ key, ret: idx[last] / (b >= 0 ? idx[b] : 100) - 1 });
    const t0m = (base ?? days[first]).t;
    const span = endD.t - t0m;
    let denom = base?.value ?? 0;
    for (let i = first; i <= last; i++) {
      const f = days[i].invested - (i > 0 ? days[i - 1].invested : 0);
      denom += f * (span > 0 ? (endD.t - days[i].t) / span : 1);
    }
    const pnl = endD.value - endD.invested - (base ? base.value - base.invested : 0);
    out.simple.months.push({ key, ret: denom > 1e-9 ? pnl / denom : 0 });
  }
  return out;
}

export async function getShareData(): Promise<ShareData> {
  const { snapshot, settings } = await getAdvisoryBundle();
  const points = snapshot.account.points;
  const home = settings.secondaryCurrency && settings.secondaryCurrency !== "USD" ? settings.secondaryCurrency : null;
  const quotes = await getQuotes([
    ...COMPARE_ETFS.map((e) => ({ symbol: e.symbol, currency: "USD" })),
    ...(home ? [{ symbol: fxSymbol(home), currency: "USD" }] : []),
  ]);
  const etf = Object.fromEntries(COMPARE_ETFS.map((e) => [e.symbol, new Map((quotes.get(e.symbol)?.history ?? []).map(([t, c]) => [dayKey(t), c]))])) as Record<Etf, Map<string, number>>;

  const lenses: ShareData["lenses"] = { USD: buildLens(toCurrency(points, etf, null)) };
  if (home) {
    const rate = new Map((quotes.get(fxSymbol(home))?.history ?? []).map(([t, c]) => [dayKey(t), c]));
    if (rate.size) lenses[home] = buildLens(toCurrency(points, etf, rate));
  }

  const nonCash = snapshot.positions.filter((p) => p.assetClass !== "CASH");
  return {
    owner: settings.ownerName,
    asOf: snapshot.asOf,
    inception: snapshot.account.inception,
    simulated: snapshot.benchmark.source === "mock",
    homeCurrency: home ?? "USD",
    lenses,
    holdings: nonCash.map((p) => ({ ticker: p.ticker, name: p.name, sector: p.sector, weight: p.weight, sinceBought: p.unrealizedPct })).sort((a, b) => b.weight - a.weight),
    sectors: snapshot.allocation.sector.filter((s) => s.name !== "Cash").map((s) => ({ name: s.name, weight: s.weight })),
    cashWeight: snapshot.positions.filter((p) => p.assetClass === "CASH").reduce((a, p) => a + p.weight, 0),
  };
}
