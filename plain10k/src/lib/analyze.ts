import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { readCache, writeCache } from "@/lib/cache";
import { diffPassages } from "@/lib/filing/diff";
import { parseFilingHtml, type ParsedFiling } from "@/lib/filing/html";
import { parseFilingPdf } from "@/lib/filing/pdf";
import { revenueSplit } from "@/lib/filing/revenue-split";
import { buildPassages } from "@/lib/filing/sections";
import { askChecked, explainFailure } from "@/lib/llm/client";
import { findingsTask, overviewTask, PROMPT_VERSION, renderPassages } from "@/lib/llm/prompts";
import { FindingsSchema, OverviewSchema, type Findings, type Overview } from "@/lib/llm/schema";
import { checkFindings, checkOverview, makeChecker } from "@/lib/llm/validate";
import { buildFactSheet } from "@/lib/metrics/format";
import { derive, scoreDebt } from "@/lib/metrics/metrics";
import { secFetch } from "@/lib/sec/client";
import { cleanTicker, findFilings } from "@/lib/sec/filings";
import { UserError, type FilingRef, type HealthCard, type Written, type XbrlFact } from "@/lib/types";
import { factsFromCompanyFacts, inferPeriodEnd, isFinancialCompany, parseFinancials } from "@/lib/xbrl/parse";

export type Progress = (message: string) => void;

interface Inputs {
  id: string;
  company: string;
  ticker: string | null;
  sic: string | null;
  latest: { ref: FilingRef; parsed: ParsedFiling };
  prior: { ref: FilingRef; parsed: ParsedFiling } | null;
  facts: XbrlFact[];
  periodEnd: string | null;
}

const DAY = 86_400_000;
const EXAMPLES = ["AAPL", "COST"];

export async function loadExample(ticker: string): Promise<HealthCard | null> {
  if (!EXAMPLES.includes(ticker)) return null;
  try {
    return JSON.parse(await readFile(path.join(process.cwd(), "data", "examples", `${ticker}.json`), "utf8")) as HealthCard;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

// Two tabs, or a double render, share one run instead of paying for two.
const running = new Map<string, Promise<HealthCard>>();

export function analyzeTicker(input: string, progress: Progress): Promise<HealthCard> {
  const ticker = cleanTicker(input);
  const current = running.get(ticker);
  if (current) {
    progress("Already reading this filing. Hang on…");
    return current;
  }
  const run = analyze(ticker, progress).finally(() => running.delete(ticker));
  running.set(ticker, run);
  return run;
}

async function analyze(ticker: string, progress: Progress): Promise<HealthCard> {
  progress("Finding the latest annual reports…");
  const { company, latest, prior } = await findFilings(ticker);
  const id = `${ticker}-${latest.accession}`;
  const cached = await readCard(id);
  if (cached) return cached;

  progress(prior ? "Downloading this year's and last year's filings…" : "Downloading the filing…");
  const [latestHtml, priorHtml, factsJson] = await Promise.all([
    secFetch(latest.url),
    prior ? secFetch(prior.url) : null,
    // The accession is part of the cache key, so a new filing always fetches fresh numbers.
    secFetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${company.cik}.json`, DAY, `facts|${company.cik}|${latest.accession}`).catch((error) => {
      if (error instanceof UserError) return null;
      throw error;
    }),
  ]);
  const parsed = parseFilingHtml(latestHtml);
  const reported = factsJson ? factsFromCompanyFacts(JSON.parse(factsJson), latest.accession) : [];
  const ref = (f: typeof latest): FilingRef => ({ periodEnd: f.periodEnd, filedOn: f.filedOn, url: f.url });
  return buildCard(
    {
      id,
      company: parsed.companyName ?? company.name,
      ticker,
      sic: company.sic,
      latest: { ref: ref(latest), parsed },
      prior: prior && priorHtml ? { ref: ref(prior), parsed: parseFilingHtml(priorHtml) } : null,
      // companyfacts can lag a brand-new filing by a while; the filing's own tags fill the gap.
      facts: reported.length ? reported : parsed.facts,
      periodEnd: latest.periodEnd,
    },
    progress,
  );
}

export interface UploadedFile {
  name: string;
  data: Uint8Array;
}

export async function analyzeUpload(latest: UploadedFile, prior: UploadedFile | null, progress: Progress): Promise<HealthCard> {
  const hash = createHash("sha256").update(latest.data).update("|").update(prior?.data ?? "").digest("hex").slice(0, 16);
  const id = `upload-${hash}`;
  const cached = await readCard(id);
  if (cached) return cached;
  progress("Reading your file…");
  return buildCard(await readUpload(id, latest, prior), progress);
}

export async function readUpload(id: string, latest: UploadedFile, prior: UploadedFile | null): Promise<Inputs> {
  const read = async (file: UploadedFile): Promise<ParsedFiling> => {
    if (Buffer.from(file.data.subarray(0, 5)).toString() === "%PDF-") {
      return { blocks: await parseFilingPdf(file.data), facts: [], companyName: null, form: null };
    }
    const text = new TextDecoder().decode(file.data);
    if (!/<(html|body|div|p)\b/i.test(text)) throw new UserError(`${file.name} is not an HTML page or a PDF.`);
    return parseFilingHtml(text);
  };
  const parsedLatest = await read(latest);
  const parsedPrior = prior && (await read(prior));
  const end = inferPeriodEnd(parsedLatest.facts);
  const priorEnd = parsedPrior && inferPeriodEnd(parsedPrior.facts);
  if (end && priorEnd && priorEnd >= end) throw new UserError("Those two filings look swapped. Put the newer one first.");
  return {
    id,
      company: parsedLatest.companyName ?? latest.name.replace(/\.\w+$/, ""),
      ticker: null,
      sic: null,
      latest: { ref: { periodEnd: end, filedOn: null, url: null }, parsed: parsedLatest },
      prior: parsedPrior ? { ref: { periodEnd: priorEnd, filedOn: null, url: null }, parsed: parsedPrior } : null,
      facts: parsedLatest.facts,
      periodEnd: end,
  };
}

const cardKey = (id: string) => `card|${id}|${PROMPT_VERSION}|${process.env.ANTHROPIC_MODEL ?? ""}`;

async function readCard(id: string): Promise<HealthCard | null> {
  const text = await readCache(cardKey(id));
  return text ? (JSON.parse(text) as HealthCard) : null;
}

/** Everything code can work out alone, plus the reading material and tasks for the written parts. */
export function prepareCard(input: Inputs, progress: Progress) {
  progress("Checking the numbers…");
  const financials = input.periodEnd && input.facts.length ? parseFinancials(input.facts, input.periodEnd) : null;
  const derived = financials && derive(financials);
  const financialCompany = isFinancialCompany(input.sic, input.facts);
  const debtScore = scoreDebt({
    isFinancialCompany: financialCompany,
    debt: financials?.totalDebt.latest?.value ?? null,
    liquidCash: derived?.liquidCash.latest ?? null,
    operatingCashFlow: financials?.operatingCashFlow.latest?.value ?? null,
    freeCashFlow: derived?.freeCashFlow.latest ?? null,
  });
  const revenue = financials?.revenue.latest;

  progress("Comparing this year's wording with last year's…");
  const latestPassages = buildPassages(input.latest.parsed.blocks, "latest");
  if (!latestPassages.some((p) => p.section === "1") || !latestPassages.some((p) => p.section === "1A" || p.section === "7")) {
    throw new UserError("We could not find the usual 10-K sections in this filing, so we would rather not guess. Is it a full annual report?");
  }
  const priorPassages = input.prior ? buildPassages(input.prior.parsed.blocks, "prior") : [];
  const diff = priorPassages.length ? diffPassages(latestPassages, priorPassages) : null;

  const facts = buildFactSheet(financials, derived);
  // Banks: customers' money flows through these figures, so Claude never sees them.
  const misleading = /^(freeCashFlow|operatingCashFlow|capex|netDebt|totalDebt|liquidCash|cash|shortTermInvestments)\./;
  if (financialCompany) for (const key of Object.keys(facts)) if (misleading.test(key)) delete facts[key];
  const checker = makeChecker({
    company: input.company,
    facts,
    ordered: [...latestPassages, ...priorPassages],
    urls: { latest: input.latest.ref.url, prior: input.prior?.ref.url ?? null },
  });
  const forOverview = renderPassages(latestPassages.filter((p) => p.section === "1" || p.section === "7"));
  const forFindings = renderPassages(latestPassages.filter((p) => ["1A", "3", "8"].includes(p.section)));
  const candidates = diff?.candidates ?? [];
  const revenueParts = revenue ? revenueSplit(input.latest.parsed.facts, revenue.value, revenue.sources[0].end) : null;
  const card: Omit<HealthCard, "business" | "cash" | "debt" | "redFlags" | "changes"> = {
    id: input.id,
    company: input.company,
    ticker: input.ticker,
    createdAt: new Date().toISOString(),
    filings: { latest: input.latest.ref, prior: input.prior?.ref ?? null },
    isFinancialCompany: financialCompany,
    financials,
    derived,
    debtScore,
    revenueParts,
    paragraphsChanged: diff?.total ?? null,
  };
  return {
    card,
    overview: { filing: forOverview, task: overviewTask(input.company, facts, debtScore), check: (o: Overview) => checkOverview(o, checker) },
    findings: {
      filing: forFindings,
      task: findingsTask(input.company, facts, candidates, input.prior !== null),
      check: (f: Findings) => checkFindings(f, checker, candidates),
    },
  };
}

async function buildCard(input: Inputs, progress: Progress): Promise<HealthCard> {
  const prepared = prepareCard(input, progress);
  progress("Writing the plain-English version. This is the slow part…");
  const [overview, findings] = await Promise.allSettled([
    askChecked(OverviewSchema, prepared.overview.filing, prepared.overview.task, prepared.overview.check),
    askChecked(FindingsSchema, prepared.findings.filing, prepared.findings.task, prepared.findings.check),
  ]);
  for (const result of [overview, findings]) if (result.status === "rejected") console.error("Claude request failed:", result.reason);

  /** Takes the attempt with the most verified material for this section. */
  const choose = <A, T>(result: PromiseSettledResult<{ data: A }[]>, get: (data: A) => T | null, size: (value: T) => number): Written<T> => {
    if (result.status === "rejected") return { ok: false, error: explainFailure(result.reason) };
    const options = result.value.map((a) => get(a.data)).filter((v) => v !== null);
    if (!options.length) return { ok: false, error: "The explanation did not pass our source checks, so we left it out." };
    return { ok: true, data: options.reduce((best, next) => (size(next) > size(best) ? next : best)) };
  };
  const card: HealthCard = {
    ...prepared.card,
    business: choose(overview, (o) => (o.bullets.length ? { bullets: o.bullets, analogy: o.analogy } : null), (b) => b.bullets.length + (b.analogy ? 0.5 : 0)),
    cash: choose(overview, (o) => o.cash, (c) => c.citations.length),
    debt: choose(overview, (o) => o.debt, (c) => c.citations.length),
    redFlags: choose(findings, (f) => (f.redFlags.length ? f.redFlags : null), (r) => r.length),
    changes: choose(findings, (f) => f.changes, (c) => c.length),
  };
  // Incomplete cards are not cached, so a retry can fill them in.
  if ([card.business, card.cash, card.debt, card.redFlags, card.changes].every((part) => part.ok)) {
    await writeCache(cardKey(input.id), JSON.stringify(card));
  }
  return card;
}
