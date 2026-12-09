import "server-only";

import { getAdvisoryBundle } from "@/lib/advisory/load";
import { money, pct } from "@/lib/format";
import { getQuotes } from "@/lib/market/quotes";
import { RATING_LABEL, rangePos, upside, type NewsItem, type Research } from "@/lib/research/parse";
import { getNews, getResearch, pool } from "@/lib/research/yahoo";

const DAY = 86_400_000;

export interface DeskRow {
  ticker: string;
  name: string;
  weight: number;
  value: number;
  quantity: number;
  avgCost: number;
  price: number;
  currency: string;
  dayChangePct: number;
  unrealizedPct: number;
  research: Research | null;
  researchSource: string | null;
  researchStale: boolean;
  upside: number | null;
  rangePos: number | null;
  daysToEarnings: number | null;
  history: [number, number][];
}

export interface Catalyst {
  ticker: string;
  kind: "earnings" | "ex-dividend";
  date: string;
  windowEnd: string | null;
  days: number;
  weight: number;
}

export interface DeskNews extends NewsItem {
  ticker: string;
}

export async function getDesk(opts: { force?: boolean } = {}) {
  const bundle = await getAdvisoryBundle();
  const { snapshot, settings } = bundle;
  const positions = snapshot.positions.filter((p) => p.assetClass !== "CASH");
  const tickers = positions.map((p) => p.ticker);

  const [research, news, quotes] = await Promise.all([
    pool(tickers, 4, (t) => getResearch(t, opts.force)),
    pool(tickers, 4, (t) => getNews(t, opts.force)),
    getQuotes(positions.map((p) => ({ symbol: p.ticker, fallbackAnchor: p.avgCost, currency: p.currency }))),
  ]);

  const now = Date.now();
  const rows: DeskRow[] = positions.map((p, i) => {
    const r = research[i]?.data ?? null;
    const daysToEarnings = r?.nextEarnings ? Math.ceil((new Date(r.nextEarnings).getTime() - now) / DAY) : null;
    return {
      ticker: p.ticker,
      name: r?.name ?? p.name,
      weight: p.weight,
      value: p.marketValue,
      quantity: p.quantity,
      avgCost: p.avgCost,
      price: p.price,
      currency: p.currency,
      dayChangePct: p.dayChangePct,
      unrealizedPct: p.unrealizedPct,
      research: r,
      researchSource: research[i]?.source ?? null,
      researchStale: research[i]?.stale ?? false,
      // Use the portfolio's price so upside matches the rest of the app.
      upside: r ? upside({ price: p.price, targetMean: r.targetMean }) : null,
      rangePos: r ? rangePos({ price: p.price, low52: r.low52, high52: r.high52 }) : null,
      daysToEarnings: daysToEarnings !== null && daysToEarnings >= -1 ? daysToEarnings : null,
      history: (quotes.get(p.ticker)?.history ?? []).slice(-260),
    };
  });

  // Catalyst calendar: earnings and ex-dividend dates in the next 60 days.
  const catalysts: Catalyst[] = [];
  for (const row of rows) {
    const r = row.research;
    if (!r) continue;
    const add = (kind: Catalyst["kind"], date: string | null, windowEnd: string | null = null) => {
      if (!date) return;
      const days = (new Date(date).getTime() - now) / DAY;
      if (days >= -1 && days <= 60) catalysts.push({ ticker: row.ticker, kind, date, windowEnd, days: Math.ceil(days), weight: row.weight });
    };
    add("earnings", r.nextEarnings, r.earningsWindowEnd);
    add("ex-dividend", r.exDividendDate);
  }
  catalysts.sort((a, b) => a.date.localeCompare(b.date));

  // News feed: merged, de-duplicated, newest first.
  const seen = new Set<string>();
  const feed: DeskNews[] = [];
  news.forEach((n, i) => {
    for (const item of n?.data ?? []) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      feed.push({ ...item, ticker: tickers[i] });
    }
  });
  feed.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  // Street projections: portfolio value if every holding hit its analyst target.
  const nav = snapshot.totals.nav;
  const cash = snapshot.totals.cash;
  let covered = 0;
  const street = { low: cash, mean: cash, high: cash };
  for (const row of rows) {
    const r = row.research;
    const fx = row.value / (row.quantity * row.price || 1);
    if (r?.targetMean && r.targetLow && r.targetHigh) {
      covered += row.weight;
      street.low += row.quantity * r.targetLow * fx;
      street.mean += row.quantity * r.targetMean * fx;
      street.high += row.quantity * r.targetHigh * fx;
    } else {
      street.low += row.value;
      street.mean += row.value;
      street.high += row.value;
    }
  }

  const recentChanges = rows
    .flatMap((row) => (row.research?.ratingChanges ?? []).map((c) => ({ ...c, ticker: row.ticker })))
    .filter((c) => now - new Date(c.date).getTime() < 14 * DAY)
    .sort((a, b) => b.date.localeCompare(a.date));

  const ccy = snapshot.baseCurrency;
  const brief = morningBrief({ rows, catalysts, feed, recentChanges, street, nav, ccy });

  const live = research.filter((r) => r && !r.stale && r.source === "yahoo").length;
  const fixtures = research.filter((r) => r?.source === "fixture").length;
  const status =
    live === rows.length
      ? { tone: "live" as const, text: `Live research for all ${rows.length} holdings` }
      : fixtures
        ? { tone: "fixture" as const, text: `Development fixtures for ${fixtures} holdings — not real data` }
        : live
          ? { tone: "partial" as const, text: `Live research for ${live} of ${rows.length} holdings` }
          : research.some(Boolean)
            ? { tone: "stale" as const, text: "Showing last saved research — live feed unreachable" }
            : { tone: "down" as const, text: "Research feed unreachable — prices and portfolio data still shown" };

  return {
    settings,
    snapshot,
    rows,
    catalysts,
    feed: feed.slice(0, 60),
    street: { ...street, nav, covered },
    recentChanges,
    brief,
    status,
    priceSource: snapshot.benchmark.source,
  };
}

export type Desk = Awaited<ReturnType<typeof getDesk>>;

function morningBrief(d: {
  rows: DeskRow[];
  catalysts: Catalyst[];
  feed: DeskNews[];
  recentChanges: { ticker: string; firm: string; to: string; from: string | null; action: string; date: string }[];
  street: { mean: number };
  nav: number;
  ccy: string;
}) {
  const out: { tag: string; text: string }[] = [];
  const m = (v: number) => money(v, d.ccy, { decimals: 0 });

  const week = d.catalysts.filter((c) => c.kind === "earnings" && c.days <= 7);
  const month = d.catalysts.filter((c) => c.kind === "earnings" && c.days > 7 && c.days <= 30);
  if (week.length)
    out.push({
      tag: "Earnings",
      text: `${week.map((c) => `${c.ticker} (${new Date(c.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })})`).join(", ")} report${week.length === 1 ? "s" : ""} this week — ${pct(week.reduce((a, c) => a + c.weight, 0), { decimals: 0 })} of your portfolio. Expect bigger moves around these dates.`,
    });
  else if (month.length) out.push({ tag: "Earnings", text: `No results this week. Next up: ${month.slice(0, 3).map((c) => `${c.ticker} in ${c.days} days`).join(", ")}.` });

  const movers = [...d.rows].sort((a, b) => Math.abs(b.dayChangePct) - Math.abs(a.dayChangePct)).filter((r) => Math.abs(r.dayChangePct) >= 0.01);
  if (movers.length)
    out.push({
      tag: "Movers",
      text: `Last session: ${movers
        .slice(0, 3)
        .map((r) => `${r.ticker} ${pct(r.dayChangePct, { sign: true, decimals: 1 })}`)
        .join(", ")}.`,
    });

  const ups = d.rows.filter((r) => r.upside !== null).sort((a, b) => b.upside! - a.upside!);
  if (ups.length) {
    const top = ups[0];
    const bottom = ups[ups.length - 1];
    out.push({
      tag: "Street view",
      text: `Analysts' average targets imply ${pct(d.street.mean / d.nav - 1, { sign: true, decimals: 0 })} for your portfolio (${m(d.street.mean)}). Most upside: ${top.ticker} ${pct(top.upside!, { sign: true, decimals: 0 })}. Least: ${bottom.ticker} ${pct(bottom.upside!, { sign: true, decimals: 0 })}${bottom.upside! < 0 ? " — trading above its average target" : ""}.`,
    });
  }

  if (d.recentChanges.length)
    out.push({
      tag: "Ratings",
      text: d.recentChanges
        .slice(0, 3)
        .map((c) => `${c.firm} ${c.action === "up" ? "upgraded" : c.action === "down" ? "downgraded" : c.action === "init" ? "started covering" : "reiterated"} ${c.ticker}${c.to ? ` (${c.to})` : ""}`)
        .join("; ")
        .concat("."),
    });

  const near52 = d.rows.filter((r) => r.rangePos !== null && (r.rangePos >= 0.95 || r.rangePos <= 0.05));
  if (near52.length)
    out.push({
      tag: "52-week",
      text: near52.map((r) => `${r.ticker} is near its 52-week ${r.rangePos! >= 0.95 ? "high" : "low"}`).join("; ") + ".",
    });

  const dayAgo = Date.now() - DAY;
  const fresh = d.feed.filter((n) => new Date(n.publishedAt).getTime() > dayAgo);
  if (fresh.length) {
    const counts = new Map<string, number>();
    for (const n of fresh) counts.set(n.ticker, (counts.get(n.ticker) ?? 0) + 1);
    const busiest = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    out.push({ tag: "News", text: `${fresh.length} headline${fresh.length === 1 ? "" : "s"} in the last 24h — most on ${busiest[0]} (${busiest[1]}).` });
  }

  const sell = d.rows.filter((r) => r.research?.recommendationKey && ["underperform", "sell"].includes(r.research.recommendationKey));
  if (sell.length) out.push({ tag: "Caution", text: `Analyst consensus is negative on ${sell.map((r) => `${r.ticker} (${RATING_LABEL[r.research!.recommendationKey!]})`).join(", ")}.` });

  return out;
}
