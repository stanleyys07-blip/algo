import type { Derived, Financials, MetricKey } from "@/lib/types";

export function formatMoney(value: number): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  for (const [size, name] of [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"]] as const) {
    // Compare after rounding, so 999.96 million reads as $1.0 billion.
    if (Number((abs / size).toFixed(1)) >= 1) return `${sign}$${(abs / size).toFixed(1)} ${name}`;
  }
  return `${sign}$${abs.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

export const formatShares = (value: number) => formatMoney(value).replace("$", "");
export const formatPercent = (value: number) => `${(value * 100).toFixed(1)}%`;
export const formatChange = (value: number) =>
  Math.abs(value) < 0.0005 ? "unchanged" : `${value > 0 ? "up" : "down"} ${formatPercent(Math.abs(value))}`;

const LABELS: Record<MetricKey, string> = {
  revenue: "Revenue (all sales)",
  operatingIncome: "Operating income",
  netIncome: "Net income (profit)",
  operatingCashFlow: "Operating cash flow",
  capex: "Capital spending",
  cash: "Cash",
  shortTermInvestments: "Short-term investments",
  totalDebt: "Total debt",
  dilutedShares: "Average diluted shares",
};

export interface FactEntry {
  label: string;
  display: string;
}

/** Every number Claude may mention, already formatted, keyed by placeholder name. */
export function buildFactSheet(f: Financials | null, d: Derived | null): Record<string, FactEntry> {
  const sheet: Record<string, FactEntry> = {};
  if (!f || !d) return sheet;
  const add = (key: string, label: string, value: number | null | undefined, format: (v: number) => string) => {
    if (value !== null && value !== undefined) sheet[key] = { label, display: format(value) };
  };
  for (const key of Object.keys(LABELS) as MetricKey[]) {
    const format = key === "dilutedShares" ? formatShares : formatMoney;
    add(`${key}.latest`, `${LABELS[key]}, latest year`, f[key].latest?.value, format);
    add(`${key}.prior`, `${LABELS[key]}, prior year`, f[key].prior?.value, format);
    add(`${key}.change`, `${LABELS[key]}, change from prior year`, d.growth[key], formatChange);
  }
  for (const year of ["latest", "prior"] as const) {
    add(`freeCashFlow.${year}`, `Free cash flow, ${year} year`, d.freeCashFlow[year], formatMoney);
    add(`operatingMargin.${year}`, `Operating margin, ${year} year`, d.operatingMargin[year], formatPercent);
    add(`liquidCash.${year}`, `Cash plus short-term investments, ${year} year`, d.liquidCash[year], formatMoney);
    add(`netDebt.${year}`, `Debt minus cash (negative means more cash than debt), ${year} year`, d.netDebt[year], formatMoney);
  }
  add("freeCashFlow.change", "Free cash flow, change from prior year", d.growth.freeCashFlow, formatChange);
  return sheet;
}
