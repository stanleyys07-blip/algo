import { normalizeText } from "@/lib/text";
import type { Passage, SectionKey } from "@/lib/types";

export interface CandidateChange {
  id: string;
  kind: "added" | "removed" | "reworded";
  latest: Passage | null;
  prior: Passage | null;
}

const COMPARED: SectionKey[] = ["1", "1A", "3", "7"];
const SHINGLE = 4;

const words = (text: string) =>
  normalizeText(text)
    .toLowerCase()
    .replace(/\d[\d,.]*/g, "#") // routine number updates are not wording changes
    .replace(/[^a-z#' ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

function shingles(text: string): Set<string> {
  const list = words(text);
  const out = new Set<string>();
  for (let i = 0; i + SHINGLE <= list.length; i++) out.add(list.slice(i, i + SHINGLE).join(" "));
  return out;
}

/**
 * Finds wording that exists in one year and nowhere in the other. Comparing against
 * the whole other filing means moved or re-split paragraphs do not count as changes.
 */
export function diffPassages(latest: Passage[], prior: Passage[], limit = 40): { candidates: CandidateChange[]; total: number } {
  const prepare = (list: Passage[]) =>
    list.filter((p) => COMPARED.includes(p.section)).map((passage) => ({ passage, set: shingles(passage.text) }));
  const now = prepare(latest);
  const before = prepare(prior);
  const union = (list: typeof now) => new Set(list.flatMap(({ set }) => [...set]));
  const nowAll = union(now);
  const beforeAll = union(before);

  const novel = (set: Set<string>, other: Set<string>) => [...set].filter((s) => !other.has(s)).length;
  const minimum = 8; // fewer new four-word runs than this is a touch-up
  const score = (count: number, section: SectionKey) => count * (section === "7" ? 0.4 : section === "1" ? 0.8 : 1);

  const found: (CandidateChange & { score: number })[] = [];
  const pairedPrior = new Set<string>();
  now.forEach(({ passage, set }) => {
    const count = novel(set, beforeAll);
    if (count < minimum) return;
    let match: Passage | null = null;
    let bestOverlap = 0.25;
    for (const old of before) {
      if (old.passage.section !== passage.section || pairedPrior.has(old.passage.id)) continue;
      let shared = 0;
      for (const s of set) if (old.set.has(s)) shared++;
      const overlap = (2 * shared) / (set.size + old.set.size);
      if (overlap > bestOverlap) [match, bestOverlap] = [old.passage, overlap];
    }
    // Mostly familiar text with no close partner has been merged or split; still a rewording.
    if (!match && count / set.size < 0.5) return;
    if (match) pairedPrior.add(match.id);
    found.push({ id: "", kind: match ? "reworded" : "added", latest: passage, prior: match, score: score(count, passage.section) });
  });
  before.forEach(({ passage, set }) => {
    const count = novel(set, nowAll);
    if (count < minimum || count / set.size < 0.5 || pairedPrior.has(passage.id)) return;
    found.push({ id: "", kind: "removed", latest: null, prior: passage, score: score(count, passage.section) * 0.7 });
  });

  found.sort((a, b) => b.score - a.score);
  // Filings repeat themselves: keep one copy of the same new (or dropped) wording.
  const seen = { latest: new Set<string>(), prior: new Set<string>() };
  const distinct = found.filter(({ latest, prior }) => {
    const passage = (latest ?? prior)!;
    const other = latest ? beforeAll : nowAll;
    const fresh = [...shingles(passage.text)].filter((s) => !other.has(s));
    const repeated = fresh.filter((s) => seen[passage.year].has(s)).length / fresh.length > 0.7;
    if (!repeated) fresh.forEach((s) => seen[passage.year].add(s));
    return !repeated;
  });
  const candidates = distinct.slice(0, limit).map(({ kind, latest, prior }, i) => ({ id: `change-${i + 1}`, kind, latest, prior }));
  return { candidates, total: distinct.length };
}
