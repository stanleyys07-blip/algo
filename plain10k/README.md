# Plain10K

Type a US stock ticker and get a plain-English Business Health Card built from the company's latest two 10-K filings. Code computes every number, and every quote is checked against the filing before you see it.

For education and research. Not investment advice.

## Set up

Needs Node.js 22 or later.

```bash
npm install
cp .env.example .env.local   # then fill in the three values
npm run dev
```

Open http://localhost:3000. A new company takes a few minutes and uses API credit; after that it loads from `.cache/`.

| Command | What it does |
|---|---|
| `npm test` | Unit tests |
| `npm run typecheck`, `npm run lint` | Static checks |
| `npm run build` | Production build |
| `npm run check-filings -- AAPL` | Tests the parsing and arithmetic on real filings, without Claude or API credit |
| `npm run examples` | Rebuilds the saved AAPL and COST cards from live filings (uses API credit) |

`/design` shows the color tokens and their contrast, in development only.

## How it works

1. `src/lib/sec` finds and downloads the latest two 10-Ks and the company's tagged figures.
2. `src/lib/xbrl` and `src/lib/metrics` pick the right figures and do all the arithmetic, including the debt score.
3. `src/lib/filing` splits the filings into paragraphs and finds wording that is new, dropped or changed.
4. `src/lib/llm` asks Claude to explain. It must use placeholders for figures and copy quotes exactly.
5. `src/lib/llm/validate.ts` drops any claim with an unmatched quote, a number of its own, or investment advice.

See [PLAN.md](PLAN.md) for the design decisions and debt score rules.

## Limits

- 10-Ks only: no 10-Q, 20-F or 40-F.
- The checks prove a quote is real, not that the explanation reads it well. Open the source excerpt when it matters.
- Banks and insurers get no debt score or free cash flow chart.
- Uploaded PDFs contain no tagged figures, so their cards have no numbers.
- The debt score cut-offs are Plain10K's own, not an industry standard.
- Meant to run locally. Before hosting it publicly, add sign-in or rate limits and a spending cap, since each new ticker costs API credit.
