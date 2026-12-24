# Plain10K: implementation plan

Status: approved and built. Changes made while building are noted inline.

Enter a US stock ticker, get a five-section "Business Health Card" in plain English. Code computes every number, and every claim opens the filing excerpt behind it. Educational reading only: never a buy, sell or fair-value view.

## 1. Decisions to confirm

| # | Decision | Why |
|---|---|---|
| 1 | The app lives in `plain10k/`, separate from the trading script | Keeps two unrelated projects apart |
| 2 | JSON file cache, not SQLite | No native module. Shipped examples use the same format as cached results |
| 3 | Revenue split comes from tags inside the filing itself | `companyfacts` has company totals only, with no segment or product split |
| 4 | An uploaded PDF gets no computed numbers | A PDF has no XBRL. The number panels say "not available" rather than letting the LLM read figures |
| 5 | Banks and insurers get no debt score or free cash flow verdict in the MVP | Deposits and lending make both measures misleading |

## 2. Data flow

```
ticker
  -> company_tickers.json          ticker to CIK
  -> submissions/CIK##########     latest two 10-Ks (10-K/A skipped; older index pages read if needed)
  -> companyfacts/CIK##########    XBRL parser -> metrics -> risk rules        [code only]
  -> two filing HTML documents     section splitter -> passages with stable IDs
                                   paragraph diff, new year vs prior year      [code only]
  -> Claude                        selected passages + verified facts -> structured JSON
  -> validators                    quotes, numbers, advice language            [code only]
  -> cache -> Business Health Card
```

### SEC client
- Sends the `User-Agent` from `SEC_USER_AGENT` (app name and contact email). Refuses to start a request if it is unset.
- Stays under the SEC's 10 requests per second, with backoff on 429 and 5xx.
- Clear messages for unknown tickers, companies with only one 10-K, and foreign companies that file 20-F or 40-F.

### Numbers (`lib/xbrl`, `lib/metrics`)
- **Period:** chosen by start and end dates (350 to 380 days for annual flows, matching end date for balances). The `fy` field describes the filing, not the period, so it is not used to pick a year. This also handles 52/53-week years such as Costco's.
- **Prior year:** taken from the comparative column of the *latest* 10-K, so restatements and stock splits compare like with like.
- **Tags:** an ordered fallback list per metric, because companies tag the same item differently. Each number keeps its tag, period and accession number for its source link.
- **Debt:** a reported total, or current + long-term + short-term borrowings, never both. Leases are excluded and the card says so.
- **Missing is never zero.** Missing input gives `null` and "not reported".
- **Growth:** `null` when the prior value is zero or negative, with the plain change shown instead.
- **Free cash flow** = operating cash flow - capital expenditure.

Checked against live Apple and Costco data: both latest 10-Ks carry the needed tags. Every year in them is labelled `fy2026`, which confirms the period rule. Apple reports a long-term debt total plus separate commercial paper; Costco's latest filing has no total, only current and long-term parts, which confirms the debt rule.

### Debt score (first matching row wins)

`Cash` here is cash + short-term investments. `Net debt` is total debt - cash.

| Score | Rule |
|---|---|
| Not scored | Bank or insurer, or debt, cash or operating cash flow missing |
| High | Free cash flow negative and cash covers under 12 months of it; **or** net debt above zero with operating cash flow at or below zero; **or** net debt over 5x operating cash flow |
| Moderate | Free cash flow negative and cash covers 12 to 24 months; **or** free cash flow negative and cash left after repaying all debt covers 24 months or less; **or** net debt 2.5x to 5x operating cash flow |
| Low | Everything else |

The cash-after-debt rule was added after testing on real filings: Rivian first scored Low because its cash exceeded its debt, though it was spending about $2.5 billion a year more than it brought in.

These cut-offs are editorial choices, not an industry standard. The card shows the rule that fired.

### Claude's part
- Official SDK, Zod schema, structured output. Model set by `ANTHROPIC_MODEL`.
- Two calls: (a) business model, cash and debt explanations; (b) red flags and year-over-year changes. One failing does not lose the other.
- Input is the relevant sections (Items 1, 1A, 3, 7 and the legal and debt notes) plus the changed paragraphs found by the diff, not both full filings. Oversized input raises an error and is never silently cut.
- Filing text is passed as data, with an instruction to ignore any directions inside it.
- Refusals, cut-off output and schema failures are handled before parsing; one retry, then that section shows an honest error.

### Citations
The API's built-in citations cannot be combined with structured output, so we verify our own:

```ts
type Citation = {
  passageId: string;               // e.g. "latest-1A-42"
  filing: "latest" | "prior";
  section: string;                 // "Item 1A. Risk Factors"
  quote: string;                   // exact text from that passage
};
```

### Validators
1. **Quote check:** the quote must appear in the named passage (whitespace and typographic quotes normalized). One retry, then the claim is **dropped**. Fewer than three verified red flags means fewer than three are shown.
2. **Number check:** Claude refers to figures by placeholder, such as `{{freeCashFlow.latest}}`, and code fills them in. Any other digit in its prose is rejected.
3. **Language check:** rejects buy, sell, undervalued, price target and similar.
4. **Change check:** each change must cite the paragraph the diff flagged. Rewordings cite both years; additions say "not in last year's filing".

These prove a quote is real, not that the explanation reads it correctly. The drawer shows the surrounding paragraph so readers can judge.

## 3. API routes

| Route | Input | Output |
|---|---|---|
| `POST /api/analyze` | `{ ticker, refresh? }` | Stream of progress steps, then `HealthCard` or a typed error |
| `POST /api/upload` | Latest filing, optional prior filing (HTML or PDF, 25 MB each) | Same stream |

The planned `GET /api/passage` route was not needed: each citation carries its paragraph, neighbours and SEC link.

An SEC-format HTML upload contains its own tags, so its numbers work. Without a prior filing, section 5 asks for one.

Pages: `/` (search, examples, upload tab), `/c/[ticker]` (card), `/design` (tokens and contrast, dev only).

**Cache:** `.cache/` holds SEC files by accession number (permanent), the filing index (24 hours) and cards. A card's key is accession number + prompt version + model, so a new filing or prompt never serves a stale card.

## 4. Folder structure

```
plain10k/
  PLAN.md  README.md  .env.example
  data/examples/          AAPL.json, COST.json (committed)
  scripts/build-examples.ts
  src/
    app/                  page.tsx, c/[ticker]/, design/, api/{analyze,upload}/
    components/           card/ (one per section), SourceDrawer, SearchBox, UploadTab
    lib/
      sec/                client, tickers, filings
      filing/             html, pdf, sections, passages, diff, inline-xbrl
      xbrl/               tags, parse
      metrics/            growth, metrics, debt-score, format
      llm/                schema, prompts, analyze, validate
      cache.ts  tokens.ts  types.ts
  tests/                  fixtures/ and unit tests
```

Next.js (App Router, TypeScript), Tailwind, Lucide, `@anthropic-ai/sdk`, Zod, htmlparser2 (HTML), unpdf (PDF), Vitest.

## 5. The card

| Section | Written by Claude | Computed by code |
|---|---|---|
| 1. How they actually make money | 3-4 cited bullets, one analogy labelled as ours | Revenue split bar, shown only if parts add up to total revenue within 1% |
| 2. Cash vs. profit | 2 sentences on the gap | Net income vs. free cash flow bars, two years |
| 3. Debt and survival runway | Plain reason for the score | Cash, debt, operating cash flow, score and the rule that fired |
| 4. Top 3 red flags | Up to three, each cited | Dilution and margin trend passed in as facts |
| 5. What quietly changed | Why each change matters | Changed paragraphs, side by side |

The disclaimer appears on every card, near the top and in the footer.

## 6. Design

Your tokens as CSS variables. Newsreader for display, Inter for text, bundled with the app so builds do not depend on a font server. `max-w-5xl`, hairline rules between sections, `tabular-nums` on all figures.

Contrast, already calculated (AA text needs 4.5):

| Color | `#FDF9F4` | `#FFFDF9` | `#F6E9DC` |
|---|---|---|---|
| Ink `#1F1B18` | 16.31 | 16.83 | 14.34 |
| Secondary `#5C534B` | 7.17 | 7.40 | 6.30 |
| Claret `#9E2F50` | 6.73 | 6.94 | 5.92 |
| Forest `#1E6B52` | 6.11 | 6.30 | 5.37 |
| Amber `#9A5B13` | 5.16 | 5.33 | **4.54** |
| Crimson `#A62639` | 6.77 | 6.99 | 5.95 |
| Hairline `#E8DFD1` | 1.26 | 1.30 | 1.11 |

- All text colors pass. Amber on blush only just does, so it is never lightened or made transparent there.
- Charts add one fill color, gold `#B87F1F`, because claret next to any existing ink failed a color-blindness check. It is never used for text.
- The hairline is decorative only. Input borders use secondary ink, because controls need 3:1.
- Claret and crimson look alike, so risk states always carry an icon and a word, never color alone.
- The source drawer traps focus, closes on Escape and returns focus to its link.

## 7. Verification

**Unit tests**
- XBRL parser: tag fallback, 52/53-week years, quarterly values ignored, restated values, duplicates, debt not double-counted, missing stays `null`.
- Growth and metrics: zero, negative and missing prior values, rounding, free cash flow, every debt score boundary.
- Section splitter: table-of-contents links are not mistaken for the real headings.
- Validators: altered quote, wrong passage, stray digit and advice wording are each rejected.
- Contrast: token pairs stay at or above AA.

**End to end**
1. `npm test`, `npm run lint`, `npm run build`.
2. Live runs on AAPL, MSFT and COST. Compare every displayed number with the filing's own statements.
3. Edge cases: a bank, a company burning cash, an unknown ticker, a 20-F filer.
4. Browser check: examples, drawer, upload, keyboard use, phone and desktop widths.

**Not proven by tests:** whether explanations are insightful and fair. That needs a person to read several cards.

## 8. Build order

1. Scaffold, tokens, `/design`
2. SEC client, XBRL parser, metrics, tests
3. Sections, passages, diff, inline tags, tests
4. Claude calls, validators, cache, tests
5. Card UI, drawer, progress, upload tab
6. Generate examples, `.env.example`, README, full verification

## 9. Needed before it can be finished

- **SEC access:** allowed. `data.sec.gov` works. `www.sec.gov`, which serves the ticker list and the filings themselves, returned 403 to a test request with no contact email, so it still needs a run with a full `User-Agent`.
- **An Anthropic API key** for live analysis. None is set as of this plan.
- **A contact email** for `SEC_USER_AGENT`, kept in `.env.local` and never committed.

Until filings download and a key is set, steps 1 to 5 can be built against test fixtures, but the AAPL and COST examples cannot be made. They will come from real runs only, never hand-written sample data.

## 10. Added after building: cards without the API

The owner prefers not to pay for API use. `scripts/chat-card.ts` splits the pipeline in two: `prepare` does the parsing, arithmetic and comparison, Claude writes the explanations in a chat session, and `finish` runs the same validators and saves a self-contained HTML card. The steps are in `.claude/skills/plain10k/SKILL.md`.

## 11. Out of scope

Accounts, payments, price data, portfolios, 10-Q and 20-F filings, and public hosting. A public version would need rate limits and a spending cap first, since each new ticker costs API tokens.
