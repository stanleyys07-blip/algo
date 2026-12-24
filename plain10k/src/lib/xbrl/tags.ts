import type { MetricKey } from "@/lib/types";

/** Companies tag the same line differently. First tag with a value for the latest year wins. */
export const FLOW_TAGS = {
  revenue: [
    "Revenues",
    "RevenueFromContractWithCustomerExcludingAssessedTax",
    "RevenueFromContractWithCustomerIncludingAssessedTax",
    "RevenuesNetOfInterestExpense",
    "SalesRevenueNet",
  ],
  operatingIncome: ["OperatingIncomeLoss"],
  netIncome: ["NetIncomeLoss", "ProfitLoss", "NetIncomeLossAvailableToCommonStockholdersBasic"],
  operatingCashFlow: [
    "NetCashProvidedByUsedInOperatingActivities",
    "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations",
  ],
  capex: [
    "PaymentsToAcquirePropertyPlantAndEquipment",
    "PaymentsToAcquireProductiveAssets",
    "PaymentsForCapitalImprovements",
    "PaymentsToAcquireOtherPropertyPlantAndEquipment",
  ],
  dilutedShares: ["WeightedAverageNumberOfDilutedSharesOutstanding", "WeightedAverageNumberOfShareOutstandingBasicAndDiluted"],
} satisfies Partial<Record<MetricKey, string[]>>;

export const BALANCE_TAGS = {
  cash: ["CashAndCashEquivalentsAtCarryingValue", "Cash", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"],
  shortTermInvestments: [
    "ShortTermInvestments",
    "MarketableSecuritiesCurrent",
    "AvailableForSaleSecuritiesDebtSecuritiesCurrent",
    "DebtSecuritiesAvailableForSaleExcludingAccruedInterestCurrent",
  ],
} satisfies Partial<Record<MetricKey, string[]>>;

export const DEBT_TAGS = {
  allCurrent: ["DebtCurrent"],
  longTermCurrent: ["LongTermDebtCurrent", "LongTermDebtAndCapitalLeaseObligationsCurrent"],
  longTermNoncurrent: [
    "LongTermDebtNoncurrent",
    "LongTermDebtAndCapitalLeaseObligations",
    "ConvertibleLongTermNotesPayable",
    "ConvertibleDebtNoncurrent",
    "SeniorLongTermNotes",
  ],
  longTermTotal: ["LongTermDebt"],
  shortTerm: ["ShortTermBorrowings", "CommercialPaper"],
};

/** Their presence means deposits or premiums are part of the business. */
export const FINANCIAL_COMPANY_TAGS = ["Deposits", "InterestExpenseDeposits", "PremiumsEarnedNet"];
