import "server-only";

import { buildBriefing } from "@/lib/advisory/briefing";
import { buildMemo, type TradeLite } from "@/lib/advisory/engine";
import { getSettings, prisma } from "@/lib/db";
import { getPortfolioSnapshot } from "@/lib/finance/load";
import { seriesStats } from "@/lib/finance/portfolio";
import { riskReport } from "@/lib/finance/risk";

export async function getAdvisoryBundle(opts: { force?: boolean } = {}) {
  const [settings, snapshot, tradeRows] = await Promise.all([
    getSettings(),
    getPortfolioSnapshot(opts),
    prisma.trade.findMany({ orderBy: { tradedAt: "desc" } }),
  ]);
  const trades: TradeLite[] = tradeRows.map((t) => ({
    ticker: t.ticker,
    side: t.side,
    quantity: t.quantity,
    price: t.price,
    realizedPnl: t.realizedPnl,
    tradedAt: t.tradedAt.toISOString(),
  }));
  const risk = riskReport(snapshot.positions, settings.riskFreeRate, snapshot.baseCurrency, snapshot.correlations);
  const stats = seriesStats(snapshot.series, settings.riskFreeRate);
  const memo = buildMemo({ snapshot, risk, stats, trades, riskFreeRate: settings.riskFreeRate });
  const briefing = buildBriefing(snapshot, risk);
  return { settings, snapshot, risk, stats, memo, trades, briefing };
}

export function aiEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}
