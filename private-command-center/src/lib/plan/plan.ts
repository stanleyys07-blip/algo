// Monthly investing plan ("rebalance with new money").
//
// Holdings are sorted into groups with target shares. Each month's budget goes
// only to groups that are below target, in proportion to how far below they
// are. Groups above target are paused. Nothing is ever sold, so the mix drifts
// toward target gradually as new money comes in.

import { AI_INFRA } from "@/lib/advisory/engine";

export interface Group {
  id: string;
  name: string;
  /** Target share of the portfolio, 0–1. */
  target: number;
  /** Plain-English description shown to the user. */
  blurb: string;
  /** What to buy for this group; empty = top up the group's smallest holding. */
  buyTicker: string;
}

export interface PlanConfig {
  groups: Group[];
  /** ticker → group id, overriding automatic classification. */
  assign: Record<string, string>;
}

export const DEFAULT_PLAN: PlanConfig = {
  groups: [
    { id: "core", name: "Core index fund", target: 0.3, blurb: "One fund that owns hundreds of companies — the steady base of the portfolio.", buyTicker: "VOO" },
    { id: "bigtech", name: "Big tech & platforms", target: 0.25, blurb: "Large, established tech and internet companies.", buyTicker: "" },
    { id: "ai", name: "AI chips & infrastructure", target: 0.25, blurb: "Chip makers and data-centre suppliers riding the AI boom. Higher risk — capped.", buyTicker: "" },
    { id: "other", name: "Payments & other stocks", target: 0.15, blurb: "Everything else — adds variety outside tech.", buyTicker: "" },
    { id: "cash", name: "Cash buffer", target: 0.05, blurb: "Spare cash to steady the ride and buy dips.", buyTicker: "CASH" },
  ],
  assign: {},
};

const CORE_ETFS = new Set(["VOO", "SPY", "IVV", "VT", "VTI", "VWRL.L", "CSPX.L", "ACWI", "VEA", "VXUS", "IEMG", "SCHB"]);
const BIG_TECH = new Set(["AAPL", "MSFT", "GOOG", "GOOGL", "META", "AMZN", "NFLX", "TSLA", "ORCL", "CRM", "ADBE", "QQQ"]);

export function parsePlanConfig(raw: string | null | undefined): PlanConfig {
  if (!raw) return DEFAULT_PLAN;
  try {
    const c = JSON.parse(raw) as PlanConfig;
    if (!Array.isArray(c.groups) || !c.groups.length) return DEFAULT_PLAN;
    return { groups: c.groups, assign: c.assign ?? {} };
  } catch {
    return DEFAULT_PLAN;
  }
}

export interface HoldingLite {
  ticker: string;
  name: string;
  assetClass: string;
  sector: string;
  value: number; // base currency
  price: number; // trading currency
  fx: number; // base per unit of trading currency
}

/** Which group a holding belongs to: explicit assignment first, then rules. */
export function classify(h: Pick<HoldingLite, "ticker" | "assetClass" | "sector">, config: PlanConfig): string {
  const ids = new Set(config.groups.map((g) => g.id));
  const explicit = config.assign[h.ticker];
  if (explicit && ids.has(explicit)) return explicit;
  const pick = (id: string) => (ids.has(id) ? id : config.groups[config.groups.length - 1].id);
  if (h.assetClass === "CASH") return pick("cash");
  if (CORE_ETFS.has(h.ticker) || ((h.assetClass === "ETF" || h.assetClass === "FUND") && h.sector === "Diversified")) return pick("core");
  if (AI_INFRA.has(h.ticker)) return pick("ai");
  if (BIG_TECH.has(h.ticker)) return pick("bigtech");
  return pick("other");
}

export interface GroupState {
  id: string;
  name: string;
  blurb: string;
  target: number;
  value: number;
  weight: number;
  members: { ticker: string; name: string; value: number }[];
}

export function groupState(holdings: HoldingLite[], config: PlanConfig): GroupState[] {
  const total = holdings.reduce((a, h) => a + h.value, 0) || 1;
  return config.groups.map((g) => {
    const members = holdings.filter((h) => classify(h, config) === g.id).map((h) => ({ ticker: h.ticker, name: h.name, value: h.value }));
    const value = members.reduce((a, m) => a + m.value, 0);
    return { id: g.id, name: g.name, blurb: g.blurb, target: g.target, value, weight: value / total, members: members.sort((a, b) => b.value - a.value) };
  });
}

/**
 * Split `budget` across groups: fill the shortfall to each group's target
 * (measured after the new money arrives), proportionally to the shortfalls.
 * If the budget is more than enough to fill every shortfall, the rest follows
 * the targets. Amounts below `minOrder` are folded into the largest allocation.
 */
export function allocate(values: Record<string, number>, targets: Record<string, number>, budget: number, minOrder = 0): Record<string, number> {
  const ids = Object.keys(targets);
  const out: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
  if (budget <= 0) return out;
  const total = ids.reduce((a, id) => a + (values[id] ?? 0), 0);
  const after = total + budget;
  const gaps = ids.map((id) => Math.max(0, targets[id] * after - (values[id] ?? 0)));
  const gapSum = gaps.reduce((a, b) => a + b, 0);
  if (gapSum <= 1e-9) ids.forEach((id) => (out[id] = budget * targets[id]));
  else if (gapSum >= budget) ids.forEach((id, i) => (out[id] = (budget * gaps[i]) / gapSum));
  else {
    const rest = budget - gapSum;
    ids.forEach((id, i) => (out[id] = gaps[i] + rest * targets[id]));
  }
  // Fold amounts too small to place into the biggest one.
  if (minOrder > 0) {
    const small = ids.filter((id) => out[id] > 0 && out[id] < minOrder);
    const big = ids.reduce((a, b) => (out[b] > out[a] ? b : a), ids[0]);
    for (const id of small)
      if (id !== big) {
        out[big] += out[id];
        out[id] = 0;
      }
  }
  return out;
}

export interface BuyLine {
  groupId: string;
  groupName: string;
  amount: number;
  ticker: string | null; // null = keep as cash / pick something
  tickerName: string | null;
  approxShares: number | null;
  price: number | null;
  why: string;
}

export interface PlanResult {
  budget: number;
  investedThisMonth: number;
  remaining: number;
  groups: (GroupState & { alloc: number; paused: boolean; afterWeight: number })[];
  buys: BuyLine[];
  paused: { name: string; weight: number; target: number }[];
  projection: { month: number; weights: Record<string, number> }[];
  monthsToTarget: number | null;
  headline: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function computePlan(input: {
  holdings: HoldingLite[];
  config: PlanConfig;
  budget: number;
  investedThisMonth: number;
  minOrder: number;
  quotes: Record<string, { price: number; fx: number; name: string }>;
}): PlanResult {
  const { holdings, config, budget, minOrder } = input;
  const remaining = Math.max(0, Math.round((budget - input.investedThisMonth) * 100) / 100);
  const state = groupState(holdings, config);
  const targets = Object.fromEntries(config.groups.map((g) => [g.id, g.target]));
  const values = Object.fromEntries(state.map((g) => [g.id, g.value]));
  const alloc = allocate(values, targets, remaining, minOrder);
  // Whole dollars that still add up to the remaining budget.
  const ids = Object.keys(alloc);
  let rounded = Object.fromEntries(ids.map((id) => [id, Math.floor(alloc[id])]));
  let diff = Math.round(remaining) - ids.reduce((a, id) => a + rounded[id], 0);
  for (const id of [...ids].sort((a, b) => (alloc[b] % 1) - (alloc[a] % 1))) {
    if (diff <= 0) break;
    if (alloc[id] > 0) (rounded[id] += 1), diff--;
  }
  if (remaining === 0) rounded = Object.fromEntries(ids.map((id) => [id, 0]));
  const total = holdings.reduce((a, h) => a + h.value, 0);
  const after = total + remaining;

  const groups = state.map((g) => ({
    ...g,
    alloc: rounded[g.id] ?? 0,
    paused: g.weight > g.target + 0.005,
    afterWeight: after ? (g.value + (rounded[g.id] ?? 0)) / after : 0,
  }));

  const buys: BuyLine[] = [];
  for (const g of groups) {
    if (!g.alloc) continue;
    const def = config.groups.find((x) => x.id === g.id)!;
    let ticker: string | null = null;
    let tickerName: string | null = null;
    if (def.buyTicker && def.buyTicker !== "CASH") {
      ticker = def.buyTicker.toUpperCase();
      tickerName = input.quotes[ticker]?.name ?? g.members.find((m) => m.ticker === ticker)?.name ?? null;
    } else if (!def.buyTicker && g.members.length) {
      // Top up the group's smallest holding (brings the group closer to equal weights).
      const smallest = [...g.members].sort((a, b) => a.value - b.value)[0];
      ticker = smallest.ticker;
      tickerName = smallest.name;
    }
    const q = ticker ? input.quotes[ticker] : undefined;
    const priceBase = q ? q.price * q.fx : null;
    buys.push({
      groupId: g.id,
      groupName: g.name,
      amount: g.alloc,
      ticker,
      tickerName,
      price: q?.price ?? null,
      approxShares: priceBase ? g.alloc / priceBase : null,
      why:
        g.weight < g.target
          ? `${g.name} is ${pct(g.weight)} of your portfolio vs a ${pct(g.target)} target.`
          : `On target — this keeps it in proportion as the portfolio grows.`,
    });
  }

  const paused = groups.filter((g) => g.paused).map((g) => ({ name: g.name, weight: g.weight, target: g.target }));

  // Projection: same budget every month, prices assumed flat.
  const projection: PlanResult["projection"] = [];
  const v = { ...values };
  let monthsToTarget: number | null = null;
  const within = (w: Record<string, number>) => config.groups.every((g) => w[g.id] <= g.target + 0.02 && w[g.id] >= g.target - 0.03);
  for (let mth = 0; mth <= 48; mth++) {
    const tot = Object.values(v).reduce((a, b) => a + b, 0) || 1;
    const w = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x / tot]));
    projection.push({ month: mth, weights: w });
    if (monthsToTarget === null && within(w)) monthsToTarget = mth;
    if (budget <= 0) break;
    const a = allocate(v, targets, budget, 0);
    for (const k of Object.keys(a)) v[k] += a[k];
  }

  const named = buys.filter((b) => b.ticker).map((b) => `${fmt(b.amount)} into ${b.ticker}`);
  const cashLine = buys.find((b) => !b.ticker && b.groupId === "cash");
  const overNames = groups.filter((g) => g.weight > g.target + 0.02).map((g) => g.name);
  const headline =
    remaining <= 0
      ? `This month's ${fmt(budget)} is fully invested — nice. Your next plan starts on the 1st.`
      : buys.length
        ? `This month: ${[...named, ...(cashLine ? [`keep ${fmt(cashLine.amount)} as cash`] : [])].join(", ")}.${overNames.length ? ` Pause new money into ${joinAnd(overNames)} — already over target.` : ""}`
        : `Your mix is on target — split new money by your targets.`;

  return { budget, investedThisMonth: input.investedThisMonth, remaining, groups, buys, paused, projection, monthsToTarget, headline };
}

function fmt(v: number) {
  return `$${Math.round(v).toLocaleString("en-US")}`;
}

function joinAnd(xs: string[]) {
  return xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}
