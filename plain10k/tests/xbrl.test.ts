import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { XbrlFact } from "@/lib/types";
import { factsFromCompanyFacts, inferPeriodEnd, isAnnual, isFinancialCompany, parseFinancials } from "@/lib/xbrl/parse";

const load = (ticker: string, accession: string) =>
  factsFromCompanyFacts(JSON.parse(readFileSync(`tests/fixtures/${ticker}-companyfacts.json`, "utf8")), accession);

const flow = (tag: string, start: string, end: string, value: number): XbrlFact => ({ tag, unit: "USD", start, end, value });
const balance = (tag: string, value: number, end = "2025-12-31"): XbrlFact => ({ tag, unit: "USD", end, value });

describe("real SEC data", () => {
  it("reads Apple's latest 10-K", () => {
    const f = parseFinancials(load("AAPL", "0000320193-26-000026"), "2026-09-26");
    expect(f.revenue.latest?.value).toBe(478_834_000_000);
    expect(f.revenue.prior?.value).toBe(416_161_000_000);
    expect(f.netIncome.latest?.value).toBe(132_175_000_000);
    expect(f.operatingCashFlow.latest?.value).toBe(145_097_000_000);
    expect(f.capex.latest?.value).toBe(9_041_000_000);
    expect(f.shortTermInvestments.latest?.value).toBe(20_417_000_000);
    // Current + long-term notes + commercial paper, without also adding the reported total.
    expect(f.totalDebt.latest?.value).toBe(9_906_000_000 + 68_208_000_000 + 1_997_000_000);
    expect(f.totalDebt.prior?.value).toBe(12_350_000_000 + 78_328_000_000 + 7_979_000_000);
    expect(f.dilutedShares.latest?.value).toBe(14_720_306_000);
  });

  it("reads Costco, which has 52/53-week years and no long-term debt total", () => {
    const f = parseFinancials(load("COST", "0000909832-26-000093"), "2026-08-30");
    expect(f.revenue.latest?.value).toBe(303_154_000_000);
    expect(f.revenue.prior?.value).toBe(275_235_000_000);
    expect(f.totalDebt.latest?.value).toBe(2_248_000_000 + 3_914_000_000);
    expect(f.cash.prior?.value).toBe(14_161_000_000);
  });

  it("ignores values from other filings", () => {
    expect(load("AAPL", "0000000000-00-000000")).toEqual([]);
  });
});

describe("parseFinancials", () => {
  it("accepts 52- and 53-week years but not quarters or part years", () => {
    expect(isAnnual(flow("X", "2024-09-02", "2025-08-31", 1))).toBe(true); // 52 weeks
    expect(isAnnual(flow("X", "2022-08-29", "2023-09-03", 1))).toBe(true); // 53 weeks
    expect(isAnnual(flow("X", "2025-10-01", "2025-12-31", 1))).toBe(false);
    expect(isAnnual(flow("X", "2025-04-01", "2025-12-31", 1))).toBe(false);
  });

  it("does not mistake the fourth quarter for the year", () => {
    const f = parseFinancials([flow("Revenues", "2025-10-01", "2025-12-31", 30), flow("Revenues", "2025-01-01", "2025-12-31", 100)], "2025-12-31");
    expect(f.revenue.latest?.value).toBe(100);
  });

  it("falls back to the next tag, and keeps one tag for both years", () => {
    const f = parseFinancials(
      [
        flow("SalesRevenueNet", "2025-01-01", "2025-12-31", 100),
        flow("Revenues", "2024-01-01", "2024-12-31", 90),
      ],
      "2025-12-31",
    );
    expect(f.revenue.latest?.value).toBe(100);
    expect(f.revenue.prior).toBeNull();
  });

  it("skips segment values and other currencies", () => {
    const f = parseFinancials(
      [
        { ...flow("Revenues", "2025-01-01", "2025-12-31", 40), dims: { "srt:ProductOrServiceAxis": "x:A" } },
        { ...flow("Revenues", "2025-01-01", "2025-12-31", 70), unit: "EUR" },
      ],
      "2025-12-31",
    );
    expect(f.revenue.latest).toBeNull();
  });

  it("treats missing as null, not zero, and keeps a reported zero", () => {
    expect(parseFinancials([], "2025-12-31").totalDebt.latest).toBeNull();
    expect(parseFinancials([balance("LongTermDebt", 0)], "2025-12-31").totalDebt.latest?.value).toBe(0);
  });

  it("does not count short-term debt twice when DebtCurrent is reported", () => {
    const f = parseFinancials(
      [balance("DebtCurrent", 10), balance("LongTermDebtCurrent", 6), balance("CommercialPaper", 4), balance("LongTermDebtNoncurrent", 50)],
      "2025-12-31",
    );
    expect(f.totalDebt.latest?.value).toBe(60);
  });

  it("infers the year end from annual figures", () => {
    expect(inferPeriodEnd([flow("NetIncomeLoss", "2024-01-01", "2024-12-31", 1), flow("NetIncomeLoss", "2025-01-01", "2025-12-31", 1), balance("Cash", 1, "2026-02-01")])).toBe("2025-12-31");
    expect(inferPeriodEnd([])).toBeNull();
  });

  it("recognises banks and insurers by industry code or by deposits", () => {
    expect(isFinancialCompany("6021", [])).toBe(true);
    expect(isFinancialCompany("6798", [])).toBe(false);
    expect(isFinancialCompany(null, [balance("Deposits", 5)])).toBe(true);
    expect(isFinancialCompany("3571", [])).toBe(false);
  });
});
