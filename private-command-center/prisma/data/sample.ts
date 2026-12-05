// Fictitious demo dataset — used when prisma/data/personal.json is absent.
// Everything here is illustrative: positions, marks and application details are
// examples, and programme deadlines must be checked against official sites.

import { sampleInternships } from "../../src/lib/applications/examples";
import type { Dataset } from "../../src/lib/backup";

const DAY = 86_400_000;

export function buildSample(now: Date): Dataset {
  const at = (days: number, hour = 9) => {
    const d = new Date(now.getTime() + days * DAY);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };

  return {
    version: 1,
    settings: {
      ownerName: "Principal",
      baseCurrency: "USD",
      secondaryCurrency: "GBP",
      benchmark: "VT",
      riskFreeRate: 0.0425,
      targetMark: 70,
      currentSession: "2026/27",
      yearWeights: JSON.stringify({ "2025/26": 0.4, "2026/27": 0.6 }),
      degreeTitle: "BSc Economics",
      institution: "University",
    },
    holdings: [
      { ticker: "VT", name: "Vanguard Total World Stock ETF", assetClass: "ETF", sector: "Diversified", geography: "Global", currency: "USD", quantity: 42, avgCost: 118.2 },
      { ticker: "QQQ", name: "Invesco QQQ Trust", assetClass: "ETF", sector: "Technology", geography: "US", currency: "USD", quantity: 6, avgCost: 482.5 },
      { ticker: "AAPL", name: "Apple Inc.", assetClass: "EQUITY", sector: "Technology", geography: "US", currency: "USD", quantity: 9, avgCost: 201.3 },
      { ticker: "MSFT", name: "Microsoft Corp.", assetClass: "EQUITY", sector: "Technology", geography: "US", currency: "USD", quantity: 5, avgCost: 405.1 },
      { ticker: "NVDA", name: "NVIDIA Corp.", assetClass: "EQUITY", sector: "Technology", geography: "US", currency: "USD", quantity: 18, avgCost: 121.4 },
      { ticker: "JPM", name: "JPMorgan Chase & Co.", assetClass: "EQUITY", sector: "Financials", geography: "US", currency: "USD", quantity: 6, avgCost: 214.0 },
      { ticker: "LLY", name: "Eli Lilly & Co.", assetClass: "EQUITY", sector: "Health Care", geography: "US", currency: "USD", quantity: 2, avgCost: 760.0 },
      { ticker: "AZN.L", name: "AstraZeneca plc", assetClass: "EQUITY", sector: "Health Care", geography: "UK", currency: "GBP", quantity: 8, avgCost: 108.4 },
      { ticker: "VWRL.L", name: "Vanguard FTSE All-World UCITS ETF", assetClass: "ETF", sector: "Diversified", geography: "Global", currency: "GBP", quantity: 20, avgCost: 104.6 },
      { ticker: "IEF", name: "iShares 7-10 Year Treasury Bond ETF", assetClass: "BOND", sector: "Fixed Income", geography: "US", currency: "USD", quantity: 15, avgCost: 95.8 },
      { ticker: "GLD", name: "SPDR Gold Shares", assetClass: "COMMODITY", sector: "Commodities", geography: "Global", currency: "USD", quantity: 4, avgCost: 231.0 },
      { ticker: "BTC-USD", name: "Bitcoin", assetClass: "CRYPTO", sector: "Digital Assets", geography: "Global", currency: "USD", quantity: 0.021, avgCost: 71200 },
      { ticker: "CASH-USD", name: "USD Cash", assetClass: "CASH", sector: "Cash", geography: "US", currency: "USD", quantity: 1450, avgCost: 1 },
      { ticker: "CASH-GBP", name: "GBP Cash", assetClass: "CASH", sector: "Cash", geography: "UK", currency: "GBP", quantity: 600, avgCost: 1 },
    ],
    trades: [
      { ticker: "VT", side: "BUY", quantity: 42, price: 118.2, currency: "USD", tradedAt: at(-300) },
      { ticker: "QQQ", side: "BUY", quantity: 6, price: 482.5, currency: "USD", tradedAt: at(-260) },
      { ticker: "AAPL", side: "BUY", quantity: 9, price: 201.3, currency: "USD", tradedAt: at(-240) },
      { ticker: "MSFT", side: "BUY", quantity: 5, price: 405.1, currency: "USD", tradedAt: at(-220) },
      { ticker: "NVDA", side: "BUY", quantity: 24, price: 121.4, currency: "USD", tradedAt: at(-200) },
      { ticker: "NVDA", side: "SELL", quantity: 6, price: 171.9, currency: "USD", realizedPnl: 303.0, tradedAt: at(-60) },
      { ticker: "JPM", side: "BUY", quantity: 6, price: 214.0, currency: "USD", tradedAt: at(-150) },
      { ticker: "LLY", side: "BUY", quantity: 2, price: 760.0, currency: "USD", tradedAt: at(-120) },
      { ticker: "IEF", side: "BUY", quantity: 15, price: 95.8, currency: "USD", tradedAt: at(-90) },
      { ticker: "GLD", side: "BUY", quantity: 4, price: 231.0, currency: "USD", tradedAt: at(-80) },
      { ticker: "BTC-USD", side: "BUY", quantity: 0.021, price: 71200, currency: "USD", tradedAt: at(-45) },
    ],
    modules: [
      {
        code: "EC201", title: "Intermediate Microeconomics", session: "2025/26", term: "Full Year", credits: 30,
        assessments: [
          { title: "Problem sets", type: "COURSEWORK", weight: 20, mark: 74 },
          { title: "Summer exam", type: "EXAM", weight: 80, mark: 69 },
        ],
      },
      {
        code: "EC202", title: "Intermediate Macroeconomics", session: "2025/26", term: "Full Year", credits: 30,
        assessments: [
          { title: "Essay", type: "COURSEWORK", weight: 30, mark: 66 },
          { title: "Summer exam", type: "EXAM", weight: 70, mark: 71 },
        ],
      },
      {
        code: "EC220", title: "Introduction to Econometrics", session: "2025/26", term: "Full Year", credits: 30,
        assessments: [
          { title: "Mid term", type: "MIDTERM", weight: 25, mark: 78 },
          { title: "Summer exam", type: "EXAM", weight: 75, mark: 72 },
        ],
      },
      {
        code: "EC310", title: "Advanced Econometrics", session: "2026/27", term: "Autumn", credits: 15,
        assessments: [
          { title: "Quiz 1", type: "QUIZ", weight: 10, mark: 88, dueDate: at(-38) },
          { title: "Mid term", type: "MIDTERM", weight: 20, mark: 74, dueDate: at(-25) },
          { title: "January exam", type: "EXAM", weight: 70, mark: null, dueDate: at(40), dueLabel: "January exam period" },
        ],
      },
      {
        code: "EC315", title: "Corporate Finance", session: "2026/27", term: "Autumn", credits: 15,
        assessments: [
          { title: "Valuation case", type: "COURSEWORK", weight: 40, mark: 71, dueDate: at(-12) },
          { title: "January exam", type: "EXAM", weight: 60, mark: null, dueDate: at(43), dueLabel: "January exam period" },
        ],
      },
      {
        code: "EC330", title: "International Macroeconomics", session: "2026/27", term: "Spring", credits: 15,
        assessments: [
          { title: "Policy brief", type: "COURSEWORK", weight: 30, mark: null, dueDate: at(70) },
          { title: "Summer exam", type: "EXAM", weight: 70, mark: null, dueDate: at(170) },
        ],
      },
      {
        code: "EC399", title: "Dissertation", session: "2026/27", term: "Full Year", credits: 30,
        assessments: [
          { title: "Proposal", type: "COURSEWORK", weight: 10, mark: 76, dueDate: at(-30) },
          { title: "Final dissertation", type: "DISSERTATION", weight: 90, mark: null, dueDate: at(150) },
        ],
      },
    ],
    applications: [
      ...sampleApplications(now),
      ...sampleInternships(now).map((a) => ({
        ...a,
        deadline: a.deadline.toISOString(),
        checklist: a.checklist.map((c) => ({ ...c, dueDate: c.dueDate?.toISOString() ?? null })),
      })),
    ],
    focusTasks: sampleFocus(now),
  };
}

/** Example Master's pipeline. Also reused for personal datasets until real programmes are entered. */
export function sampleApplications(now: Date): Dataset["applications"] {
  const at = (days: number, hour = 12) => {
    const d = new Date(now.getTime() + days * DAY);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const note = "Example entry — replace with your real programme and verify all dates on the official admissions site.";
  const docs = (sopStatus: string, sopDetail: string, d: number) => [
    { category: "DOCUMENT", label: "Personal statement / SOP", detail: sopDetail, status: sopStatus, dueDate: at(d - 5) },
    { category: "DOCUMENT", label: "CV", detail: "1 page, finance format", status: "DONE" },
    { category: "DOCUMENT", label: "Transcripts", detail: "Interim transcript requested", status: "IN_PROGRESS", dueDate: at(d - 7) },
  ];
  return [
    {
      university: "London School of Economics", program: "MSc Finance and Economics", country: "United Kingdom", city: "London", intake: "Sep 2027",
      stage: "REFEREES_PENDING", priority: "REACH", deadline: at(6, 17), scholarshipName: "Graduate Support Scheme", scholarshipDeadline: at(6, 17), scholarshipStatus: "ELIGIBLE",
      tuition: 44_000, tuitionCurrency: "GBP", notes: note,
      checklist: [
        ...docs("IN_PROGRESS", "v3 — tighten quant motivation", 6),
        { category: "TEST", label: "GRE", detail: "Q167 V160 — sent", status: "DONE" },
        { category: "REFEREE", label: "Referee 1", detail: "Econometrics lecturer — submitted", status: "DONE" },
        { category: "REFEREE", label: "Referee 2", detail: "Personal tutor — reminder due", status: "IN_PROGRESS", dueDate: at(3) },
      ],
    },
    {
      university: "University of Oxford", program: "MSc Financial Economics", country: "United Kingdom", city: "Oxford", intake: "Sep 2027",
      stage: "DRAFTING_SOP", priority: "REACH", deadline: at(33, 12), scholarshipName: "Clarendon Fund (auto-considered)", scholarshipDeadline: at(33, 12), scholarshipStatus: "ELIGIBLE",
      tuition: 59_000, tuitionCurrency: "GBP", notes: note,
      checklist: [
        ...docs("IN_PROGRESS", "v1 — outline done", 33),
        { category: "TEST", label: "GMAT / GRE", detail: "Reuse GRE", status: "DONE" },
        { category: "REFEREE", label: "Referee 1", detail: "Ask in office hours", status: "TODO", dueDate: at(5) },
        { category: "REFEREE", label: "Referee 2", status: "TODO", dueDate: at(10) },
        { category: "SCHOLARSHIP", label: "Departmental scholarship essay", status: "TODO", dueDate: at(28) },
      ],
    },
    {
      university: "Imperial College London", program: "MSc Investment & Wealth Management", country: "United Kingdom", city: "London", intake: "Sep 2027",
      stage: "SUBMITTED", priority: "TARGET", deadline: at(-4, 12), scholarshipStatus: "APPLIED", scholarshipName: "Business School Excellence", tuition: 42_500, tuitionCurrency: "GBP", notes: note,
      checklist: [
        { category: "DOCUMENT", label: "Personal statement / SOP", detail: "Final v5", status: "DONE" },
        { category: "DOCUMENT", label: "CV", status: "DONE" },
        { category: "DOCUMENT", label: "Transcripts", status: "DONE" },
        { category: "REFEREE", label: "Referee 1", status: "DONE" },
        { category: "REFEREE", label: "Referee 2", status: "DONE" },
        { category: "OTHER", label: "Video interview prep", detail: "Markets & motivation questions", status: "TODO", dueDate: at(9) },
      ],
    },
    {
      university: "University of Cambridge", program: "MPhil Finance & Economics", country: "United Kingdom", city: "Cambridge", intake: "Oct 2027",
      stage: "RESEARCHING", priority: "REACH", deadline: at(58, 12), scholarshipName: "Cambridge Trust", scholarshipDeadline: at(25, 12), scholarshipStatus: "NONE",
      tuition: 46_000, tuitionCurrency: "GBP", notes: note,
      checklist: [
        ...docs("TODO", "Not started", 58),
        { category: "TEST", label: "IELTS", detail: "Check waiver eligibility", status: "TODO", dueDate: at(14) },
        { category: "REFEREE", label: "Referee 1", status: "TODO" },
        { category: "REFEREE", label: "Referee 2", status: "TODO" },
      ],
    },
    {
      university: "University College London", program: "MSc Economics", country: "United Kingdom", city: "London", intake: "Sep 2027",
      stage: "INTERVIEW", priority: "TARGET", deadline: at(-20, 12), scholarshipStatus: "NONE", tuition: 38_000, tuitionCurrency: "GBP", notes: note,
      checklist: [
        { category: "DOCUMENT", label: "Personal statement / SOP", status: "DONE" },
        { category: "OTHER", label: "Interview", detail: "Panel — technical micro/econometrics", status: "IN_PROGRESS", dueDate: at(4, 14) },
      ],
    },
    {
      university: "Bocconi University", program: "MSc Finance", country: "Italy", city: "Milan", intake: "Sep 2027",
      stage: "OFFER", priority: "SAFETY", deadline: at(-45, 12), scholarshipName: "Merit award", scholarshipStatus: "AWARDED", tuition: 16_000, tuitionCurrency: "EUR", notes: note,
      checklist: [
        { category: "OTHER", label: "Accept offer & pay deposit", detail: "Hold until Oxford/LSE decisions", status: "TODO", dueDate: at(40) },
      ],
    },
  ];
}

export function sampleFocus(now: Date): NonNullable<Dataset["focusTasks"]> {
  const today = new Date(now);
  today.setHours(8, 0, 0, 0);
  const t = today.toISOString();
  return [
    { title: "Econometrics: past paper, IV & panel data (2h)", pillar: "ACADEMICS", forDate: t },
    { title: "Chase Referee 2 for LSE", pillar: "APPLICATIONS", forDate: t },
    { title: "Read IC memo — decide on concentration cap", pillar: "PORTFOLIO", forDate: t },
    { title: "SOP: rewrite opening paragraph", pillar: "APPLICATIONS", forDate: t, done: true },
    { title: "Gym + 20 min walk", pillar: "PERSONAL", forDate: t },
  ];
}
