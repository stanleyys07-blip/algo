// Example internship pipeline. Every entry is labelled as an example: firms'
// real programmes, dates and pay vary year to year — check official careers sites.

const DAY = 86_400_000;
const NOTE = "Example entry — replace with your real application and verify dates on the firm's careers site.";

export interface ExampleInternship {
  track: "INTERNSHIP";
  university: string;
  program: string;
  division: string;
  country: string;
  city: string;
  intake: string;
  stage: string;
  priority: string;
  deadline: Date;
  compensation: number | null;
  tuitionCurrency: string;
  referral: string | null;
  notes: string;
  checklist: { category: string; label: string; detail?: string; status: string; dueDate?: Date }[];
}

export function sampleInternships(now: Date): ExampleInternship[] {
  const at = (days: number, hour = 23) => {
    const d = new Date(now.getTime() + days * DAY);
    d.setHours(hour, 59, 0, 0);
    return d;
  };
  const base = { track: "INTERNSHIP" as const, country: "United Kingdom", city: "London", tuitionCurrency: "GBP", notes: NOTE };
  return [
    {
      ...base,
      university: "Goldman Sachs",
      program: "Summer Analyst 2027",
      division: "Investment Banking",
      intake: "Summer 2027",
      stage: "ONLINE_TEST",
      priority: "REACH",
      deadline: at(-12),
      compensation: 5_000,
      referral: "Met analyst at campus event",
      checklist: [
        { category: "DOCUMENT", label: "CV (1 page, tailored)", status: "DONE" },
        { category: "DOCUMENT", label: "Motivation answers", status: "DONE" },
        { category: "TEST", label: "Online assessment", detail: "Numerical + situational judgement", status: "IN_PROGRESS", dueDate: at(3) },
        { category: "TEST", label: "Video interview (HireVue)", status: "TODO", dueDate: at(10) },
        { category: "OTHER", label: "Thank-you note to contact", status: "TODO", dueDate: at(2) },
      ],
    },
    {
      ...base,
      university: "J.P. Morgan",
      program: "Markets Summer Analyst 2027",
      division: "Markets / Sales & Trading",
      intake: "Summer 2027",
      stage: "INTERVIEW",
      priority: "TARGET",
      deadline: at(-30),
      compensation: 4_800,
      referral: null,
      checklist: [
        { category: "DOCUMENT", label: "CV (1 page, tailored)", status: "DONE" },
        { category: "TEST", label: "Online tests", status: "DONE" },
        { category: "OTHER", label: "Superday prep", detail: "Market pitch + brainteasers", status: "IN_PROGRESS", dueDate: at(6, 9) },
      ],
    },
    {
      ...base,
      university: "BlackRock",
      program: "Summer Internship 2027",
      division: "Asset Management",
      intake: "Summer 2027",
      stage: "RESEARCHING",
      priority: "TARGET",
      deadline: at(18),
      compensation: 4_200,
      referral: null,
      checklist: [
        { category: "DOCUMENT", label: "CV (1 page, tailored)", status: "IN_PROGRESS", dueDate: at(10) },
        { category: "DOCUMENT", label: "Cover letter / motivation answers", status: "TODO", dueDate: at(14) },
        { category: "OTHER", label: "Networking / referral", detail: "Reach out to 2 alumni on LinkedIn", status: "TODO", dueDate: at(5) },
      ],
    },
    {
      ...base,
      university: "Rothschild & Co",
      program: "Global Advisory Spring Week",
      division: "Investment Banking",
      intake: "Spring 2027",
      stage: "APPLIED",
      priority: "SAFETY",
      deadline: at(-3),
      compensation: null,
      referral: null,
      checklist: [
        { category: "DOCUMENT", label: "CV (1 page, tailored)", status: "DONE" },
        { category: "TEST", label: "Online tests", status: "TODO" },
      ],
    },
    {
      ...base,
      university: "Morgan Stanley",
      program: "Investment Banking Summer Analyst 2027",
      division: "Investment Banking",
      intake: "Summer 2027",
      stage: "REJECTED",
      priority: "REACH",
      deadline: at(-40),
      compensation: 5_000,
      referral: null,
      checklist: [{ category: "OTHER", label: "Ask for feedback", status: "TODO" }],
    },
  ];
}
