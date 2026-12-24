import type { Figure, Financials, Pair, XbrlFact } from "@/lib/types";
import { BALANCE_TAGS, DEBT_TAGS, FINANCIAL_COMPANY_TAGS, FLOW_TAGS } from "./tags";

const DAY = 86_400_000;
const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

/** Annual means 350-380 days, which covers 52- and 53-week years. */
export function isAnnual(fact: XbrlFact): boolean {
  if (!fact.start) return false;
  const length = days(fact.start, fact.end);
  return length >= 350 && length <= 380;
}

interface CompanyFacts {
  facts?: Record<string, Record<string, { units: Record<string, { start?: string; end: string; val: number; accn: string }[]> }>>;
}

/** Flattens companyfacts to the values reported in one specific filing. */
export function factsFromCompanyFacts(json: CompanyFacts, accession: string): XbrlFact[] {
  const out: XbrlFact[] = [];
  for (const [tag, concept] of Object.entries(json.facts?.["us-gaap"] ?? {})) {
    for (const [unit, rows] of Object.entries(concept.units)) {
      for (const row of rows) {
        if (row.accn === accession && Number.isFinite(row.val)) {
          out.push({ tag, unit, start: row.start, end: row.end, value: row.val });
        }
      }
    }
  }
  return out;
}

/** The latest fiscal year end, for uploads where the SEC index is not available. */
export function inferPeriodEnd(facts: XbrlFact[]): string | null {
  const flowTags = new Set<string>([...FLOW_TAGS.netIncome, ...FLOW_TAGS.operatingCashFlow, ...FLOW_TAGS.revenue]);
  const ends = facts.filter((f) => !f.dims && isAnnual(f) && flowTags.has(f.tag)).map((f) => f.end);
  return ends.sort().at(-1) ?? null;
}

type Kind = "flow" | "balance";

/** Matches on dates only. The SEC's `fy` label describes the filing, not the period. */
function find(facts: XbrlFact[], tag: string, kind: Kind, end: string): XbrlFact | null {
  const near = facts.filter(
    (f) =>
      f.tag === tag &&
      !f.dims &&
      (f.unit === "USD" || f.unit === "shares") &&
      (kind === "flow" ? isAnnual(f) : !f.start) &&
      Math.abs(days(f.end, end)) <= 10,
  );
  near.sort((a, b) => Math.abs(days(a.end, end)) - Math.abs(days(b.end, end)));
  return near[0] ?? null;
}

const figure = (...facts: XbrlFact[]): Figure => ({
  value: facts.reduce((sum, f) => sum + f.value, 0),
  sources: facts.map(({ tag, value, start, end }) => ({ tag, value, start, end })),
});

function pick(facts: XbrlFact[], tags: string[], kind: Kind, ends: Pair<string>): Pair<Figure> {
  for (const tag of tags) {
    const latest = ends.latest && find(facts, tag, kind, ends.latest);
    if (!latest) continue;
    // Same tag for both years: comparing two different definitions would invent a change.
    const prior = ends.prior && find(facts, tag, kind, ends.prior);
    return { latest: figure(latest), prior: prior ? figure(prior) : null };
  }
  return { latest: null, prior: null };
}

function totalDebt(facts: XbrlFact[], end: string | null): Figure | null {
  if (!end) return null;
  const first = (tags: string[]) => {
    for (const tag of tags) {
      const hit = find(facts, tag, "balance", end);
      if (hit) return hit;
    }
    return null;
  };
  const allCurrent = first(DEBT_TAGS.allCurrent);
  const current = first(DEBT_TAGS.longTermCurrent);
  const noncurrent = first(DEBT_TAGS.longTermNoncurrent);
  const total = first(DEBT_TAGS.longTermTotal);
  const shortTerm = first(DEBT_TAGS.shortTerm);
  const present = (...list: (XbrlFact | null)[]) => list.filter((f): f is XbrlFact => f !== null);

  // DebtCurrent already contains short-term borrowings and the current part of long-term debt.
  if (allCurrent && noncurrent) return figure(allCurrent, noncurrent);
  if (current && noncurrent) return figure(...present(current, noncurrent, shortTerm));
  if (total) return figure(...present(total, shortTerm));
  const parts = present(noncurrent, allCurrent ?? current, allCurrent ? null : shortTerm);
  return parts.length ? figure(...parts) : null;
}

export function parseFinancials(facts: XbrlFact[], periodEnd: string): Financials {
  const priorEnd = new Date(Date.parse(periodEnd) - 365 * DAY).toISOString().slice(0, 10);
  const ends = { latest: periodEnd, prior: priorEnd };
  const flow = (key: keyof typeof FLOW_TAGS) => pick(facts, FLOW_TAGS[key], "flow", ends);
  const balance = (key: keyof typeof BALANCE_TAGS) => pick(facts, BALANCE_TAGS[key], "balance", ends);
  return {
    revenue: flow("revenue"),
    operatingIncome: flow("operatingIncome"),
    netIncome: flow("netIncome"),
    operatingCashFlow: flow("operatingCashFlow"),
    capex: flow("capex"),
    dilutedShares: flow("dilutedShares"),
    cash: balance("cash"),
    shortTermInvestments: balance("shortTermInvestments"),
    totalDebt: { latest: totalDebt(facts, ends.latest), prior: totalDebt(facts, ends.prior) },
  };
}

/** SIC 6000-6499 covers banks, lenders, brokers and insurers. */
export function isFinancialCompany(sic: string | null, facts: XbrlFact[]): boolean {
  const code = Number(sic);
  if (code >= 6000 && code < 6500) return true;
  return facts.some((f) => FINANCIAL_COMPANY_TAGS.includes(f.tag));
}
