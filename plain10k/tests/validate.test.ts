import { describe, expect, it } from "vitest";
import { checkFindings, checkOverview, checkProse, checkQuote, makeChecker } from "@/lib/llm/validate";
import type { Passage } from "@/lib/types";

const passages: Passage[] = [
  { id: "latest-1-1", year: "latest", section: "1", text: "We sell memberships and merchandise in our warehouses." },
  { id: "latest-1A-5", year: "latest", section: "1A", text: "One customer accounted for 41% of our sales, and we don\u2019t have a long-term contract with that customer." },
  { id: "prior-1A-5", year: "prior", section: "1A", text: "One customer accounted for 22% of our sales under a long-term contract." },
];
const checker = makeChecker({
  company: "3M Company",
  facts: { "revenue.latest": { label: "Revenue", display: "$10.0 billion" } },
  ordered: passages,
  urls: { latest: "https://www.sec.gov/x.htm", prior: null },
});
const good = { passageId: "latest-1A-5", quote: "One customer accounted for 41% of our sales" };

describe("checkProse", () => {
  const problem = (text: string) => "problem" in checkProse(text, checker);
  it("fills in verified figures", () => {
    expect(checkProse("3M Company sold {{revenue.latest}} of goods.", checker)).toEqual({ value: "3M Company sold $10.0 billion of goods." });
  });
  it.each([
    "Sales were $12 billion.",
    "Sales were {{revenue.made_up}}.",
    "Sales doubled this year.",
    "About ten percent of sales.",
    "Sales of five billion.",
    "Broken {{revenue.latest placeholder.",
    "",
  ])("rejects %j", (text) => expect(problem(text)).toBe(true));
  it.each(["You should buy this company.", "The shares look undervalued.", "It is a strong buy.", "Investors may want to sell the stock."])("rejects advice: %s", (text) =>
    expect(problem(text)).toBe(true),
  );
  it.each(["Shoppers buy groceries there and it does not sell cars.", "Members hold a card."])("allows ordinary use: %s", (text) => expect(problem(text)).toBe(false));
});

describe("checkQuote", () => {
  it("accepts exact text despite different quote marks and spacing", () => {
    const result = checkQuote("latest-1A-5", "we don't  have a long-term contract with that customer", checker);
    expect(result).toHaveProperty("value.section", "Item 1A. Risk Factors");
  });
  it.each([
    ["altered number", "latest-1A-5", "One customer accounted for 14% of our sales"],
    ["wrong passage", "latest-1-1", good.quote],
    ["unknown passage", "latest-9-9", good.quote],
    ["shortened", "latest-1A-5", "One customer accounted for ... that customer"],
    ["too short to mean much", "latest-1A-5", "One customer"],
  ])("rejects: %s", (_, id, quote) => expect(checkQuote(id, quote, checker)).toHaveProperty("problem"));
});

describe("sections", () => {
  it("drops a red flag with any bad quote, or from the wrong section", () => {
    const flag = (citations: (typeof good)[]) => ({ title: "One big customer", text: "It leans on a single buyer.", citations });
    const run = (citations: (typeof good)[]) => checkFindings({ redFlags: [flag(citations)], changes: [] }, checker, []);
    expect(run([good]).data.redFlags).toHaveLength(1);
    expect(run([]).data.redFlags).toHaveLength(0);
    expect(run([good, { ...good, quote: "This sentence is not in the filing." }]).data.redFlags).toHaveLength(0);
    expect(run([{ passageId: "latest-1-1", quote: "We sell memberships and merchandise" }]).data.redFlags).toHaveLength(0);
  });

  it("requires both sides of a rewording, and separates failure from no changes", () => {
    const candidates = [{ id: "change-1", kind: "reworded" as const, latest: passages[1], prior: passages[2] }];
    const change = { changeId: "change-1", title: "Heavier reliance", whyItMatters: "The contract is gone.", latestQuote: good.quote, priorQuote: "One customer accounted for 22% of our sales" };
    const run = (changes: (typeof change)[]) => checkFindings({ redFlags: [], changes }, checker, candidates).data.changes;
    expect(run([change])).toHaveLength(1);
    expect(run([{ ...change, changeId: "change-7" }])).toBeNull();
    expect(checkFindings({ redFlags: [], changes: [{ ...change, priorQuote: null }] }, checker, candidates).data.changes).toBeNull();
    expect(run([])).toEqual([]);
  });

  it("keeps good bullets when another fails", () => {
    const bullet = { text: "It sells memberships.", citations: [{ passageId: "latest-1-1", quote: "We sell memberships and merchandise" }] };
    const { data, problems } = checkOverview(
      { bullets: [bullet, { ...bullet, text: "It has 900 stores." }], analogy: "Like a club.", cash: { text: "They match.", citations: [] }, debt: { text: "It can pay.", citations: [] } },
      checker,
    );
    expect(data.bullets).toHaveLength(1);
    expect(problems).toHaveLength(1);
  });
});
