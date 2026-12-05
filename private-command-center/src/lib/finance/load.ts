// Server-side loader that assembles the full portfolio snapshot from SQLite + market data.
import "server-only";

import { getSettings, prisma } from "@/lib/db";
import { allocation, buildPositions, buildSeries, type PortfolioSnapshot, type PriceInput } from "@/lib/finance/portfolio";
import { BENCHMARKS } from "@/lib/market/reference";
import { fxSymbol, getFxRates, getQuotes } from "@/lib/market/quotes";
import { sum } from "@/lib/utils";

export async function getPortfolioSnapshot(opts: { force?: boolean } = {}): Promise<PortfolioSnapshot> {
  const [settings, holdings, sells] = await Promise.all([
    getSettings(),
    prisma.holding.findMany({ orderBy: { ticker: "asc" } }),
    prisma.trade.findMany({ where: { side: "SELL" } }),
  ]);
  const base = settings.baseCurrency;
  const bench = BENCHMARKS[settings.benchmark] ?? BENCHMARKS.VT;
  const tradable = holdings.filter((h) => h.assetClass !== "CASH" && h.quantity > 0);
  const currencies = [...new Set([...holdings.map((h) => h.currency), ...sells.map((t) => t.currency), settings.secondaryCurrency])];

  const [quotes, fx] = await Promise.all([
    getQuotes(
      [
        ...tradable.map((h) => ({ symbol: h.ticker, fallbackAnchor: h.avgCost, currency: h.currency })),
        { symbol: bench.symbol, currency: "USD" },
      ],
      opts,
    ),
    getFxRates(currencies, opts),
  ]);
  const fxQuotes = await getQuotes(
    currencies.filter((c) => c !== "USD").map((c) => ({ symbol: fxSymbol(c) })),
    {},
  );

  const prices = new Map<string, PriceInput>();
  for (const h of tradable) {
    const q = quotes.get(h.ticker);
    if (q) prices.set(h.ticker, q);
  }
  const positions = buildPositions(holdings, prices, fx);

  const histories = new Map<string, [number, number][]>();
  for (const [sym, q] of quotes) histories.set(sym, q.history);
  const fxHistories = new Map<string, [number, number][]>();
  for (const c of currencies) {
    const q = fxQuotes.get(fxSymbol(c));
    if (q) fxHistories.set(c, q.history);
  }
  const benchQ = quotes.get(bench.symbol);
  const series = buildSeries(positions, histories, fxHistories, benchQ?.history ?? []);

  const nav = sum(positions.map((p) => p.marketValue));
  const cost = sum(positions.map((p) => p.costBasis));
  const dayChange = sum(positions.map((p) => p.dayChange));
  const realized = sum(sells.map((t) => (t.realizedPnl ?? 0) * (fx[t.currency] ?? 1)));
  const cash = sum(positions.filter((p) => p.assetClass === "CASH").map((p) => p.marketValue));

  const sources: Record<string, number> = {};
  for (const p of positions) sources[p.priceSource] = (sources[p.priceSource] ?? 0) + 1;

  return {
    asOf: new Date().toISOString(),
    baseCurrency: base,
    secondaryCurrency: settings.secondaryCurrency,
    positions,
    totals: {
      nav,
      cost,
      unrealized: nav - cost,
      unrealizedPct: cost ? (nav - cost) / cost : 0,
      realized,
      dayChange,
      dayChangePct: nav - dayChange ? dayChange / (nav - dayChange) : 0,
      cash,
      invested: nav - cash,
    },
    allocation: allocation(positions),
    series,
    benchmark: { symbol: bench.symbol, label: bench.label, source: benchQ?.source ?? "mock" },
    fx,
    sources,
  };
}
