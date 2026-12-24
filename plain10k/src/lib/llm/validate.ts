import { SECTION_TITLES } from "@/lib/filing/sections";
import type { CandidateChange } from "@/lib/filing/diff";
import type { FactEntry } from "@/lib/metrics/format";
import { normalizeText } from "@/lib/text";
import type { Change, Citation, CitedText, Passage, RedFlag, SectionKey, Year } from "@/lib/types";
import type { Findings, Overview } from "./schema";

const ADVICE =
  /\b(under-?valued|over-?valued|fair value|price target|(strong|good|great|bad|attractive|safe|solid|poor) (buy|investment)|(should|recommend|consider|time to|worth|avoid)\s+(you\s+)?(buy|buying|sell|selling|hold|holding|invest|investing|owning)|(buy|sell|hold|avoid) (the|this|its|these) (stock|shares?))\b/i;
const CALCULATION_WORDS = /%|\b(per ?cent|percentage|doubled|tripled|quadrupled|halved|half|twice|one-third|two-thirds|(one|two|three|four|five|six|seven|eight|nine|ten|hundred)[ -](thousand|million|billion|trillion))\b/i;
const MIN_QUOTE = 20;

export interface Checker {
  company: string;
  facts: Record<string, FactEntry>;
  passages: Map<string, Passage>;
  /** Passages in reading order, for the paragraphs around a quote. */
  ordered: Passage[];
  urls: Record<Year, string | null>;
}

export function makeChecker(input: Omit<Checker, "passages">): Checker {
  return { ...input, passages: new Map(input.ordered.map((p) => [p.id, p])) };
}

type Result<T> = { value: T } | { problem: string };

/** Fills in verified figures and rejects any number or advice Claude wrote itself. */
export function checkProse(text: string, c: Pick<Checker, "company" | "facts">): Result<string> {
  let unknown: string | null = null;
  const bare = text.replace(/\{\{([^}]*)\}\}/g, (_, key: string) => {
    if (!Object.hasOwn(c.facts, key.trim())) unknown = key;
    return "";
  });
  if (unknown !== null) return { problem: `unknown placeholder {{${unknown}}}` };
  const own = bare.replaceAll(c.company, ""); // names such as 3M contain digits
  if (/\d/.test(own) || /[{}]/.test(own)) return { problem: `a digit outside a placeholder in: "${text}"` };
  const calculation = CALCULATION_WORDS.exec(own);
  if (calculation) return { problem: `an amount written in words ("${calculation[0]}") in: "${text}"` };
  const advice = ADVICE.exec(own);
  if (advice) return { problem: `investment advice wording ("${advice[0]}")` };
  if (!own.trim()) return { problem: "empty text" };
  return { value: text.replace(/\{\{([^}]*)\}\}/g, (_, key: string) => c.facts[key.trim()].display).trim() };
}

export function checkQuote(passageId: string, quote: string, c: Checker, allowed?: SectionKey[]): Result<Citation> {
  const passage = c.passages.get(passageId);
  if (!passage) return { problem: `no passage has the id "${passageId}"` };
  if (allowed && !allowed.includes(passage.section)) return { problem: `passage ${passageId} is not in an allowed section` };
  const clean = normalizeText(quote);
  const paragraph = normalizeText(passage.text);
  if (clean.length < MIN_QUOTE) return { problem: `the quote "${quote}" is too short` };
  if (!paragraph.includes(clean)) return { problem: `this quote is not in passage ${passageId}: "${quote}"` };

  const at = c.ordered.indexOf(passage);
  const neighbour = (offset: number) => {
    const p = c.ordered[at + offset];
    return p && p.year === passage.year && p.section === passage.section ? normalizeText(p.text) : null;
  };
  const url = c.urls[passage.year];
  return {
    value: {
      passageId,
      year: passage.year,
      section: SECTION_TITLES[passage.section],
      quote: clean,
      before: neighbour(-1),
      paragraph,
      after: neighbour(1),
      // Browsers that support text fragments jump straight to the words.
      url: url && `${url}#:~:text=${encodeURIComponent(passage.text.split(" ").slice(0, 8).join(" ")).replaceAll("-", "%2D")}`,
    },
  };
}

function checkCited(
  item: { text: string; citations: { passageId: string; quote: string }[] },
  c: Checker,
  problems: string[],
  options: { required: boolean; allowed?: SectionKey[] },
): CitedText | null {
  const prose = checkProse(item.text, c);
  const citations: Citation[] = [];
  let quotesOk = true;
  for (const { passageId, quote } of item.citations) {
    const result = checkQuote(passageId, quote, c, options.allowed);
    if ("value" in result) citations.push(result.value);
    else {
      quotesOk = false;
      problems.push(result.problem);
    }
  }
  if ("problem" in prose) {
    problems.push(prose.problem);
    return null;
  }
  // One bad quote may be the one the sentence relied on, so the whole claim goes.
  if (!quotesOk) return null;
  if (options.required && citations.length === 0) {
    problems.push(`no quote given for: "${item.text}"`);
    return null;
  }
  return { text: prose.value, citations };
}

export interface CheckedOverview {
  bullets: CitedText[];
  analogy: string;
  cash: CitedText | null;
  debt: CitedText | null;
}

export function checkOverview(o: Overview, c: Checker): { data: CheckedOverview; problems: string[] } {
  const problems: string[] = [];
  const bullets = o.bullets.slice(0, 4).map((b) => checkCited(b, c, problems, { required: true })).filter((b) => b !== null);
  const analogy = checkProse(o.analogy, c);
  if ("problem" in analogy) problems.push(analogy.problem);
  return {
    data: {
      bullets,
      analogy: "value" in analogy ? analogy.value : "",
      cash: checkCited(o.cash, c, problems, { required: false }),
      debt: checkCited(o.debt, c, problems, { required: false }),
    },
    problems,
  };
}

export function checkFindings(f: Findings, c: Checker, candidates: CandidateChange[]): { data: { redFlags: RedFlag[]; changes: Change[] | null }; problems: string[] } {
  const problems: string[] = [];
  const redFlags: RedFlag[] = [];
  for (const flag of f.redFlags.slice(0, 3)) {
    const title = checkProse(flag.title, c);
    if ("problem" in title) problems.push(title.problem);
    const cited = checkCited(flag, c, problems, { required: true, allowed: ["1A", "3", "8"] });
    if (cited && "value" in title) redFlags.push({ title: title.value, ...cited });
  }

  const changes: Change[] = [];
  const used = new Set<string>();
  for (const item of f.changes.slice(0, 5)) {
    const candidate = candidates.find((x) => x.id === item.changeId);
    if (!candidate || used.has(item.changeId)) {
      problems.push(`"${item.changeId}" is not an unused id from <changes>`);
      continue;
    }
    used.add(item.changeId);
    const title = checkProse(item.title, c);
    const why = checkProse(item.whyItMatters, c);
    const side = (passage: Passage | null, quote: string | null): Result<Citation | null> => {
      if (!passage) return { value: null };
      if (!quote) return { problem: `${item.changeId} needs a quote from its ${passage.year} side` };
      return checkQuote(passage.id, quote, c);
    };
    const latest = side(candidate.latest, item.latestQuote);
    const prior = side(candidate.prior, item.priorQuote);
    const failed = [title, why, latest, prior].filter((r): r is { problem: string } => "problem" in r);
    problems.push(...failed.map((r) => r.problem));
    if ("value" in title && "value" in why && "value" in latest && "value" in prior) {
      changes.push({ kind: candidate.kind, title: title.value, whyItMatters: why.value, latest: latest.value, prior: prior.value });
    }
  }
  // If every change failed its checks, that is a failure, not "nothing changed".
  return { data: { redFlags, changes: changes.length || !f.changes.length ? changes : null }, problems };
}
