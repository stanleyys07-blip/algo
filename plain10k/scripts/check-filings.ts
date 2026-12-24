/**
 * Runs everything except Claude on real filings, to spot parsing problems for free:
 *   npm run check-filings -- AAPL COST MSFT
 */
import { diffPassages } from "../src/lib/filing/diff";
import { parseFilingHtml } from "../src/lib/filing/html";
import { revenueSplit } from "../src/lib/filing/revenue-split";
import { buildPassages, SECTION_TITLES } from "../src/lib/filing/sections";
import { buildFactSheet, formatPercent } from "../src/lib/metrics/format";
import { derive, scoreDebt } from "../src/lib/metrics/metrics";
import { secFetch } from "../src/lib/sec/client";
import { cleanTicker, findFilings } from "../src/lib/sec/filings";
import { UserError, type MetricKey, type Passage } from "../src/lib/types";
import { factsFromCompanyFacts, isFinancialCompany, parseFinancials } from "../src/lib/xbrl/parse";

const summary = (passages: Passage[]) =>
  Object.keys(SECTION_TITLES)
    .map((section) => {
      const own = passages.filter((p) => p.section === section);
      return `${section}: ${own.length} paragraphs, ${Math.round(own.reduce((n, p) => n + p.text.length, 0) / 1000)}k characters`;
    })
    .join(" | ");

async function check(input: string) {
  const { company, latest, prior } = await findFilings(cleanTicker(input));
  const parsed = parseFilingHtml(await secFetch(latest.url));
  const passages = buildPassages(parsed.blocks, "latest");
  const priorPassages = prior ? buildPassages(parseFilingHtml(await secFetch(prior.url)).blocks, "prior") : [];
  const json = await secFetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${company.cik}.json`, 86_400_000, `facts|${company.cik}|${latest.accession}`);
  const facts = factsFromCompanyFacts(JSON.parse(json), latest.accession);
  const financials = parseFinancials(facts, latest.periodEnd);
  const derived = derive(financials);

  console.log(`\n=== ${company.ticker} ${company.name}, year ended ${latest.periodEnd}\n${latest.url}`);
  console.log(`Latest  ${summary(passages)}\nPrior   ${summary(priorPassages)}`);
  for (const { label, display } of Object.values(buildFactSheet(financials, derived))) console.log(`  ${label}: ${display}`);

  // The same figures reach us by two routes, so any difference points to a parsing bug.
  const own = parseFinancials(parsed.facts, latest.periodEnd);
  const differ = (Object.keys(financials) as MetricKey[]).filter((key) => financials[key].latest?.value !== own[key].latest?.value);
  console.log(`SEC data vs. tags in the filing: ${differ.length ? `DIFFER on ${differ.join(", ")}` : "match"}`);

  const score = scoreDebt({
    isFinancialCompany: isFinancialCompany(company.sic, facts),
    debt: financials.totalDebt.latest?.value ?? null,
    liquidCash: derived.liquidCash.latest,
    operatingCashFlow: financials.operatingCashFlow.latest?.value ?? null,
    freeCashFlow: derived.freeCashFlow.latest,
  });
  console.log(`Debt: ${score.level}. ${score.rule}`);
  const revenue = financials.revenue.latest?.value;
  const split = revenue ? revenueSplit(parsed.facts, revenue, latest.periodEnd) : null;
  console.log(`Revenue split: ${split?.map((p) => `${p.label} ${formatPercent(p.share)}`).join(", ") ?? "none that adds up"}`);
  const { candidates, total } = diffPassages(passages, priorPassages);
  console.log(`Changed paragraphs: ${total}`);
  for (const c of candidates.slice(0, 5)) console.log(`  ${c.kind}: ${(c.latest ?? c.prior)!.text.slice(0, 160)}`);
}

async function main() {
  for (const ticker of process.argv.slice(2)) {
    try {
      await check(ticker);
    } catch (error) {
      if (!(error instanceof UserError)) throw error;
      console.log(`\n=== ${ticker}: ${error.message}`);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
