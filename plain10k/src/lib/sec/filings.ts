import { UserError } from "@/lib/types";
import { secFetch } from "./client";

const DAY = 86_400_000;

export interface Filing {
  accession: string;
  periodEnd: string;
  filedOn: string;
  url: string;
}

export interface Company {
  cik: string; // ten digits
  ticker: string;
  name: string;
  sic: string | null;
}

interface FilingColumns {
  form: string[];
  accessionNumber: string[];
  reportDate: string[];
  filingDate: string[];
  primaryDocument: string[];
}

export function cleanTicker(input: string): string {
  const ticker = input.trim().toUpperCase().replace(".", "-");
  if (!/^[A-Z][A-Z0-9-]{0,9}$/.test(ticker)) throw new UserError("That does not look like a stock ticker. Try something like AAPL or COST.");
  return ticker;
}

/** Keeps original 10-Ks only: amendments (10-K/A) often contain just a few pages. */
export function annualReports(columns: FilingColumns, cik: string): Filing[] {
  const out: Filing[] = [];
  columns.form.forEach((form, i) => {
    if (form !== "10-K" || !columns.primaryDocument[i]) return;
    const accession = columns.accessionNumber[i];
    out.push({
      accession,
      periodEnd: columns.reportDate[i],
      filedOn: columns.filingDate[i],
      url: `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replaceAll("-", "")}/${columns.primaryDocument[i]}`,
    });
  });
  return out;
}

export async function findFilings(ticker: string): Promise<{ company: Company; latest: Filing; prior: Filing | null }> {
  const list = JSON.parse(await secFetch("https://www.sec.gov/files/company_tickers.json", DAY)) as Record<
    string,
    { cik_str: number; ticker: string; title: string }
  >;
  const match = Object.values(list).find((c) => c.ticker.toUpperCase() === ticker);
  if (!match) throw new UserError(`We could not find ${ticker} in the SEC's list of US-listed companies. Check the spelling?`);

  const cik = String(match.cik_str).padStart(10, "0");
  const index = JSON.parse(await secFetch(`https://data.sec.gov/submissions/CIK${cik}.json`, DAY)) as {
    name: string;
    sic?: string;
    filings: { recent: FilingColumns; files: { name: string }[] };
  };

  const reports = annualReports(index.filings.recent, cik);
  // Companies that file constantly push older 10-Ks onto extra index pages.
  for (const page of index.filings.files) {
    if (reports.length >= 2) break;
    reports.push(...annualReports(JSON.parse(await secFetch(`https://data.sec.gov/submissions/${page.name}`, DAY)), cik));
  }
  if (reports.length === 0) {
    const foreign = index.filings.recent.form.some((f) => f === "20-F" || f === "40-F");
    throw new UserError(
      foreign
        ? `${match.title} is a foreign company that files a different annual report (20-F or 40-F). Plain10K only reads 10-Ks for now.`
        : `${match.title} has not filed a 10-K annual report that we can read.`,
    );
  }
  reports.sort((a, b) => b.periodEnd.localeCompare(a.periodEnd));
  return { company: { cik, ticker, name: match.title, sic: index.sic ?? null }, latest: reports[0], prior: reports[1] ?? null };
}
