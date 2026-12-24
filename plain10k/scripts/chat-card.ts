/**
 * Builds a card with the explanations written in a Claude chat instead of through the API.
 *   npm run chat-card -- prepare <latest.htm|pdf> [prior.htm|pdf]
 *   npm run chat-card -- finish
 * See .claude/skills/plain10k/SKILL.md for the steps in between.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { prepareCard, readUpload, type UploadedFile } from "../src/lib/analyze";
import { SYSTEM } from "../src/lib/llm/prompts";
import { FindingsSchema, OverviewSchema } from "../src/lib/llm/schema";
import { UserError, type HealthCard } from "../src/lib/types";
import { renderStandalone } from "./render-card";

const WORK = path.resolve(".cache/chat");
const file = (name: string) => path.join(WORK, name);

async function prepared(latest: string, prior: string | null) {
  const load = async (from: string): Promise<UploadedFile> => ({ name: path.basename(from), data: new Uint8Array(await readFile(from)) });
  return prepareCard(await readUpload("chat", await load(latest), prior ? await load(prior) : null), () => {});
}

async function prepare(latest?: string, prior?: string) {
  if (!latest) throw new UserError("Give the path of a 10-K file.");
  const paths = { latest: path.resolve(latest), prior: prior ? path.resolve(prior) : null };
  const work = await prepared(paths.latest, paths.prior);
  await rm(WORK, { recursive: true, force: true }); // never mix answers from another company
  await mkdir(WORK, { recursive: true });
  await writeFile(file("input.json"), JSON.stringify(paths));
  for (const [name, part, schema] of [["overview", work.overview, OverviewSchema], ["findings", work.findings, FindingsSchema]] as const) {
    await writeFile(file(`${name}.md`), `${SYSTEM}\n\n${part.filing}\n\n${part.task}\n\nAnswer as JSON matching this schema:\n${JSON.stringify(z.toJSONSchema(schema))}\n`);
  }
  const { card } = work;
  console.log(`${card.company}, year ended ${card.filings.latest.periodEnd ?? "unknown"}`);
  console.log(card.financials ? `Figures found. Debt: ${card.debtScore.level}. ${card.debtScore.rule}` : "No tagged figures in this file, so the card will have words only.");
  console.log(card.paragraphsChanged === null ? "No prior filing, so section 5 will be empty." : `${card.paragraphsChanged} changed paragraphs.`);
  console.log(`Read ${file("overview.md")} and write ${file("overview.json")}\nRead ${file("findings.md")} and write ${file("findings.json")}\nThen run: npm run chat-card -- finish`);
}

async function finish() {
  const paths = JSON.parse(await readFile(file("input.json"), "utf8")) as { latest: string; prior: string | null };
  const work = await prepared(paths.latest, paths.prior);
  const answer = async (name: string) => JSON.parse(await readFile(file(`${name}.json`), "utf8")) as unknown;
  const overview = work.overview.check(OverviewSchema.parse(await answer("overview")));
  const findings = work.findings.check(FindingsSchema.parse(await answer("findings")));
  const problems = [...overview.problems, ...findings.problems];
  const { bullets, analogy, cash, debt } = overview.data;
  const { redFlags, changes } = findings.data;
  if (problems.length || bullets.length < 3 || !cash || !debt || !redFlags.length || !changes) {
    throw new UserError(`These did not pass the checks. Fix the answers and run finish again:\n${problems.map((p) => `- ${p}`).join("\n") || "- a section is missing"}`);
  }
  const card: HealthCard = {
    ...work.card,
    business: { ok: true, data: { bullets, analogy } },
    cash: { ok: true, data: cash },
    debt: { ok: true, data: debt },
    redFlags: { ok: true, data: redFlags },
    changes: { ok: true, data: changes },
  };
  const slug = `${card.company} ${card.filings.latest.periodEnd ?? ""}`.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
  const out = path.resolve("cards", `${slug}.html`);
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, await renderStandalone(card));
  console.log(`Every quote and number passed. Card saved: ${out}`);
}

const [command, latest, prior] = process.argv.slice(2);
const run = command === "prepare" ? prepare(latest, prior) : command === "finish" ? finish() : Promise.reject(new UserError("Use prepare or finish."));
run.catch((error) => {
  console.error(error instanceof UserError ? error.message : error);
  process.exitCode = 1;
});
