import "server-only";

import { getAdvisoryBundle } from "@/lib/advisory/load";
import { prisma } from "@/lib/db";
import { getQuotes } from "@/lib/market/quotes";
import { computePlan, parsePlanConfig } from "@/lib/plan/plan";

export async function getPlan(bundle?: Awaited<ReturnType<typeof getAdvisoryBundle>>) {
  const { settings, snapshot } = bundle ?? (await getAdvisoryBundle());
  const config = parsePlanConfig(settings.planConfig);
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const buys = await prisma.trade.findMany({ where: { side: "BUY", tradedAt: { gte: monthStart } } });
  const investedThisMonth = buys.reduce((a, t) => a + t.quantity * t.price * (snapshot.fx[t.currency] ?? 1) + t.fees, 0);

  // Prices for every ticker the plan might suggest (held or not).
  const quotes: Record<string, { price: number; fx: number; name: string }> = {};
  for (const p of snapshot.positions) quotes[p.ticker] = { price: p.price, fx: p.fx, name: p.name };
  const extra = config.groups.map((g) => g.buyTicker.toUpperCase()).filter((t) => t && t !== "CASH" && !quotes[t]);
  if (extra.length) {
    const q = await getQuotes(extra.map((symbol) => ({ symbol })));
    for (const t of extra) {
      const x = q.get(t);
      if (x) quotes[t] = { price: x.price, fx: snapshot.fx[x.currency] ?? 1, name: t };
    }
  }

  const holdings = snapshot.positions.map((p) => ({ ticker: p.ticker, name: p.name, assetClass: p.assetClass, sector: p.sector, value: p.marketValue, price: p.price, fx: p.fx }));
  const plan = computePlan({ holdings, config, budget: settings.monthlyBudget, investedThisMonth, minOrder: settings.minOrder, quotes });
  return { plan, config, settings, snapshot, monthBuys: buys.length };
}
