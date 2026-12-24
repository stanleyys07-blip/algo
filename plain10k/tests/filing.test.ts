import { describe, expect, it } from "vitest";
import { diffPassages } from "@/lib/filing/diff";
import { parseFilingHtml, readNumber } from "@/lib/filing/html";
import { memberLabel, revenueSplit } from "@/lib/filing/revenue-split";
import { buildPassages, headingItem } from "@/lib/filing/sections";
import { annualReports, cleanTicker } from "@/lib/sec/filings";
import type { Passage } from "@/lib/types";

const context = (id: string, dim = "", start = "2025-01-01") =>
  `<xbrli:context id="${id}"><xbrli:entity><xbrli:identifier scheme="x">1</xbrli:identifier>${dim && `<xbrli:segment><xbrldi:explicitMember dimension="srt:ProductOrServiceAxis">${dim}</xbrldi:explicitMember></xbrli:segment>`}</xbrli:entity><xbrli:period><xbrli:startDate>${start}</xbrli:startDate><xbrli:endDate>2025-12-31</xbrli:endDate></xbrli:period></xbrli:context>`;
const money = (ctx: string, text: string) =>
  `<ix:nonFraction name="us-gaap:Revenues" contextRef="${ctx}" unitRef="usd" scale="6" format="ixt:num-dot-decimal">${text}</ix:nonFraction>`;

const FILING = `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>t</title></head><body>
<div style="display:none"><ix:header><ix:resources>${context("t")}${context("a", "x:WidgetsMember")}${context("b", "x:RepairServicesMember")}
<xbrli:unit id="usd"><xbrli:measure>iso4217:USD</xbrli:measure></xbrli:unit></ix:resources></ix:header></div>
<div><ix:nonNumeric name="dei:EntityRegistrantName" contextRef="t">Acme Corp</ix:nonNumeric></div>
<table><tr><td>Item 1.</td><td><a href="#b"/>Business</td><td>3</td></tr><tr><td>Item 1A.</td><td>Risk Factors</td><td>9</td></tr><tr><td>Item 3.</td><td>Legal Proceedings</td><td>20</td></tr></table>
<div><span>Item&#160;1.&#160;&#160;</span><span>Business</span></div>
<p>Acme makes widgets &amp; sells them to factories around the world under long contracts.</p>
<p>See Item 1A. Risk Factors of this report for a discussion of what could go wrong with our widgets business.</p>
<div>Item 1A. Risk Factors</div>
<p>One customer buys most of our widgets, and losing that customer would hurt our results badly.</p>
<div>PART I Item 1A</div>
<p>Our only factory sits beside a river that floods, which could stop production for months.</p>
<div>Item 3. Legal Proceedings</div>
<p>A former supplier has sued us in federal court, claiming that we broke a supply contract.</p>
<table><tr><td>Widgets</td><td>${money("a", "70")}</td></tr><tr><td>Repairs</td><td>${money("b", "30")}</td></tr><tr><td>Total</td><td>${money("t", "100")}</td></tr></table>
</body></html>`;

describe("filing parser", () => {
  const parsed = parseFilingHtml(FILING);

  it("splits sections by real headings, not the contents table, mentions or page headers", () => {
    const passages = buildPassages(parsed.blocks, "latest");
    const texts = (s: string) => passages.filter((p) => p.section === s).map((p) => p.text);
    expect(texts("1")).toHaveLength(2);
    expect(texts("1")[0]).toBe("Acme makes widgets & sells them to factories around the world under long contracts.");
    expect(texts("1A")).toHaveLength(2);
    expect(texts("3")).toHaveLength(1);
    expect(new Set(passages.map((p) => p.id)).size).toBe(passages.length);
  });

  it("reads tagged numbers with scale and product", () => {
    expect(parsed.companyName).toBe("Acme Corp");
    expect(parsed.facts).toContainEqual({ tag: "Revenues", unit: "USD", value: 70_000_000, start: "2025-01-01", end: "2025-12-31", dims: { "srt:ProductOrServiceAxis": "x:WidgetsMember" } });
    const total = parsed.facts.find((f) => !f.dims)!.value;
    expect(revenueSplit(parsed.facts, total, "2025-12-31")).toEqual([
      { label: "Widgets", value: 70_000_000, share: 0.7 },
      { label: "Repair Services", value: 30_000_000, share: 0.3 },
    ]);
  });

  it("hides a revenue split that does not add up", () => {
    expect(revenueSplit(parsed.facts, 150_000_000, "2025-12-31")).toBeNull();
  });

  it("removes a subtotal that repeats its parts", () => {
    const part = (m: string, value: number) => ({ tag: "Revenues", unit: "USD", start: "2025-01-01", end: "2025-12-31", value, dims: { "srt:ProductOrServiceAxis": m } });
    const split = revenueSplit([part("us-gaap:ProductMember", 80), part("x:PhoneMember", 50), part("x:LaptopMember", 30), part("us-gaap:ServiceMember", 20)], 100, "2025-12-31");
    expect(split?.map((p) => p.label)).toEqual(["Phone", "Laptop", "Services"]);
  });

  it("parses number formats", () => {
    expect(readNumber("1,234", { scale: "3" })).toBe(1_234_000);
    expect(readNumber("1,234", { sign: "-" })).toBe(-1234);
    expect(readNumber("1.234,5", { format: "ixt:num-comma-decimal" })).toBe(1234.5);
    expect(readNumber("\u2014", {})).toBe(0);
    expect(readNumber("n/a", {})).toBeNull();
  });

  it("makes member names readable", () => {
    expect(memberLabel("aapl:IPhoneMember")).toBe("iPhone");
    expect(memberLabel("aapl:WearablesHomeandAccessoriesMember")).toBe("Wearables Home and Accessories");
    expect(memberLabel("cost:FoodAndSundriesMember")).toBe("Food and Sundries");
    expect(memberLabel("country:US")).toBe("US");
  });

  it("tells headings from mentions", () => {
    expect(headingItem("ITEM 1A \u2014 RISK FACTORS")).toBe("1a");
    expect(headingItem("Item 7. Management\u2019s Discussion and Analysis of Financial Condition")).toBe("7");
    expect(headingItem("Item 1A of this report describes risks")).toBeNull();
  });
});

describe("diffPassages", () => {
  const p = (year: "latest" | "prior", n: number, text: string): Passage => ({ id: `${year}-1A-${n}`, year, section: "1A", text });
  const same = "We compete with many larger companies that have more money to spend on research and on marketing.";
  const old = "Our largest customer represented 12% of sales and we expect to renew the contract with that customer on similar terms next year.";
  const next = "Our largest customer represented 31% of sales and has told us that it will not renew the contract with us when the term ends next year.";
  const added = "New tariffs on imported steel have raised our costs, and we may be unable to pass those higher costs on to customers.";

  it("finds additions and rewordings, and ignores moves and number updates", () => {
    const { candidates } = diffPassages(
      [p("latest", 1, added), p("latest", 2, next), p("latest", 3, same), p("latest", 4, "In fiscal 2026 we opened 25 stores and closed 3 stores, mostly located in the northern region.")],
      [p("prior", 1, same), p("prior", 2, "In fiscal 2025 we opened 31 stores and closed 7 stores, mostly located in the northern region."), p("prior", 3, old)],
    );
    expect(candidates.map((c) => [c.kind, c.latest?.id, c.prior?.id])).toEqual(
      expect.arrayContaining([["added", "latest-1A-1", undefined], ["reworded", "latest-1A-2", "prior-1A-3"]]),
    );
    expect(candidates).toHaveLength(2);
  });

  it("reports wording that the filing repeats only once", () => {
    const { total } = diffPassages([p("latest", 1, same), p("latest", 2, added), p("latest", 3, added)], [p("prior", 1, same)]);
    expect(total).toBe(1);
  });

  it("catches one new sentence slipped into a long paragraph", () => {
    const filler = Array.from({ length: 150 }, (_, i) => "abcdefghij"[i % 10] + "klmnopqrst"[Math.floor(i / 10) % 10] + "uvwxyz"[i % 6]).join(" ");
    const slipped = `${filler} Our largest lender may now demand full repayment at any time without notice.`;
    const { candidates } = diffPassages([p("latest", 1, slipped)], [p("prior", 1, filler)]);
    expect(candidates.map((c) => c.kind)).toEqual(["reworded"]);
  });

  it("finds removals and reports the full count when limited", () => {
    const { candidates, total } = diffPassages([p("latest", 1, same)], [p("prior", 1, same), p("prior", 2, added), p("prior", 3, old)], 1);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].kind).toBe("removed");
    expect(total).toBe(2);
  });
});

describe("SEC index", () => {
  it("keeps original 10-Ks and builds their address", () => {
    const list = annualReports(
      { form: ["10-K/A", "10-Q", "10-K"], accessionNumber: ["a", "b", "0000320193-26-000026"], reportDate: ["", "", "2026-09-26"], filingDate: ["", "", "2026-10-30"], primaryDocument: ["a", "b", "aapl.htm"] },
      "0000320193",
    );
    expect(list).toHaveLength(1);
    expect(list[0].url).toBe("https://www.sec.gov/Archives/edgar/data/320193/000032019326000026/aapl.htm");
  });
  it("cleans tickers", () => {
    expect(cleanTicker(" brk.b ")).toBe("BRK-B");
    expect(() => cleanTicker("../etc")).toThrow();
  });
});
