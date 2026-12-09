// Parsers for Yahoo Finance research payloads. Pure functions so they can be
// tested against sample responses; every field is optional because coverage
// varies by ticker (ETFs have no analyst targets, ADRs may lack estimates…).

export interface Estimate {
  period: string; // "0q" current quarter, "+1q" next quarter, "0y" current year, "+1y" next year
  label: string;
  endDate: string | null;
  epsAvg: number | null;
  epsLow: number | null;
  epsHigh: number | null;
  epsGrowth: number | null;
  revenueAvg: number | null;
  revenueGrowth: number | null;
  analysts: number | null;
}

export interface RatingChange {
  date: string;
  firm: string;
  from: string | null;
  to: string;
  action: string; // up | down | main | init | reit
}

export interface Research {
  symbol: string;
  name: string | null;
  currency: string | null;
  exchange: string | null;
  quoteType: string | null; // EQUITY | ETF | …
  price: number | null;
  changePct: number | null;
  marketCap: number | null;
  trailingPE: number | null;
  forwardPE: number | null;
  peg: number | null;
  evToEbitda: number | null;
  beta: number | null;
  dividendYield: number | null;
  low52: number | null;
  high52: number | null;
  revenueGrowth: number | null; // yoy, latest quarter
  earningsGrowth: number | null;
  profitMargin: number | null;
  freeCashflow: number | null;
  targetLow: number | null;
  targetMean: number | null;
  targetHigh: number | null;
  analysts: number | null;
  recommendationKey: string | null; // strong_buy | buy | hold | underperform | sell
  recommendationMean: number | null; // 1 = strong buy … 5 = sell
  ratings: { strongBuy: number; buy: number; hold: number; sell: number; strongSell: number } | null;
  nextEarnings: string | null; // ISO
  earningsWindowEnd: string | null; // when Yahoo gives a date range
  exDividendDate: string | null;
  estimates: Estimate[];
  ratingChanges: RatingChange[];
}

export interface NewsItem {
  id: string;
  title: string;
  publisher: string;
  link: string;
  publishedAt: string; // ISO
  tickers: string[];
}

type Raw = Record<string, unknown> | undefined | null;

/** Yahoo wraps numbers as {raw, fmt}; accept either. */
export function num(x: unknown): number | null {
  if (typeof x === "number" && Number.isFinite(x)) return x;
  if (x && typeof x === "object" && "raw" in x) {
    const r = (x as { raw: unknown }).raw;
    return typeof r === "number" && Number.isFinite(r) ? r : null;
  }
  return null;
}

function str(x: unknown): string | null {
  if (typeof x === "string" && x.trim()) return x;
  if (x && typeof x === "object" && "fmt" in x) {
    const f = (x as { fmt: unknown }).fmt;
    return typeof f === "string" ? f : null;
  }
  return null;
}

function epochIso(x: unknown): string | null {
  const n = num(x);
  return n ? new Date(n * 1000).toISOString() : null;
}

/** Seconds or milliseconds since epoch → ISO ("" if missing). */
function epochAnyIso(x: unknown): string {
  const n = num(x);
  if (!n) return "";
  return new Date(n > 1e11 ? n : n * 1000).toISOString();
}

const PERIOD_LABEL: Record<string, string> = { "0q": "This quarter", "+1q": "Next quarter", "0y": "This year", "+1y": "Next year" };

export function parseSummary(symbol: string, json: unknown): Research | null {
  const r = (json as { quoteSummary?: { result?: Raw[] } })?.quoteSummary?.result?.[0];
  if (!r) return null;
  const price = (r.price ?? {}) as Record<string, unknown>;
  const sd = (r.summaryDetail ?? {}) as Record<string, unknown>;
  const fd = (r.financialData ?? {}) as Record<string, unknown>;
  const ks = (r.defaultKeyStatistics ?? {}) as Record<string, unknown>;
  const cal = (r.calendarEvents ?? {}) as Record<string, unknown>;
  const earn = (cal.earnings ?? {}) as Record<string, unknown>;
  const earnDates = Array.isArray(earn.earningsDate) ? (earn.earningsDate as unknown[]) : [];
  const trend = ((r.recommendationTrend as Record<string, unknown>)?.trend as Record<string, unknown>[] | undefined) ?? [];
  const t0 = trend.find((t) => t.period === "0m") ?? trend[0];
  const et = ((r.earningsTrend as Record<string, unknown>)?.trend as Record<string, unknown>[] | undefined) ?? [];
  const hist = ((r.upgradeDowngradeHistory as Record<string, unknown>)?.history as Record<string, unknown>[] | undefined) ?? [];

  const chg = num(price.regularMarketChangePercent);
  return {
    symbol,
    name: str(price.longName) ?? str(price.shortName),
    currency: str(price.currency),
    exchange: str(price.exchangeName),
    quoteType: str(price.quoteType),
    price: num(price.regularMarketPrice) ?? num(fd.currentPrice),
    // Yahoo reports this as a fraction in quoteSummary (0.0123 = 1.23%).
    changePct: chg,
    marketCap: num(price.marketCap) ?? num(sd.marketCap),
    trailingPE: num(sd.trailingPE),
    forwardPE: num(sd.forwardPE) ?? num(ks.forwardPE),
    peg: num(ks.pegRatio),
    evToEbitda: num(ks.enterpriseToEbitda),
    beta: num(sd.beta) ?? num(ks.beta),
    dividendYield: num(sd.dividendYield),
    low52: num(sd.fiftyTwoWeekLow),
    high52: num(sd.fiftyTwoWeekHigh),
    revenueGrowth: num(fd.revenueGrowth),
    earningsGrowth: num(fd.earningsGrowth),
    profitMargin: num(fd.profitMargins),
    freeCashflow: num(fd.freeCashflow),
    targetLow: num(fd.targetLowPrice),
    targetMean: num(fd.targetMeanPrice),
    targetHigh: num(fd.targetHighPrice),
    analysts: num(fd.numberOfAnalystOpinions),
    recommendationKey: str(fd.recommendationKey),
    recommendationMean: num(fd.recommendationMean),
    ratings: t0
      ? {
          strongBuy: num(t0.strongBuy) ?? 0,
          buy: num(t0.buy) ?? 0,
          hold: num(t0.hold) ?? 0,
          sell: num(t0.sell) ?? 0,
          strongSell: num(t0.strongSell) ?? 0,
        }
      : null,
    nextEarnings: epochIso(earnDates[0]),
    earningsWindowEnd: earnDates.length > 1 ? epochIso(earnDates[earnDates.length - 1]) : null,
    exDividendDate: epochIso(cal.exDividendDate) ?? epochIso(sd.exDividendDate),
    estimates: et
      .filter((t) => typeof t.period === "string" && PERIOD_LABEL[t.period as string])
      .map((t) => {
        const e = (t.earningsEstimate ?? {}) as Record<string, unknown>;
        const rv = (t.revenueEstimate ?? {}) as Record<string, unknown>;
        return {
          period: t.period as string,
          label: PERIOD_LABEL[t.period as string],
          endDate: typeof t.endDate === "string" ? t.endDate : null,
          epsAvg: num(e.avg),
          epsLow: num(e.low),
          epsHigh: num(e.high),
          epsGrowth: num(e.growth) ?? num(t.growth),
          revenueAvg: num(rv.avg),
          revenueGrowth: num(rv.growth),
          analysts: num(e.numberOfAnalysts),
        };
      }),
    ratingChanges: hist
      .map((h) => ({
        date: epochAnyIso(h.epochGradeDate),
        firm: str(h.firm) ?? "—",
        from: str(h.fromGrade),
        to: str(h.toGrade) ?? "—",
        action: str(h.action) ?? "main",
      }))
      .filter((h) => h.date > "1971")
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 12),
  };
}

export function parseNews(json: unknown): NewsItem[] {
  const news = (json as { news?: Record<string, unknown>[] })?.news ?? [];
  return news
    .map((n) => ({
      id: String(n.uuid ?? n.link ?? n.title),
      title: String(n.title ?? "").trim(),
      publisher: String(n.publisher ?? "—"),
      link: String(n.link ?? ""),
      publishedAt: new Date((num(n.providerPublishTime) ?? 0) * 1000).toISOString(),
      tickers: Array.isArray(n.relatedTickers) ? (n.relatedTickers as string[]) : [],
    }))
    .filter((n) => n.title && /^https?:\/\//.test(n.link));
}

// ─────────────────────── Desk-level analytics ───────────────────────

export const RATING_LABEL: Record<string, string> = {
  strong_buy: "Strong buy",
  buy: "Buy",
  hold: "Hold",
  underperform: "Underperform",
  sell: "Sell",
  none: "—",
};

/** Upside to the mean analyst price target, as a fraction. */
export function upside(r: Pick<Research, "price" | "targetMean">) {
  return r.price && r.targetMean ? r.targetMean / r.price - 1 : null;
}

/** Position of price in its 52-week range, 0 (at the low) … 1 (at the high). */
export function rangePos(r: Pick<Research, "price" | "low52" | "high52">) {
  if (r.price == null || r.low52 == null || r.high52 == null || r.high52 <= r.low52) return null;
  return Math.max(0, Math.min(1, (r.price - r.low52) / (r.high52 - r.low52)));
}
