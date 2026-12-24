import type { DebtScore, Derived, Financials, Pair, Year } from "@/lib/types";

/** Null when a percentage would mislead: missing values, or a prior year at or below zero. */
export function growthRate(latest: number | null, prior: number | null): number | null {
  if (latest === null || prior === null || prior <= 0) return null;
  return (latest - prior) / prior;
}

const YEARS: Year[] = ["latest", "prior"];
const perYear = (compute: (year: Year) => number | null): Pair<number> => ({
  latest: compute(YEARS[0]),
  prior: compute(YEARS[1]),
});

export function derive(f: Financials): Derived {
  const get = (key: keyof Financials, year: Year) => f[key][year]?.value ?? null;

  const freeCashFlow = perYear((y) => {
    const ocf = get("operatingCashFlow", y);
    const capex = get("capex", y);
    return ocf === null || capex === null ? null : ocf - capex;
  });
  const operatingMargin = perYear((y) => {
    const income = get("operatingIncome", y);
    const revenue = get("revenue", y);
    return income === null || revenue === null || revenue <= 0 ? null : income / revenue;
  });
  const liquidCash = perYear((y) => {
    const cash = get("cash", y);
    return cash === null ? null : cash + (get("shortTermInvestments", y) ?? 0);
  });
  const netDebt = perYear((y) => {
    const debt = get("totalDebt", y);
    return debt === null || liquidCash[y] === null ? null : debt - liquidCash[y];
  });

  const growth: Derived["growth"] = { freeCashFlow: growthRate(freeCashFlow.latest, freeCashFlow.prior) };
  for (const key of Object.keys(f) as (keyof Financials)[]) {
    growth[key] = growthRate(get(key, "latest"), get(key, "prior"));
  }
  return { freeCashFlow, operatingMargin, liquidCash, netDebt, growth };
}

export interface ScoreInput {
  isFinancialCompany: boolean;
  debt: number | null;
  liquidCash: number | null;
  operatingCashFlow: number | null;
  freeCashFlow: number | null;
}

/** Editorial cut-offs, documented in PLAN.md. First matching rule wins. */
export function scoreDebt(i: ScoreInput): DebtScore {
  if (i.isFinancialCompany) {
    return { level: "Not scored", rule: "Banks and insurers run on borrowed money by design, so this test would mislead." };
  }
  if (i.debt === null || i.liquidCash === null || i.operatingCashFlow === null) {
    return { level: "Not scored", rule: "We could not find a tagged figure for debt, cash or operating cash flow." };
  }
  const netDebt = i.debt - i.liquidCash;
  const burning = i.freeCashFlow !== null && i.freeCashFlow < 0;
  const monthsOfCash = burning ? (i.liquidCash / -i.freeCashFlow!) * 12 : Infinity;

  if (monthsOfCash < 12) return { level: "High", rule: "It is spending more than it brings in, and its cash covers less than 12 months of that." };
  if (netDebt > 0 && i.operatingCashFlow <= 0) return { level: "High", rule: "It owes more than its cash, and day-to-day operations are not bringing cash in." };
  if (netDebt > 5 * i.operatingCashFlow && netDebt > 0) return { level: "High", rule: "Debt left after using all its cash is more than 5 years of operating cash flow." };
  if (monthsOfCash <= 24) return { level: "Moderate", rule: "It is spending more than it brings in, and its cash covers 12 to 24 months of that." };
  // Cash cannot both repay the debt and fund the losses, so count what is left after the debt.
  if (burning && (-netDebt / -i.freeCashFlow!) * 12 <= 24) {
    return { level: "Moderate", rule: "It is spending more than it brings in. If it repaid its debt, the cash left would cover 24 months of that or less." };
  }
  if (netDebt > 0 && netDebt >= 2.5 * i.operatingCashFlow) return { level: "Moderate", rule: "Debt left after using all its cash is 2.5 to 5 years of operating cash flow." };
  if (netDebt <= 0) return { level: "Low", rule: "Its cash is enough to cover all its debt." };
  return { level: "Low", rule: "Debt left after using all its cash is less than 2.5 years of operating cash flow." };
}
