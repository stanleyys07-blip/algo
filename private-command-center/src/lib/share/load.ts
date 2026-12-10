// "Privacy view": performance and holdings expressed ONLY as percentages.
// Everything here is computed on the server and the returned object contains
// no money amounts, quantities, prices or cost bases — safe to show or share.
import "server-only";

import { getAdvisoryBundle } from "@/lib/advisory/load";
import { getQuotes } from "@/lib/market/quotes";

export const COMPARE_ETFS = [
  { symbol: "SPY", label: "S&P 500", short: "SPY" },
  { symbol: "QQQ", label: "Nasdaq-100", short: "QQQ" },
  { symbol: "VT", label: "Global stocks", short: "VT" },
] as const;

export type PeriodId = "1M" | "3M" | "YTD" | "1Y" | "ALL";
const PERIODS: PeriodId[] = ["1M", "3M", "YTD", "1Y", "ALL"];
const DAY = 86_400_000;
const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);

export interface ShareData {
  owner: string;
  asOf: string;
  inception: string | null;
  simulated: boolean;
  /** Index levels per day (account TWR index + ETF closes); rebased in the UI per period. */
  series: { t: number; account: number; SPY: number | null; QQQ: number | null; VT: number | null }[];
  periods: { id: PeriodId; account: number | null; etfs: Record<string, number | null> }[];
  months: { key: string; label: string; ret: number }[];
  holdings: { ticker: string; name: string; sector: string; weight: number; sinceBought: number; lastDay: number }[];
  sectors: { name: string; weight: number }[];
  cashWeight: number;
}

export async function getShareData(): Promise<ShareData> {
  const { snapshot, settings } = await getAdvisoryBundle();
  const points = snapshot.account.points;
  const etfQuotes = await getQuotes(COMPARE_ETFS.map((e) => ({ symbol: e.symbol, currency: "USD" })));

  // Forward-filled ETF closes aligned to the account's trading days.
  const maps = Object.fromEntries(COMPARE_ETFS.map((e) => [e.symbol, new Map((etfQuotes.get(e.symbol)?.history ?? []).map(([t, c]) => [dayKey(t), c]))]));
  const last: Record<string, number | null> = { SPY: null, QQQ: null, VT: null };
  const series = points.map((p) => {
    const k = dayKey(p.t);
    for (const e of COMPARE_ETFS) {
      const v = maps[e.symbol].get(k);
      if (v !== undefined) last[e.symbol] = v;
    }
    return { t: p.t, account: p.index, SPY: last.SPY, QQQ: last.QQQ, VT: last.VT };
  });

  const end = series[series.length - 1];
  const periods = PERIODS.map((id) => {
    if (!end) return { id, account: null, etfs: {} };
    const now = new Date(end.t);
    const cutoff =
      id === "ALL" ? -Infinity : id === "YTD" ? Date.UTC(now.getUTCFullYear(), 0, 1) : end.t - { "1M": 30, "3M": 91, "1Y": 365 }[id] * DAY;
    // Base = last day before the window (or the first day for ALL / short histories).
    const firstIn = series.findIndex((p) => p.t >= cutoff);
    const base = id === "ALL" || firstIn <= 0 ? series[0] : series[firstIn - 1];
    const r = (a: number | null, b: number | null) => (a && b ? a / b - 1 : null);
    return {
      id,
      account: id === "ALL" ? end.account / 100 - 1 : r(end.account, base.account),
      etfs: Object.fromEntries(COMPARE_ETFS.map((e) => [e.symbol, r(end[e.symbol], base[e.symbol])])),
    };
  });

  const nonCash = snapshot.positions.filter((p) => p.assetClass !== "CASH");
  return {
    owner: settings.ownerName,
    asOf: snapshot.asOf,
    inception: snapshot.account.inception,
    simulated: snapshot.benchmark.source === "mock",
    series,
    periods,
    months: snapshot.account.months.map((m) => ({ key: m.key, label: m.label, ret: m.ret })),
    holdings: nonCash
      .map((p) => ({ ticker: p.ticker, name: p.name, sector: p.sector, weight: p.weight, sinceBought: p.unrealizedPct, lastDay: p.dayChangePct }))
      .sort((a, b) => b.weight - a.weight),
    sectors: snapshot.allocation.sector.filter((s) => s.name !== "Cash").map((s) => ({ name: s.name, weight: s.weight })),
    cashWeight: snapshot.positions.filter((p) => p.assetClass === "CASH").reduce((a, p) => a + p.weight, 0),
  };
}
