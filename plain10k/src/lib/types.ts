export type Year = "latest" | "prior";

/** One tagged number, from companyfacts or from the tags inside a filing. */
export interface XbrlFact {
  tag: string; // without the "us-gaap:" prefix
  unit: string;
  start?: string; // absent for balances measured on one day
  end: string;
  value: number;
  dims?: Record<string, string>; // axis -> member; absent for company totals
}

export interface FigureSource {
  tag: string;
  value: number;
  start?: string;
  end: string;
}

/** A number we show, with the reported values it came from. */
export interface Figure {
  value: number;
  sources: FigureSource[];
}

export type MetricKey =
  | "revenue"
  | "operatingIncome"
  | "netIncome"
  | "operatingCashFlow"
  | "capex"
  | "cash"
  | "shortTermInvestments"
  | "totalDebt"
  | "dilutedShares";

export type Pair<T> = Record<Year, T | null>;
export type Financials = Record<MetricKey, Pair<Figure>>;

export interface Derived {
  freeCashFlow: Pair<number>;
  operatingMargin: Pair<number>;
  /** Cash plus short-term investments. */
  liquidCash: Pair<number>;
  netDebt: Pair<number>;
  /** Fractional growth, or null when a percentage would mislead. */
  growth: Partial<Record<MetricKey | "freeCashFlow", number | null>>;
}

export type RiskLevel = "Low" | "Moderate" | "High" | "Not scored";
export interface DebtScore {
  level: RiskLevel;
  rule: string;
}

export interface RevenuePart {
  label: string;
  value: number;
  share: number;
}

export type SectionKey = "1" | "1A" | "3" | "7" | "8";

export interface Passage {
  id: string;
  year: Year;
  section: SectionKey;
  text: string;
}

export interface Citation {
  passageId: string;
  year: Year;
  section: string;
  quote: string;
  /** Surrounding paragraphs, so the drawer can show the quote in context. */
  before: string | null;
  paragraph: string;
  after: string | null;
  url: string | null;
}

export interface CitedText {
  text: string;
  citations: Citation[];
}

export interface RedFlag extends CitedText {
  title: string;
}

export interface Change {
  kind: "added" | "removed" | "reworded";
  title: string;
  whyItMatters: string;
  latest: Citation | null;
  prior: Citation | null;
}

/** A part of the card written by Claude: present, or honestly missing. */
export type Written<T> = { ok: true; data: T } | { ok: false; error: string };

export interface FilingRef {
  periodEnd: string | null;
  filedOn: string | null;
  url: string | null;
}

export interface HealthCard {
  id: string;
  company: string;
  ticker: string | null;
  createdAt: string;
  filings: { latest: FilingRef; prior: FilingRef | null };
  isFinancialCompany: boolean;
  financials: Financials | null;
  derived: Derived | null;
  debtScore: DebtScore;
  revenueParts: RevenuePart[] | null;
  paragraphsChanged: number | null;
  business: Written<{ bullets: CitedText[]; analogy: string }>;
  cash: Written<CitedText>;
  debt: Written<CitedText>;
  redFlags: Written<RedFlag[]>;
  changes: Written<Change[]>;
}

export type StreamEvent =
  | { type: "progress"; message: string }
  | { type: "card"; card: HealthCard }
  | { type: "error"; message: string };

/** An error whose message is written for the reader. */
export class UserError extends Error {}
