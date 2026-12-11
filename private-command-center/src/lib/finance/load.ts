// Server-side loader that assembles the full portfolio snapshot from SQLite + market data.
import "server-only";

import { getSettings, prisma } from "@/lib/db";
import { estimateRisk } from "@/lib/finance/estimate";
import { buildAccountPerformance } from "@/lib/finance/performance";
import { allocation, buildPositions, buildSeries, type PortfolioSnapshot, type PriceInput } from "@/lib/finance/portfolio";
import { BENCHMARKS } from "@/lib/market/reference";
import { fxSymbol, getFxRates, getQuotes } from "@/lib/market/quotes";
import { sum } from "@/lib/utils";

export async function getPortfolioSnapshot(opts: { force?: boolean } = {}): Promise<PortfolioSnapshot> {
  const [settings, holdings, allTrades] = await Promise.all([
    getSettings(),
    prisma.holding.findMany({ orderBy: { ticker: "asc" } }),
    prisma.trade.findMany({ orderBy: { tradedAt: "asc" } }),
  ]);
  const sells = allTrades.filter((t) => t.side === "SELL");
  const base = settings.baseCurrency;
  const bench = BENCHMARKS[settings.benchmark] ?? BENCHMARKS.VT;
  const tradable = holdings.filter((h) => h.assetClass !== "CASH" && h.quantity > 0);
  const currencies = [...new Set([...holdings.map((h) => h.currency), ...allTrades.map((t) => t.currency), settings.secondaryCurrency])];
  // Tickers that appear only in the ledger (fully sold) still need history for actual performance.
  const heldTickers = new Set(tradable.map((h) => h.ticker));
  const lastTradePrice = new Map(allTrades.map((t) => [t.ticker, { price: t.price, currency: t.currency }]));
  const ledgerOnly = [...lastTradePrice.entries()].filter(([tk]) => !heldTickers.has(tk) && !/^CASH/i.test(tk));

  const [quotes, fx] = await Promise.all([
    getQuotes(
      [
        ...tradable.map((h) => ({ symbol: h.ticker, fallbackAnchor: h.avgCost, currency: h.currency })),
        ...ledgerOnly.map(([tk, v]) => ({ symbol: tk, fallbackAnchor: v.price, currency: v.currency })),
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

  // Measure volatility / beta / correlations from real (non-simulated) history only.
  const isReal = (src?: string) => src === "yahoo" || src === "cache";
  const realHist = new Map<string, [number, number][]>();
  for (const h of tradable) {
    const q = quotes.get(h.ticker);
    if (q && isReal(q.source)) realHist.set(h.ticker, q.history);
  }
  const est = estimateRisk(realHist, isReal(benchQ?.source) ? benchQ!.history : null);
  const byTicker = new Map(holdings.map((h) => [h.ticker, h]));
  const riskSources = { measured: 0, assumed: 0, override: 0 };
  for (const p of positions) {
    if (p.assetClass === "CASH") continue;
    const h = byTicker.get(p.ticker);
    const m = est.byTicker.get(p.ticker);
    const r = p.risk;
    if (h?.volOverride != null) (r.vol = h.volOverride), (r.src.vol = "override");
    else if (m) (r.vol = m.vol), (r.src.vol = "measured");
    if (h?.betaOverride != null) (r.beta = h.betaOverride), (r.src.beta = "override");
    else if (m?.beta != null) (r.beta = m.beta), (r.src.beta = "measured");
    if (h?.expReturnOverride != null) (r.expReturn = h.expReturnOverride), (r.src.expReturn = "override");
    if (m) r.obs = m.obs;
    const srcs = [r.src.vol, r.src.beta];
    riskSources[srcs.includes("override") ? "override" : srcs.includes("measured") ? "measured" : "assumed"]++;
  }
  const series = buildSeries(positions, histories, fxHistories, benchQ?.history ?? []);
  const account = buildAccountPerformance({
    trades: allTrades.map((t) => ({ ticker: t.ticker, side: t.side, quantity: t.quantity, price: t.price, fees: t.fees, currency: t.currency, tradedAt: t.tradedAt.toISOString() })),
    holdings: positions.map((p) => ({ ticker: p.ticker, quantity: p.quantity, currency: p.currency, assetClass: p.assetClass, price: p.price })),
    histories,
    fxHistories,
    fxNow: fx,
    benchmark: benchQ?.history ?? [],
  });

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
    account,
    correlations: Object.fromEntries(est.corr),
    riskSources,
    benchmark: { symbol: bench.symbol, label: bench.label, source: benchQ?.source ?? "mock" },
    fx,
    sources,
  };
}
