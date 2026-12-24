import { describe, expect, it } from "vitest";
import { buildFactSheet, formatChange, formatMoney, formatPercent } from "@/lib/metrics/format";
import { derive, growthRate, scoreDebt, type ScoreInput } from "@/lib/metrics/metrics";
import type { XbrlFact } from "@/lib/types";
import { parseFinancials } from "@/lib/xbrl/parse";

describe("growthRate", () => {
  it("computes growth and decline", () => {
    expect(growthRate(110, 100)).toBeCloseTo(0.1);
    expect(growthRate(75, 100)).toBeCloseTo(-0.25);
    expect(growthRate(-50, 100)).toBeCloseTo(-1.5);
    expect(growthRate(0, 100)).toBe(-1);
  });
  it("refuses percentages that would mislead", () => {
    expect(growthRate(100, 0)).toBeNull();
    expect(growthRate(100, -50)).toBeNull();
    expect(growthRate(null, 100)).toBeNull();
    expect(growthRate(100, null)).toBeNull();
  });
});

const year = (tag: string, value: number, y = 2025): XbrlFact => ({ tag, unit: "USD", start: `${y}-01-01`, end: `${y}-12-31`, value });

describe("derive", () => {
  it("computes free cash flow, margin and net debt", () => {
    const f = parseFinancials(
      [
        year("Revenues", 200),
        year("OperatingIncomeLoss", 50),
        year("NetCashProvidedByUsedInOperatingActivities", 60),
        year("PaymentsToAcquirePropertyPlantAndEquipment", 25),
        { tag: "CashAndCashEquivalentsAtCarryingValue", unit: "USD", end: "2025-12-31", value: 30 },
        { tag: "LongTermDebt", unit: "USD", end: "2025-12-31", value: 100 },
      ],
      "2025-12-31",
    );
    const d = derive(f);
    expect(d.freeCashFlow).toEqual({ latest: 35, prior: null });
    expect(d.operatingMargin.latest).toBe(0.25);
    expect(d.netDebt.latest).toBe(70);
    const sheet = buildFactSheet(f, d);
    expect(sheet["operatingMargin.latest"].display).toBe("25.0%");
    expect(sheet["revenue.prior"]).toBeUndefined();
  });
  it("does not guess free cash flow when capital spending is missing", () => {
    const d = derive(parseFinancials([year("NetCashProvidedByUsedInOperatingActivities", 60)], "2025-12-31"));
    expect(d.freeCashFlow.latest).toBeNull();
  });
});

describe("scoreDebt", () => {
  const base: ScoreInput = { isFinancialCompany: false, debt: 100, liquidCash: 0, operatingCashFlow: 100, freeCashFlow: 50 };
  const level = (change: Partial<ScoreInput>) => scoreDebt({ ...base, ...change }).level;

  it.each<[string, Partial<ScoreInput>, string]>([
    ["more cash than debt", { liquidCash: 150 }, "Low"],
    ["just under 2.5 years", { debt: 249 }, "Low"],
    ["exactly 2.5 years", { debt: 250 }, "Moderate"],
    ["exactly 5 years", { debt: 500 }, "Moderate"],
    ["just over 5 years", { debt: 501 }, "High"],
    ["11 months of cash", { debt: 0, liquidCash: 11, freeCashFlow: -12 }, "High"],
    ["exactly 12 months of cash", { debt: 0, liquidCash: 12, freeCashFlow: -12 }, "Moderate"],
    ["exactly 24 months of cash", { debt: 0, liquidCash: 24, freeCashFlow: -12 }, "Moderate"],
    ["25 months of cash", { debt: 0, liquidCash: 25, freeCashFlow: -12 }, "Low"],
    ["25 months of cash, but most of it owed (Rivian's shape)", { debt: 44, liquidCash: 61, operatingCashFlow: -8, freeCashFlow: -25 }, "Moderate"],
    ["net debt and no operating cash", { operatingCashFlow: 0, freeCashFlow: null }, "High"],
    ["no debt, no cash flow", { debt: 0, operatingCashFlow: 0, freeCashFlow: 0 }, "Low"],
    ["missing debt", { debt: null }, "Not scored"],
    ["missing cash", { liquidCash: null }, "Not scored"],
    ["a bank", { isFinancialCompany: true }, "Not scored"],
  ])("%s", (_, change, expected) => expect(level(change)).toBe(expected));
});

describe("formatting", () => {
  it("rounds money sensibly at the edges", () => {
    expect(formatMoney(478_834_000_000)).toBe("$478.8 billion");
    expect(formatMoney(999_960_000)).toBe("$1.0 billion");
    expect(formatMoney(-1_500_000)).toBe("-$1.5 million");
    expect(formatMoney(0)).toBe("$0");
    expect(formatMoney(1_200_000_000_000)).toBe("$1.2 trillion");
  });
  it("describes changes in words", () => {
    expect(formatChange(0.1506)).toBe("up 15.1%");
    expect(formatChange(-0.02)).toBe("down 2.0%");
    expect(formatChange(0.0001)).toBe("unchanged");
    expect(formatPercent(0.3301)).toBe("33.0%");
  });
});
