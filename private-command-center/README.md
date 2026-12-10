# Command Center · Private Office

A private, local-first console for three parts of life:

1. **Portfolio & Bulge-Bracket Advisory Desk**: holdings, live or delayed quotes, P&L, allocation, benchmark backtest, a three-desk Investment Committee memo (an offline quant engine plus live Claude memos), and a scenario stress-tester.
2. **Grade Tracker**: a credit-weighted module ledger with banked marks, the exact average needed on everything still to come, a what-if simulator and UK Honours classification.
3. **Master's Applications and Internships**: two kanban and timeline pipelines (internships add online tests, assessment centres, rejections, division, pay and referrals), live deadline countdowns, document and referee checklists, and a next-7-days action queue.

It also has an **Executive Overview** briefing that combines all three, a **⌘K / Ctrl+K command bar** for quick-adding trades, grades and tasks, and **one-click JSON/CSV backup**.

All data lives in a local SQLite file (`prisma/dev.db`). Nothing leaves your machine except quote lookups to Yahoo Finance and, if you enable it, the memo request to the Anthropic API.

---

## Quick start

```bash
cd private-command-center
cp .env.example .env          # then add ANTHROPIC_API_KEY if you want live AI memos
npm install
npm run setup                 # creates prisma/dev.db and seeds it
npm run dev                   # http://localhost:3000
```

Requires Node 20 or later.

### Running in GitHub Codespaces
Open the repo → **Code → Codespaces → Create codespace** on this branch, drag your `personal.json` into `private-command-center/prisma/data/`, run the quick-start commands in the terminal, then click **Open in Browser** for port 3000. Forwarded Codespaces URLs (`*.app.github.dev`) are already trusted for server actions in `next.config.ts`; if you use another tunnel or proxy, add its host to `allowedOrigins` there.

### Seed data

`npm run setup` / `npm run db:reset` load, in order of preference:

| File | Contents | In git? |
| --- | --- | --- |
| `prisma/data/personal.json` | Your real data (same format as the JSON backup) | **No**, gitignored |
| `prisma/data/sample.ts` | Fictitious demo portfolio, modules and example applications | Yes |

To move your data to another machine, download a JSON backup (Settings → Full JSON backup), save it as `prisma/data/personal.json`, and run `npm run db:reset`. You can also use **Restore from JSON backup** in Settings. To force the demo data, run `SEED_SAMPLE=1 npm run db:reset`.

---

## Configuration (`.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `file:./dev.db` | SQLite file, relative to `prisma/` |
| `ANTHROPIC_API_KEY` | empty | Enables live Claude IC memos. Get a key at console.anthropic.com |
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | Model used for memos |
| `MARKET_DATA_PROVIDER` | `yahoo` | `yahoo` for free delayed quotes (no key), or `mock` to stay fully offline |

In-app preferences (Settings page): your name, home display currency (for example MYR or GBP, shown next to the USD base), benchmark (S&P 500 / FTSE All-World / Nasdaq-100), risk-free rate, degree and institution. The Grade Tracker has its own settings for the target mark, current session and session weights.

---

## How the numbers work

### Market data
Prices come from a chain of sources. The app tries **Yahoo Finance** first (delayed, via the chart endpoint, with 1y daily history), then falls back to the **SQLite cache** (15-minute TTL, or up to 7 days if Yahoo is unreachable), then to a **deterministic mock** price (seeded, anchored to recent prices). A **manual override** on any holding beats all of these: click a price in the Holdings table to set one. LSE prices quoted in pence (`GBp`) are converted to GBP. Each price has a coloured dot showing its source.

### Portfolio analytics (`src/lib/finance`)
- **Valuation:** NAV, cost basis, unrealised P&L, day change, and realised P&L from the trade ledger. Average-cost accounting: buys re-average the cost, sells realise against the current average.
- **Actual account performance:** reconstructed from the trade ledger. Positions are rebuilt day by day from your fills and valued at each close; buys count as deposits and sells as withdrawals. Daily Modified Dietz returns are chained into a time-weighted return (TWR). It shows cumulative P/L in your base and home currency, 1W / 1M / 3M / YTD / 1Y / ALL periods, a comparison with the benchmark, and a monthly P/L calendar like your broker's. Dividends and FX on deposits aren't in the ledger, so results can differ slightly from your broker's figures.
- **Holdings backtest:** today's quantities replayed over 1y of daily closes, compared with SPY, VT or QQQ, both rebased to 100. It shows return, realised volatility, Sharpe, beta, tracking error and max drawdown. This is *not* your time-weighted return.
- **Ex-ante risk:** a heuristic correlation model (asset class, sector, style, region and ETF look-through), giving portfolio volatility, expected return, Sharpe, HHI, effective N, risk contribution per position, high-correlation pairs and overlap with ETF holdings.
- **Stress tester:** a factor shock model with sliders for equity beta, tech/growth loading, sector rate sensitivities, bond duration and convexity, and FX translation. Presets include *Rates +100bps*, *Tech Drawdown −20%*, *GBP/USD +10%*, *Global Recession*, *2022-style Stagflation* and *Risk-On Rally*.

### Advisory Committee (`src/lib/advisory`)
- **Plain-English check-up first:** four traffic-light tiles (spread of risk, how bumpy, safety cushion, how you're doing), "what matters most", and "ideas to consider". The detailed committee memo, the assumptions and a jargon glossary sit underneath in collapsible sections.
- **Measured risk:** volatility, beta (against your benchmark) and correlations are calculated from the last year of real daily prices (at least 60 trading days needed). They fall back to built-in estimates when only simulated prices are available. **Assumptions & data** shows where every figure came from (measured, estimate, or yours), and you can override any holding's volatility, beta or expected return.
- The **offline quant engine** turns the metrics into findings from three desks (Macro & Allocation, Equity Research / Concentration Risk, Execution / Rebalancing) and an action ledger tagged **Watchlist / Rebalance / Hedge / Tax**, with money and share sizing. It flags things like single-theme concentration (for example AI compute and semiconductors), single-name weight, missing defensive assets, losers to re-underwrite, and home-currency exposure.
- The **live Claude memo** (`/api/advisory`) streams a narrative memo from Claude (`claude-opus-5-5`, adaptive thinking, server-side refusal fallback). The prompt passes the computed metrics as JSON and instructs the model to treat them as its *only* source of numbers. Memos are saved to the database.
- Every memo carries a disclaimer. This is educational analysis of your own data, not investment advice.

### Morning Desk (`src/lib/research`)
A terminal-style research page for your holdings, built from Yahoo Finance research data (free, no key; uses the same cookie and crumb handshake as yfinance). It includes:
- **Ticker tape** and **holdings monitor:** price, change, weight, market cap, forward P/E, 52-week range, consensus rating, mean target, upside, next earnings date, and your P&L.
- **Security detail:** price chart with your cost and the average target marked, valuation stats, analyst rating split, the low/mean/high target range, EPS and revenue estimates, and recent upgrades and downgrades.
- **News feed** across all holdings, plus a **catalyst calendar** of earnings and ex-dividend dates for the next 60 days.
- **Street projections:** what the portfolio would be worth at analysts' low, average and high targets.
- **Offline morning brief** (rules-based), plus an optional **AI morning note**: Claude with web search pulls the last 24–48h of news and macro events, and the note includes sources.

Research is cached for 6h and news for 30 min. When Yahoo is unreachable, the page falls back to the last saved copy and otherwise shows empty states. For offline development, `RESEARCH_FIXTURE_FILE` can point to a JSON file of Yahoo-shaped responses.

### Privacy View (`/portfolio/share`)
A minimal page with performance and holdings in **percentages only**: one headline return, a chart against SPY, QQQ and VT (1M / 3M / YTD / 1Y / all), each holding's % size and return since bought, sector mix, and monthly returns. There are two switches so figures can line up with your broker: **USD / MYR** (converted daily at the exchange rate, like moomoo's MYR view), and **Time-weighted / Simple**. Simple is money-weighted (Modified Dietz): profit ÷ money invested, with each deposit counted for the time it was in. The data is stripped of every amount, share count, price and cost on the server, so it's safe to screen-share. **Download snapshot** saves a single self-contained HTML file with the same content to send to friends.

### Monthly Investing Plan (`src/lib/plan`)
Holdings are sorted into groups with target shares: Core index fund 30%, Big tech 25%, AI chips 25%, Payments & other 15%, Cash 5%. All of them are editable, and you can move any holding to another group. Each month's budget goes only to groups below target, split by how far below they are; groups above target are paused and nothing is sold. Buys recorded this month count toward the budget automatically, and **Record buy** pre-fills the trade form. A projection shows how many months it takes to reach target at your budget, assuming flat prices.

### Grade maths (`src/lib/academics/calc.ts`)
These are the same formulas as a typical "banked marks" spreadsheet:
- module mark = Σ (assessment weight × mark); the weights within a module sum to 100
- overall = Σ (module credits ÷ session credits × module mark)
- **banked** = points already secured toward the overall
- **needed on rest** = (target − banked) ÷ weight still to come
- **best possible** = banked + weight to come; **projected** = the remaining work matches your average so far
- UK Honours bands: First ≥ 70, 2:1 ≥ 60, 2:2 ≥ 50, Third ≥ 40. Anything within 2 points of a boundary is flagged as borderline.
- The degree projection weights each session using session weights you configure.

The **what-if simulator** lets you drag hypothetical marks onto pending assessments. **Solve for target** fills them with the uniform mark you need.

---

## CSV import

Holdings → **Import CSV** accepts a file or pasted text. Headers are matched flexibly:

- **Holdings:** `Symbol, Name, Quantity, Average Cost, Currency` (plus optional `Asset Class, Sector, Geography`). Rows merge by ticker, or you can choose to replace all holdings.
- **Trades:** `Symbol, Side, Fill Qty, Fill Price, Fill Time, Currency, Status`. These match exports from moomoo, IBKR and Trading 212. moomoo's `Filled@Avg Price` column (`0.3824@265.12`) and fill times without a year are understood. Cancelled or failed orders are skipped, and fills already in the ledger are detected and skipped, so you can re-import overlapping history safely. Imported trades are added to the ledger and don't change your positions; import a positions export as holdings for that.

**Keeping in sync with moomoo:** in moomoo desktop, use the export icon on **Positions** (import as *Holdings → Merge*) and on **Order History** (import as *Trades*).

---

## Keyboard

| Keys | Action |
| --- | --- |
| `⌘K` / `Ctrl+K` | Command bar: record a trade or grade, add an application or focus task, navigate, refresh quotes, convene the committee, export |
| `G` then `O` / `P` / `A` / `T` / `G` / `M` / `S` | Go to Overview / Portfolio / Advisory / Trades / Grades / Master's / Settings |

---

## Project structure

```
prisma/
  schema.prisma          SQLite data model
  seed.ts                loads personal.json if present, else the demo dataset
  data/sample.ts         fictitious demo dataset
src/
  app/                   App Router pages + API routes (advisory stream, export, palette)
  components/            shell (sidebar, top bar, ⌘K, toasts), charts, module UIs
  lib/
    finance/             valuation, risk model, stress engine, snapshot loader
    market/              Yahoo → cache → mock provider chain, instrument reference data
    advisory/            quant IC engine + bundle loader
    academics/           grade maths
    applications/        urgency, readiness, action queue
    backup.ts            dataset schema, export & restore (shared with seed)
  server/actions/        server actions (zod-validated writes)
```

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the app |
| `npm run setup` | Create the DB schema and seed it |
| `npm run db:reset` | Wipe the DB and reseed |
| `npm run db:studio` | Browse tables in Prisma Studio |
| `npm run typecheck` | Strict TypeScript check |
| `npm run build && npm start` | Production build |
