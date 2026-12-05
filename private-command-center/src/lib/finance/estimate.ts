// Measures risk from real price history instead of assuming it.
//   volatility  = stdev(daily returns) × √252
//   beta        = cov(stock, benchmark) / var(benchmark)
//   correlation = Pearson correlation of daily returns
// Only the last ~1y of overlapping trading days is used, and only when at
// least MIN_OBS days are available — otherwise callers fall back to assumptions.

export const MIN_OBS = 60;
const WINDOW = 252;

const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10);

function returnsByDay(history: [number, number][]) {
  const out = new Map<string, number>();
  const h = history.slice(-(WINDOW + 1));
  for (let i = 1; i < h.length; i++) {
    const prev = h[i - 1][1];
    const cur = h[i][1];
    if (prev > 0 && cur > 0) out.set(dayKey(h[i][0]), Math.log(cur / prev));
  }
  return out;
}

function stats(x: number[], y: number[]) {
  const n = x.length;
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
    sxy += (x[i] - mx) * (y[i] - my);
  }
  return { varX: sxx / (n - 1), varY: syy / (n - 1), cov: sxy / (n - 1) };
}

function aligned(a: Map<string, number>, b: Map<string, number>) {
  const x: number[] = [];
  const y: number[] = [];
  for (const [k, v] of a) {
    const w = b.get(k);
    if (w !== undefined) {
      x.push(v);
      y.push(w);
    }
  }
  return { x, y };
}

export interface Measured {
  vol: number;
  beta: number | null; // null if the benchmark history isn't real
  obs: number;
}

export interface Estimates {
  byTicker: Map<string, Measured>;
  /** Correlations keyed "A|B" with A < B. */
  corr: Map<string, number>;
}

export const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function estimateRisk(histories: Map<string, [number, number][]>, benchmark: [number, number][] | null): Estimates {
  const rets = new Map([...histories].map(([t, h]) => [t, returnsByDay(h)]));
  const bench = benchmark ? returnsByDay(benchmark) : null;
  const byTicker = new Map<string, Measured>();
  for (const [t, r] of rets) {
    if (r.size < MIN_OBS) continue;
    const vals = [...r.values()];
    const { varX } = stats(vals, vals);
    let beta: number | null = null;
    if (bench) {
      const { x, y } = aligned(r, bench);
      if (x.length >= MIN_OBS) {
        const s = stats(x, y);
        beta = s.varY > 0 ? s.cov / s.varY : null;
      }
    }
    byTicker.set(t, { vol: Math.sqrt(varX * 252), beta, obs: r.size });
  }
  const corr = new Map<string, number>();
  const tickers = [...byTicker.keys()];
  for (let i = 0; i < tickers.length; i++)
    for (let j = i + 1; j < tickers.length; j++) {
      const { x, y } = aligned(rets.get(tickers[i])!, rets.get(tickers[j])!);
      if (x.length < MIN_OBS) continue;
      const s = stats(x, y);
      const rho = s.cov / Math.sqrt(s.varX * s.varY);
      if (Number.isFinite(rho)) corr.set(pairKey(tickers[i], tickers[j]), Math.max(-1, Math.min(1, rho)));
    }
  return { byTicker, corr };
}
