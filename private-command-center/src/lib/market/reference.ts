// Reference data for instruments: risk assumptions used by the quant engine,
// anchor prices for the deterministic mock provider, and ETF look-through
// weights for overlap detection. Unknown tickers fall back to asset-class /
// sector defaults, so any holding you add still gets sensible analytics.

import type { AssetClass } from "@/lib/types";

export interface InstrumentRef {
  /** Anchor price in trading currency, used only by the mock provider. */
  mockPrice?: number;
  /** Annualised volatility (decimal). */
  vol?: number;
  /** Long-run expected annual return (decimal), used for Sharpe heuristics. */
  expReturn?: number;
  /** Beta to global equities. */
  beta?: number;
  /** Modified duration in years (bonds / rate-sensitive funds). */
  duration?: number;
  /** ETF look-through: constituent ticker -> weight (decimal) for overlap analysis. */
  lookThrough?: Record<string, number>;
  /** Style factor used by stress scenarios. */
  style?: "growth" | "value" | "defensive" | "cyclical" | "core";
}

export const INSTRUMENTS: Record<string, InstrumentRef> = {
  // Anchor prices for the mock provider (approx. close, 5 Dec 2026).
  AAPL: { mockPrice: 268.4, vol: 0.27, expReturn: 0.09, beta: 1.15, style: "growth" },
  MSFT: { mockPrice: 450.0, vol: 0.25, expReturn: 0.095, beta: 1.05, style: "growth" },
  NVDA: { mockPrice: 138.81, vol: 0.52, expReturn: 0.14, beta: 1.75, style: "growth" },
  AMD: { mockPrice: 451.14, vol: 0.55, expReturn: 0.13, beta: 1.8, style: "growth" },
  AVGO: { mockPrice: 317.18, vol: 0.42, expReturn: 0.12, beta: 1.45, style: "growth" },
  TSM: { mockPrice: 358.41, vol: 0.38, expReturn: 0.11, beta: 1.3, style: "growth" },
  SKHY: { mockPrice: 132.32, vol: 0.55, expReturn: 0.12, beta: 1.6, style: "growth" },
  VRT: { mockPrice: 191.54, vol: 0.5, expReturn: 0.12, beta: 1.55, style: "growth" },
  GOOG: { mockPrice: 281.75, vol: 0.3, expReturn: 0.095, beta: 1.1, style: "growth" },
  GOOGL: { mockPrice: 282.9, vol: 0.3, expReturn: 0.095, beta: 1.1, style: "growth" },
  AMZN: { mockPrice: 254.52, vol: 0.33, expReturn: 0.1, beta: 1.2, style: "growth" },
  META: { mockPrice: 625.7, vol: 0.38, expReturn: 0.1, beta: 1.3, style: "growth" },
  NFLX: { mockPrice: 57.98, vol: 0.4, expReturn: 0.1, beta: 1.2, style: "growth" },
  TSLA: { mockPrice: 342.8, vol: 0.6, expReturn: 0.1, beta: 2.0, style: "growth" },
  ASML: { mockPrice: 742.0, vol: 0.4, expReturn: 0.1, beta: 1.35, style: "growth" },
  V: { mockPrice: 430.97, vol: 0.2, expReturn: 0.09, beta: 0.95, style: "core" },
  MA: { mockPrice: 641.2, vol: 0.21, expReturn: 0.09, beta: 1.0, style: "core" },
  JPM: { mockPrice: 248.9, vol: 0.24, expReturn: 0.085, beta: 1.05, style: "value" },
  GS: { mockPrice: 598.5, vol: 0.28, expReturn: 0.085, beta: 1.25, style: "cyclical" },
  "BRK-B": { mockPrice: 471.2, vol: 0.18, expReturn: 0.08, beta: 0.85, style: "value" },
  LLY: { mockPrice: 802.4, vol: 0.32, expReturn: 0.1, beta: 0.6, style: "defensive" },
  JNJ: { mockPrice: 158.3, vol: 0.16, expReturn: 0.06, beta: 0.55, style: "defensive" },
  XOM: { mockPrice: 112.6, vol: 0.25, expReturn: 0.07, beta: 0.85, style: "value" },
  "SHEL.L": { mockPrice: 26.4, vol: 0.24, expReturn: 0.075, beta: 0.85, style: "value" },
  "AZN.L": { mockPrice: 117.8, vol: 0.22, expReturn: 0.08, beta: 0.55, style: "defensive" },
  "HSBA.L": { mockPrice: 8.12, vol: 0.24, expReturn: 0.08, beta: 0.95, style: "value" },
  "ULVR.L": { mockPrice: 46.2, vol: 0.17, expReturn: 0.065, beta: 0.5, style: "defensive" },
  "VWRL.L": {
    mockPrice: 118.9,
    vol: 0.15,
    expReturn: 0.075,
    beta: 1.0,
    style: "core",
    lookThrough: { AAPL: 0.043, MSFT: 0.039, NVDA: 0.041, AMZN: 0.024, GOOGL: 0.021, META: 0.016, TSLA: 0.012, JPM: 0.008 },
  },
  VT: {
    mockPrice: 142.7,
    vol: 0.15,
    expReturn: 0.075,
    beta: 1.0,
    style: "core",
    lookThrough: { AAPL: 0.043, MSFT: 0.039, NVDA: 0.041, AMZN: 0.024, GOOGL: 0.021, META: 0.016, TSLA: 0.012, JPM: 0.008 },
  },
  SPY: {
    mockPrice: 727.1,
    vol: 0.16,
    expReturn: 0.08,
    beta: 1.0,
    style: "core",
    lookThrough: { AAPL: 0.068, MSFT: 0.062, NVDA: 0.066, AMZN: 0.039, GOOGL: 0.019, GOOG: 0.016, META: 0.026, AVGO: 0.024, TSLA: 0.019, JPM: 0.014, "BRK-B": 0.017, LLY: 0.013, V: 0.01, MA: 0.008, NFLX: 0.007, AMD: 0.006 },
  },
  VOO: {
    mockPrice: 668.4,
    vol: 0.16,
    expReturn: 0.08,
    beta: 1.0,
    style: "core",
    lookThrough: { AAPL: 0.068, MSFT: 0.062, NVDA: 0.066, AMZN: 0.039, GOOGL: 0.019, GOOG: 0.016, META: 0.026, AVGO: 0.024, TSLA: 0.019, JPM: 0.014, V: 0.01, MA: 0.008 },
  },
  QQQ: {
    mockPrice: 589.6,
    vol: 0.22,
    expReturn: 0.095,
    beta: 1.2,
    style: "growth",
    lookThrough: { AAPL: 0.087, MSFT: 0.081, NVDA: 0.088, AMZN: 0.055, GOOGL: 0.026, GOOG: 0.024, META: 0.048, AVGO: 0.052, TSLA: 0.031, NFLX: 0.017, AMD: 0.014, ASML: 0.014 },
  },
  "CSPX.L": {
    mockPrice: 640.2,
    vol: 0.16,
    expReturn: 0.08,
    beta: 1.0,
    style: "core",
    lookThrough: { AAPL: 0.068, MSFT: 0.062, NVDA: 0.066, AMZN: 0.039, GOOGL: 0.035, META: 0.026 },
  },
  "ISF.L": { mockPrice: 8.74, vol: 0.14, expReturn: 0.07, beta: 0.85, style: "value", lookThrough: { "SHEL.L": 0.08, "AZN.L": 0.08, "HSBA.L": 0.065, "ULVR.L": 0.05 } },
  IEMG: { mockPrice: 58.3, vol: 0.2, expReturn: 0.085, beta: 1.05, style: "cyclical" },
  EWJ: { mockPrice: 72.4, vol: 0.17, expReturn: 0.07, beta: 0.85, style: "value" },
  TLT: { mockPrice: 88.6, vol: 0.15, expReturn: 0.045, beta: -0.15, duration: 16.5, style: "defensive" },
  IEF: { mockPrice: 94.2, vol: 0.07, expReturn: 0.04, beta: -0.1, duration: 7.2, style: "defensive" },
  AGG: { mockPrice: 98.9, vol: 0.06, expReturn: 0.042, beta: 0.0, duration: 6.1, style: "defensive" },
  "IGLT.L": { mockPrice: 11.6, vol: 0.08, expReturn: 0.04, beta: -0.05, duration: 9.4, style: "defensive" },
  TIP: { mockPrice: 109.5, vol: 0.06, expReturn: 0.04, beta: 0.05, duration: 6.8, style: "defensive" },
  GLD: { mockPrice: 278.4, vol: 0.15, expReturn: 0.05, beta: 0.1, style: "defensive" },
  "SGLN.L": { mockPrice: 48.9, vol: 0.15, expReturn: 0.05, beta: 0.1, style: "defensive" },
  "BTC-USD": { mockPrice: 97850, vol: 0.62, expReturn: 0.15, beta: 1.6, style: "growth" },
  "ETH-USD": { mockPrice: 3610, vol: 0.75, expReturn: 0.15, beta: 1.8, style: "growth" },
  "SOL-USD": { mockPrice: 228, vol: 0.95, expReturn: 0.15, beta: 2.2, style: "growth" },
  // FX (quoted as CCYUSD=X: USD per 1 unit of CCY)
  "GBPUSD=X": { mockPrice: 1.272, vol: 0.08 },
  "EURUSD=X": { mockPrice: 1.058, vol: 0.075 },
  "JPYUSD=X": { mockPrice: 0.00663, vol: 0.1 },
  "CHFUSD=X": { mockPrice: 1.131, vol: 0.08 },
  "MYRUSD=X": { mockPrice: 0.2388, vol: 0.06 },
  "SGDUSD=X": { mockPrice: 0.748, vol: 0.05 },
  "HKDUSD=X": { mockPrice: 0.1285, vol: 0.01 },
};

const ASSET_CLASS_DEFAULTS: Record<AssetClass, Required<Pick<InstrumentRef, "vol" | "expReturn" | "beta">> & { duration?: number }> = {
  EQUITY: { vol: 0.3, expReturn: 0.085, beta: 1.1 },
  ETF: { vol: 0.16, expReturn: 0.075, beta: 1.0 },
  FUND: { vol: 0.15, expReturn: 0.07, beta: 0.9 },
  BOND: { vol: 0.07, expReturn: 0.042, beta: 0.0, duration: 7 },
  CRYPTO: { vol: 0.75, expReturn: 0.15, beta: 1.8 },
  CASH: { vol: 0.0, expReturn: 0.0425, beta: 0.0 },
  COMMODITY: { vol: 0.18, expReturn: 0.05, beta: 0.2 },
};

const SECTOR_VOL_ADJ: Record<string, number> = {
  Technology: 1.15,
  "Communication Services": 1.1,
  "Consumer Discretionary": 1.1,
  Energy: 1.05,
  Financials: 1.0,
  Utilities: 0.7,
  "Consumer Staples": 0.7,
  "Health Care": 0.85,
  "Real Estate": 0.95,
};

export type RiskSource = "assumed" | "measured" | "override";

export interface ResolvedRisk {
  vol: number;
  expReturn: number;
  beta: number;
  duration: number;
  style: NonNullable<InstrumentRef["style"]>;
  lookThrough?: Record<string, number>;
  /** Where each figure came from. */
  src: { vol: RiskSource; beta: RiskSource; expReturn: RiskSource };
  /** The built-in assumptions (kept for reference when measured/overridden). */
  assumed: { vol: number; beta: number; expReturn: number };
  /** Trading days of history behind measured figures. */
  obs?: number;
}

export function resolveRisk(ticker: string, assetClass: AssetClass, sector: string): ResolvedRisk {
  const ref = INSTRUMENTS[ticker.toUpperCase()] ?? {};
  const d = ASSET_CLASS_DEFAULTS[assetClass] ?? ASSET_CLASS_DEFAULTS.EQUITY;
  const sectorAdj = assetClass === "EQUITY" ? SECTOR_VOL_ADJ[sector] ?? 1 : 1;
  const growthy = ["Technology", "Communication Services", "Consumer Discretionary"].includes(sector);
  const vol = ref.vol ?? d.vol * sectorAdj;
  const expReturn = ref.expReturn ?? d.expReturn;
  const beta = ref.beta ?? d.beta * (growthy ? 1.15 : sectorAdj < 1 ? 0.75 : 1);
  return {
    vol,
    expReturn,
    beta,
    src: { vol: "assumed", beta: "assumed", expReturn: "assumed" },
    assumed: { vol, beta, expReturn },
    duration: ref.duration ?? d.duration ?? (sector === "Real Estate" || sector === "Utilities" ? 4 : 0),
    style:
      ref.style ??
      (assetClass === "BOND" || assetClass === "CASH"
        ? "defensive"
        : growthy
          ? "growth"
          : sector === "Consumer Staples" || sector === "Utilities" || sector === "Health Care"
            ? "defensive"
            : assetClass === "EQUITY"
              ? "value"
              : "core"),
    lookThrough: ref.lookThrough,
  };
}

export const BENCHMARKS: Record<string, { label: string; symbol: string }> = {
  VT: { label: "FTSE All-World (VT)", symbol: "VT" },
  SPY: { label: "S&P 500 (SPY)", symbol: "SPY" },
  QQQ: { label: "Nasdaq-100 (QQQ)", symbol: "QQQ" },
};

/** Sector / geography / asset-class hints used when a broker export doesn't classify a ticker. */
export const TICKER_PROFILE: Record<string, { sector: string; geography: string; assetClass?: string; name?: string }> = {
  AAPL: { sector: "Technology", geography: "US" },
  MSFT: { sector: "Technology", geography: "US" },
  NVDA: { sector: "Technology", geography: "US" },
  AMD: { sector: "Technology", geography: "US" },
  AVGO: { sector: "Technology", geography: "US" },
  TSM: { sector: "Technology", geography: "Asia Pacific" },
  SKHY: { sector: "Technology", geography: "Asia Pacific" },
  ASML: { sector: "Technology", geography: "Europe" },
  MU: { sector: "Technology", geography: "US" },
  ARM: { sector: "Technology", geography: "UK" },
  PLTR: { sector: "Technology", geography: "US" },
  ORCL: { sector: "Technology", geography: "US" },
  CRM: { sector: "Technology", geography: "US" },
  META: { sector: "Communication Services", geography: "US" },
  GOOG: { sector: "Communication Services", geography: "US" },
  GOOGL: { sector: "Communication Services", geography: "US" },
  NFLX: { sector: "Communication Services", geography: "US" },
  AMZN: { sector: "Consumer Discretionary", geography: "US" },
  TSLA: { sector: "Consumer Discretionary", geography: "US" },
  VRT: { sector: "Industrials", geography: "US" },
  V: { sector: "Financials", geography: "US" },
  MA: { sector: "Financials", geography: "US" },
  JPM: { sector: "Financials", geography: "US" },
  "BRK-B": { sector: "Financials", geography: "US" },
  LLY: { sector: "Health Care", geography: "US" },
  JNJ: { sector: "Health Care", geography: "US" },
  XOM: { sector: "Energy", geography: "US" },
  VOO: { sector: "Diversified", geography: "US", assetClass: "ETF" },
  SPY: { sector: "Diversified", geography: "US", assetClass: "ETF" },
  QQQ: { sector: "Technology", geography: "US", assetClass: "ETF" },
  VT: { sector: "Diversified", geography: "Global", assetClass: "ETF" },
  "5109": { sector: "Real Estate", geography: "Asia Pacific", name: "YTL Hospitality REIT" },
};
