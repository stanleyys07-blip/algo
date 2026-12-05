// Shared domain types. Prisma stores categorical fields as strings (SQLite);
// these unions are the source of truth for what those strings may contain.

export const ASSET_CLASSES = ["EQUITY", "ETF", "FUND", "BOND", "CRYPTO", "CASH", "COMMODITY"] as const;
export type AssetClass = (typeof ASSET_CLASSES)[number];

export const SECTORS = [
  "Technology",
  "Communication Services",
  "Consumer Discretionary",
  "Consumer Staples",
  "Energy",
  "Financials",
  "Health Care",
  "Industrials",
  "Materials",
  "Real Estate",
  "Utilities",
  "Diversified",
  "Fixed Income",
  "Digital Assets",
  "Commodities",
  "Cash",
] as const;
export type Sector = (typeof SECTORS)[number];

export const GEOGRAPHIES = ["US", "UK", "Europe", "Japan", "Asia Pacific", "Emerging Markets", "Global"] as const;
export const CURRENCIES = ["USD", "GBP", "EUR", "JPY", "CHF", "MYR", "SGD", "HKD"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const TRADE_SIDES = ["BUY", "SELL"] as const;
export type TradeSide = (typeof TRADE_SIDES)[number];

export const ASSESSMENT_TYPES = ["QUIZ", "MIDTERM", "EXAM", "COURSEWORK", "DISSERTATION", "PRESENTATION"] as const;
export const ASSESSMENT_TYPE_LABEL: Record<AssessmentTypeKey, string> = {
  QUIZ: "Quiz",
  MIDTERM: "Mid term",
  EXAM: "Exam",
  COURSEWORK: "Coursework",
  DISSERTATION: "Dissertation",
  PRESENTATION: "Presentation",
};
type AssessmentTypeKey = (typeof ASSESSMENT_TYPES)[number];
export type AssessmentType = (typeof ASSESSMENT_TYPES)[number];

export const TRACKS = ["MASTERS", "INTERNSHIP"] as const;
export type Track = (typeof TRACKS)[number];

/** Master's pipeline. */
export const STAGES = ["RESEARCHING", "DRAFTING_SOP", "REFEREES_PENDING", "SUBMITTED", "INTERVIEW", "OFFER"] as const;
/** Internship pipeline (spring weeks, summer analyst, off-cycle). */
export const INTERNSHIP_STAGES = ["RESEARCHING", "APPLIED", "ONLINE_TEST", "INTERVIEW", "ASSESSMENT_CENTRE", "OFFER", "REJECTED"] as const;
export type Stage = (typeof STAGES)[number] | (typeof INTERNSHIP_STAGES)[number];
export const ALL_STAGES = [...new Set<string>([...STAGES, ...INTERNSHIP_STAGES])] as Stage[];
export const STAGE_LABEL: Record<Stage, string> = {
  RESEARCHING: "Researching",
  DRAFTING_SOP: "Drafting SOP",
  REFEREES_PENDING: "Referees Pending",
  SUBMITTED: "Submitted",
  INTERVIEW: "Interview",
  OFFER: "Offer",
  APPLIED: "Applied",
  ONLINE_TEST: "Online Tests",
  ASSESSMENT_CENTRE: "Assessment Centre",
  REJECTED: "Rejected",
};
export const stagesFor = (track: string): readonly Stage[] => (track === "INTERNSHIP" ? INTERNSHIP_STAGES : STAGES);

export const DIVISIONS = [
  "Investment Banking",
  "Markets / Sales & Trading",
  "Asset Management",
  "Private Equity",
  "Equity Research",
  "Wealth Management",
  "Consulting",
  "Corporate Finance",
  "Quant / Tech",
  "Other",
] as const;

export const PRIORITIES = ["REACH", "TARGET", "SAFETY"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const SCHOLARSHIP_STATUSES = ["NONE", "ELIGIBLE", "APPLIED", "AWARDED", "DECLINED"] as const;
export const CHECKLIST_CATEGORIES = ["DOCUMENT", "TEST", "REFEREE", "SCHOLARSHIP", "OTHER"] as const;
export type ChecklistCategory = (typeof CHECKLIST_CATEGORIES)[number];
export const CHECKLIST_STATUSES = ["TODO", "IN_PROGRESS", "DONE"] as const;
export type ChecklistStatus = (typeof CHECKLIST_STATUSES)[number];

export const PILLARS = ["PORTFOLIO", "ACADEMICS", "APPLICATIONS", "PERSONAL"] as const;
export type Pillar = (typeof PILLARS)[number];

export type Severity = "critical" | "high" | "medium" | "low" | "info";
