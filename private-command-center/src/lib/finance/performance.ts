// Actual account performance, reconstructed from the trade ledger.
//
// For every trading day we rebuild the exact position quantities from the fills,
// value them at that day's close, and treat each buy as money in and each sell as
// money out (the account holds ~no idle cash, like a fully-invested broker account).
//
//   value_d   = Σ qty_i(d) × close_i(d) × fx(d)
//   flow_d    = Σ buys_d − Σ sells_d                (at fill prices)
//   P&L_d     = value_d − Σ flows up to d           (realised + unrealised, cumulative)
//   r_d       = (value_d − value_{d−1} − flow_d) / (value_{d−1} + max(flow_d, 0))
//               (Modified Dietz daily return, chained into a time-weighted index:
//                deposits don't count as gains, and a big deposit on a tiny base can't explode it)
//
// Positions in the holdings table that the ledger doesn't explain (e.g. opening
// balances, cash) are added on day one as an opening deposit.

export interface LedgerTrade {
  ticker: string;
  side: string;
  quantity: number;
  price: number;
  fees: number;
  currency: string;
  tradedAt: string;
}

export interface CurrentHolding {
  ticker: string;
  quantity: number;
  currency: string;
  assetClass: string;
  price: number; // current price (trading ccy), used when no history exists
}

export interface AccountPoint {
  t: number;
  value: number; // base ccy
  invested: number; // cumulative net deposits (buys − sells)
  pnl: number; // cumulative P&L
  index: number; // TWR index, starts at 100
  bench: number; // benchmark index rebased to 100 on the same start day
}

export interface MonthRow {
  key: string; // YYYY-MM
  label: string;
  pnl: number;
  ret: number; // TWR for the month
}

export interface AccountPerformance {
  points: AccountPoint[];
  months: MonthRow[];
  inception: string | null;
}

const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);

function ffill(history: [number, number][]) {
  return new Map(history.map(([t, c]) => [dayKey(t), c]));
}

export function buildAccountPerformance(input: {
  trades: LedgerTrade[];
  holdings: CurrentHolding[];
  histories: Map<string, [number, number][]>;
  fxHistories: Map<string, [number, number][]>;
  fxNow: Record<string, number>;
  benchmark: [number, number][];
}): AccountPerformance {
  const { histories, fxHistories, fxNow, benchmark } = input;
  const trades = [...input.trades].sort((a, b) => a.tradedAt.localeCompare(b.tradedAt));
  if (!benchmark.length) return { points: [], months: [], inception: null };

  // Residual quantities not explained by the ledger → opening positions.
  const fromTrades = new Map<string, number>();
  for (const t of trades) fromTrades.set(t.ticker, (fromTrades.get(t.ticker) ?? 0) + (t.side === "BUY" ? t.quantity : -t.quantity));
  const opening = input.holdings
    .map((h) => ({ ...h, qty: h.quantity - (fromTrades.get(h.ticker) ?? 0) }))
    .filter((h) => h.qty > 1e-9);

  const firstTradeDay = trades.length ? trades[0].tradedAt.slice(0, 10) : null;
  // Start at the first trade; only start earlier if the ledger can't explain non-cash opening positions.
  const nonCashOpening = opening.some((o) => o.assetClass !== "CASH");
  const startKey = !firstTradeDay || nonCashOpening ? dayKey(benchmark[0][0]) : firstTradeDay;
  const calendar = benchmark.map(([t]) => t).filter((t) => dayKey(t) >= startKey);
  if (!calendar.length) return { points: [], months: [], inception: null };

  const currency = new Map<string, string>();
  for (const h of input.holdings) currency.set(h.ticker, h.currency);
  for (const t of trades) if (!currency.has(t.ticker)) currency.set(t.ticker, t.currency);
  const priceMaps = new Map([...currency.keys()].map((tk) => [tk, ffill(histories.get(tk) ?? [])]));
  const fxMaps = new Map([...new Set(currency.values())].map((c) => [c, ffill(fxHistories.get(c) ?? [])]));
  const benchMap = ffill(benchmark);
  const currentPrice = new Map(input.holdings.map((h) => [h.ticker, h.assetClass === "CASH" ? 1 : h.price]));
  const isCash = new Set(input.holdings.filter((h) => h.assetClass === "CASH").map((h) => h.ticker));

  const qty = new Map<string, number>();
  const lastPx = new Map<string, number>();
  const lastFx = new Map<string, number>(Object.entries(fxNow));
  const lastTradePx = new Map<string, number>();
  for (const t of trades) if (!lastTradePx.has(t.ticker)) lastTradePx.set(t.ticker, t.price);

  let ti = 0;
  let invested = 0;
  let prevValue = 0;
  let index = 100;
  let bench0: number | null = null;
  let lastBench = 0;
  const points: AccountPoint[] = [];

  calendar.forEach((t, i) => {
    const k = dayKey(t);
    // Update FX and closes for today.
    for (const [c, m] of fxMaps) {
      const v = m.get(k);
      if (v !== undefined) lastFx.set(c, v);
    }
    for (const [tk, m] of priceMaps) {
      const v = m.get(k);
      if (v !== undefined) lastPx.set(tk, v);
    }
    const fx = (c: string) => (c === "USD" ? 1 : lastFx.get(c) ?? 1);
    const px = (tk: string) => (isCash.has(tk) ? 1 : lastPx.get(tk) ?? lastTradePx.get(tk) ?? currentPrice.get(tk) ?? 0);

    let flow = 0;
    if (i === 0)
      for (const o of opening) {
        qty.set(o.ticker, (qty.get(o.ticker) ?? 0) + o.qty);
        flow += o.qty * px(o.ticker) * fx(o.currency);
      }
    // Apply every fill up to and including today.
    while (ti < trades.length && trades[ti].tradedAt.slice(0, 10) <= k) {
      const tr = trades[ti++];
      const held = qty.get(tr.ticker) ?? 0;
      // A sell of shares bought before the ledger starts can't be valued — clamp to what we know.
      const q = tr.side === "BUY" ? tr.quantity : Math.min(tr.quantity, Math.max(0, held));
      if (q <= 1e-12) continue;
      const scale = q / tr.quantity;
      qty.set(tr.ticker, held + (tr.side === "BUY" ? q : -q));
      const cash = q * tr.price * fx(tr.currency);
      const fee = (tr.fees ?? 0) * scale * fx(tr.currency);
      flow += tr.side === "BUY" ? cash + fee : -(cash - fee);
    }

    let value = 0;
    for (const [tk, q] of qty) if (Math.abs(q) > 1e-9) value += q * px(tk) * fx(currency.get(tk) ?? "USD");
    invested += flow;

    const denom = prevValue + Math.max(flow, 0);
    if (i > 0 && denom > 1e-9) {
      const r = (value - prevValue - flow) / denom;
      if (Number.isFinite(r)) index *= 1 + r;
    }
    const b = benchMap.get(k) ?? lastBench;
    lastBench = b;
    if (bench0 === null && b) bench0 = b;
    points.push({ t, value, invested, pnl: value - invested, index, bench: bench0 ? (b / bench0) * 100 : 100 });
    prevValue = value;
  });

  // Monthly P&L and TWR (like a broker's P&L calendar).
  const months: MonthRow[] = [];
  let prev: AccountPoint | null = null;
  let cur: { key: string; start: AccountPoint | null; end: AccountPoint } | null = null;
  const flush = () => {
    if (!cur) return;
    const base = cur.start;
    months.push({
      key: cur.key,
      label: new Date(cur.end.t).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }),
      pnl: cur.end.pnl - (base?.pnl ?? 0),
      ret: cur.end.index / (base?.index ?? 100) - 1,
    });
  };
  for (const p of points) {
    const key = dayKey(p.t).slice(0, 7);
    if (!cur || cur.key !== key) {
      flush();
      cur = { key, start: prev, end: p };
    } else cur.end = p;
    prev = p;
  }
  flush();

  return { points, months, inception: points[0] ? new Date(points[0].t).toISOString() : null };
}

export type PeriodId = "1W" | "1M" | "3M" | "YTD" | "1Y" | "ALL";

/** Slice points for a period; returns P&L, TWR and benchmark return over it. */
export function periodStats(points: AccountPoint[], period: PeriodId, now = new Date()) {
  if (!points.length) return null;
  const end = points[points.length - 1];
  const day = 86_400_000;
  const cutoff =
    period === "ALL"
      ? -Infinity
      : period === "YTD"
        ? Date.UTC(now.getUTCFullYear(), 0, 1)
        : end.t - { "1W": 7, "1M": 30, "3M": 91, "1Y": 365 }[period] * day;
  // Base = last point strictly before the window (so the first day's move counts).
  let baseIdx = points.findIndex((p) => p.t >= cutoff) - 1;
  if (period === "ALL" || baseIdx < 0) baseIdx = -1;
  const base = baseIdx >= 0 ? points[baseIdx] : null;
  const slice = points.slice(Math.max(0, baseIdx));
  const pnl = end.pnl - (base?.pnl ?? 0);
  const twr = end.index / (base?.index ?? 100) - 1;
  const bench = end.bench / (base?.bench ?? slice[0].bench) - 1;
  // "Simple" yield (broker style): P&L ÷ capital at risk (opening value + net new money, floored at peak deposits).
  // Rotations (sell then re-buy) aren't new money, so use the peak of net deposits.
  const opening = base?.value ?? 0;
  const startInv = base?.invested ?? 0;
  const peakNew = Math.max(0, ...slice.map((p) => p.invested - startInv));
  const simple = opening + peakNew > 0 ? pnl / (opening + peakNew) : 0;
  return { slice, pnl, twr, bench, simple, base, end };
}
