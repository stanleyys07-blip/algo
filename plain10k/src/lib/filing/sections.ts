import { normalizeText } from "@/lib/text";
import type { Passage, SectionKey, Year } from "@/lib/types";

export const SECTION_TITLES: Record<SectionKey, string> = {
  "1": "Item 1. Business",
  "1A": "Item 1A. Risk Factors",
  "3": "Item 3. Legal Proceedings",
  "7": "Item 7. Management's Discussion and Analysis",
  "8": "Item 8. Notes to the Financial Statements",
};

const TITLE_WORDS: Record<string, RegExp> = {
  "1": /^(description of )?(the |our )?business\b/,
  "1a": /^risk factors/,
  "1b": /^unresolved/,
  "1c": /^cybersecurity/,
  "2": /^(description of )?propert/,
  "3": /^legal proceedings/,
  "4": /^(mine safety|submission|reserved|\(removed)/,
  "5": /^market (for|price)/,
  "6": /^(selected|\[?\(?reserved|\(removed)/,
  "7": /^management/,
  "7a": /^quantitative/,
  "8": /^(consolidated )?financial statements/,
  "9": /^changes in/,
};

/** Returns the item number if this block is a section heading rather than a mention of one. */
export function headingItem(block: string): string | null {
  const text = normalizeText(block).toLowerCase();
  if (text.length > 220) return null;
  const match = /^(?:part\s+[iv]+\s*[,.|-]?\s*)?items?\s+(\d{1,2}[abc]?)\s*(?:[.:|-]\s*)*(.*)$/.exec(text);
  if (!match) return null;
  const [, item, title] = match;
  if (title === "" || title === "(continued)") return item;
  const expected = TITLE_WORDS[item];
  return expected ? (expected.test(title) ? item : null) : text.length < 120 ? item : null;
}

const NOTE_KEYWORDS =
  /litigation|lawsuit|legal proceeding|class action|contingenc|indemnif|borrowing|credit facility|senior notes|commercial paper|covenant|concentration|customers? accounted for|going concern|restructuring|impairment|subsequent event|stock repurchase|share repurchase/i;

/**
 * Splits a filing into citable paragraphs. The table of contents repeats every
 * heading, so for each item the occurrence followed by the most text is used.
 */
export function buildPassages(blocks: string[], year: Year): Passage[] {
  const headings: { item: string; at: number }[] = [];
  blocks.forEach((block, at) => {
    const item = headingItem(block);
    // Page headers repeat the current item; they do not start a new section.
    if (item && headings.at(-1)?.item !== item) headings.push({ item, at });
  });
  const best = new Map<string, { from: number; to: number; size: number }>();
  headings.forEach(({ item, at }, i) => {
    const to = headings[i + 1]?.at ?? blocks.length;
    let size = 0;
    for (let j = at + 1; j < to; j++) size += blocks[j].length;
    if (size > (best.get(item)?.size ?? 0)) best.set(item, { from: at + 1, to, size });
  });

  const passages: Passage[] = [];
  for (const section of Object.keys(SECTION_TITLES) as SectionKey[]) {
    // Some filers put the statements and notes under Item 15 and leave Item 8 as a pointer.
    let range = best.get(section.toLowerCase());
    if (section === "8" && (range?.size ?? 0) < 5000) range = best.get("15") ?? range;
    if (!range) continue;
    for (let at = range.from; at < range.to; at++) {
      const text = blocks[at];
      if (!isProse(text) || headingItem(text)) continue;
      if (section === "8" && !NOTE_KEYWORDS.test(text)) continue;
      passages.push({ id: `${year}-${section}-${at}`, year, section, text });
    }
  }
  return passages;
}

/** Drops table rows of numbers, page footers and one-word headings. */
function isProse(text: string): boolean {
  if (text.length < 40) return false;
  const letters = text.replace(/[^a-z]/gi, "").length;
  return letters / text.length > 0.6 && !/^table of contents/i.test(text);
}
