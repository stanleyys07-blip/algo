// Market data provider chain:  Yahoo Finance (delayed, 2y daily history)  →  SQLite cache  →  deterministic mock.
// A holding's manualPrice always wins over all of these (applied in portfolio.ts).
import "server-only";

import { prisma } from "@/lib/db";
import { INSTRUMENTS } from "@/lib/market/reference";
import { gaussian, hashString, rng } from "@/lib/utils";

export interface Quote {
  symbol: string;
  price: number;
  prevClose: number;
  currency: string;
  source: "yahoo" | "mock" | "cache" | "manual" | "cash";
  /** [epochMs, close][] — ~2y of daily closes, ascending. */
  history: [number, number][];
  fetchedAt: Date;
}

const TTL_MS = 15 * 60 * 1000;
const STALE_OK_MS = 7 * 24 * 60 * 60 * 1000;
const provider = () => (process.env.MARKET_DATA_PROVIDER ?? "yahoo").toLowerCase();

export function isCashTicker(ticker: string) {
  return /^CASH(-[A-Z]{3})?$/i.test(ticker);
}

export function fxSymbol(ccy: string) {
  return `${ccy.toUpperCase()}USD=X`;
}

// ─────────────────────────────── Yahoo ───────────────────────────────

interface YahooChart {
  chart?: {
    result?: Array<{
      meta: { regularMarketPrice?: number; chartPreviousClose?: number; previousClose?: number; currency?: string };
      timestamp?: number[];
      indicators: { quote: Array<{ close: (number | null)[] }> };
    }>;
    error?: unknown;
  };
}

async function fetchYahoo(symbol: string): Promise<Omit<Quote, "fetchedAt"> | null> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=2y&interval=1d&includePrePost=false`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (PrivateCommandCenter)", Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json = (await res.json()) as YahooChart;
    const r = json.chart?.result?.[0];
    if (!r?.meta?.regularMarketPrice) return null;
    let currency = r.meta.currency ?? "USD";
    // LSE instruments are frequently quoted in pence (GBp / GBX).
    const scale = currency === "GBp" || currency === "GBX" ? 0.01 : 1;
    if (scale !== 1) currency = "GBP";
    const closes = r.indicators.quote[0]?.close ?? [];
    const history: [number, number][] = [];
    (r.timestamp ?? []).forEach((t, i) => {
      const c = closes[i];
      if (c !== null && c !== undefined && Number.isFinite(c)) history.push([t * 1000, c * scale]);
    });
    const price = r.meta.regularMarketPrice * scale;
    const prev =
      history.length >= 2 ? history[history.length - 2][1] : (r.meta.previousClose ?? r.meta.chartPreviousClose ?? r.meta.regularMarketPrice) * scale;
    return { symbol, price, prevClose: prev, currency, source: "yahoo", history };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ──────────────────────────────── Mock ───────────────────────────────

/**
 * Deterministic simulated quote: a 252-day geometric Brownian path seeded by
 * symbol, ending at an anchor price that drifts gently day to day so the
 * dashboard feels alive while staying reproducible.
 */
export function mockQuote(symbol: string, fallbackAnchor?: number, currency = "USD"): Omit<Quote, "fetchedAt"> {
  const ref = INSTRUMENTS[symbol.toUpperCase()];
  const anchor = ref?.mockPrice ?? fallbackAnchor ?? 100;
  const vol = ref?.vol ?? 0.25;
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const dayKey = today.toISOString().slice(0, 10);

  // Today's move: seeded by symbol + date.
  const dayRand = rng(hashString(symbol + dayKey));
  const dailyVol = vol / Math.sqrt(252);
  const weekend = today.getUTCDay() === 0 || today.getUTCDay() === 6;
  const todayRet = weekend ? 0 : gaussian(dayRand) * dailyVol * 0.8;

  // History: walk backwards from the anchor.
  const rand = rng(hashString(symbol));
  const n = 504; // ~2y of business days
  const drift = (ref?.expReturn ?? 0.07) / 252;
  const closes: number[] = new Array(n);
  closes[n - 1] = anchor * (1 + todayRet);
  closes[n - 2] = anchor;
  for (let i = n - 3; i >= 0; i--) {
    const r = drift + gaussian(rand) * dailyVol;
    closes[i] = closes[i + 1] / Math.exp(r);
  }
  // Business-day timestamps ending today.
  const history: [number, number][] = [];
  const d = new Date(today);
  const stamps: number[] = [];
  while (stamps.length < n) {
    const wd = d.getUTCDay();
    if (wd !== 0 && wd !== 6) stamps.unshift(d.getTime());
    d.setUTCDate(d.getUTCDate() - 1);
  }
  for (let i = 0; i < n; i++) history.push([stamps[i], closes[i]]);

  return { symbol, price: closes[n - 1], prevClose: closes[n - 2], currency, source: "mock", history };
}

// ─────────────────────────────── Chain ───────────────────────────────

export interface QuoteRequest {
  symbol: string;
  /** Used by mock when no anchor price is known (e.g. a holding's avg cost). */
  fallbackAnchor?: number;
  currency?: string;
}

export async function getQuotes(reqs: QuoteRequest[], opts: { force?: boolean } = {}): Promise<Map<string, Quote>> {
  const out = new Map<string, Quote>();
  const unique = [...new Map(reqs.map((r) => [r.symbol, r])).values()];
  const cached = await prisma.quoteCache.findMany({ where: { symbol: { in: unique.map((r) => r.symbol) } } });
  const cacheMap = new Map(cached.map((c) => [c.symbol, c]));
  const now = Date.now();

  const toFetch: QuoteRequest[] = [];
  for (const r of unique) {
    const c = cacheMap.get(r.symbol);
    if (c && !opts.force && now - c.fetchedAt.getTime() < TTL_MS) {
      out.set(r.symbol, {
        symbol: c.symbol,
        price: c.price,
        prevClose: c.prevClose,
        currency: c.currency,
        source: c.source === "yahoo" ? "cache" : "mock",
        history: JSON.parse(c.history) as [number, number][],
        fetchedAt: c.fetchedAt,
      });
    } else toFetch.push(r);
  }

  const useYahoo = provider() === "yahoo";
  const results = await Promise.all(
    toFetch.map(async (r) => {
      const live = useYahoo ? await fetchYahoo(r.symbol) : null;
      if (live) return live;
      // Live failed: prefer a recent real cached quote over simulated data.
      const c = cacheMap.get(r.symbol);
      if (c && c.source === "yahoo" && now - c.fetchedAt.getTime() < STALE_OK_MS) return null;
      return mockQuote(r.symbol, r.fallbackAnchor, r.currency);
    }),
  );

  await Promise.all(
    toFetch.map(async (r, i) => {
      const q = results[i];
      if (!q) {
        const c = cacheMap.get(r.symbol)!;
        out.set(r.symbol, {
          symbol: c.symbol,
          price: c.price,
          prevClose: c.prevClose,
          currency: c.currency,
          source: "cache",
          history: JSON.parse(c.history) as [number, number][],
          fetchedAt: c.fetchedAt,
        });
        return;
      }
      const fetchedAt = new Date();
      out.set(r.symbol, { ...q, fetchedAt });
      const data = { price: q.price, prevClose: q.prevClose, currency: q.currency, source: q.source, history: JSON.stringify(q.history), fetchedAt };
      await prisma.quoteCache.upsert({ where: { symbol: r.symbol }, update: data, create: { symbol: r.symbol, ...data } });
    }),
  );

  return out;
}

/** USD per 1 unit of each currency. */
export async function getFxRates(currencies: string[], opts: { force?: boolean } = {}): Promise<Record<string, number>> {
  const ccys = [...new Set(currencies.map((c) => c.toUpperCase()))].filter((c) => c !== "USD");
  const quotes = await getQuotes(ccys.map((c) => ({ symbol: fxSymbol(c), currency: "USD" })), opts);
  const rates: Record<string, number> = { USD: 1 };
  for (const c of ccys) rates[c] = quotes.get(fxSymbol(c))?.price ?? INSTRUMENTS[fxSymbol(c)]?.mockPrice ?? 1;
  return rates;
}
