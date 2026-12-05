"use server";

import Papa from "papaparse";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { getPortfolioSnapshot } from "@/lib/finance/load";
import { TICKER_PROFILE } from "@/lib/market/reference";
import { ASSET_CLASSES } from "@/lib/types";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

const num = z.coerce.number().finite();
const optNum = z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().finite().nullable());

const holdingSchema = z.object({
  ticker: z.string().trim().min(1).max(20).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1).max(120),
  assetClass: z.enum(ASSET_CLASSES),
  sector: z.string().trim().min(1),
  geography: z.string().trim().min(1),
  currency: z.string().trim().length(3).transform((s) => s.toUpperCase()),
  quantity: num.nonnegative(),
  avgCost: num.nonnegative(),
  manualPrice: optNum,
  notes: z.string().trim().max(500).optional().nullable(),
});

function refresh() {
  revalidatePath("/", "layout");
}

function fail(e: unknown): ActionResult {
  if (e instanceof z.ZodError) return { ok: false, error: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
}

export async function upsertHolding(id: string | null, input: unknown): Promise<ActionResult> {
  try {
    const data = holdingSchema.parse(input);
    if (id) await prisma.holding.update({ where: { id }, data });
    else await prisma.holding.create({ data });
    refresh();
    return { ok: true, message: `${data.ticker} saved` };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteHolding(id: string): Promise<ActionResult> {
  try {
    await prisma.holding.delete({ where: { id } });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setManualPrice(id: string, price: number | null): Promise<ActionResult> {
  try {
    await prisma.holding.update({ where: { id }, data: { manualPrice: price } });
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const tradeSchema = z.object({
  ticker: z.string().trim().min(1).transform((s) => s.toUpperCase()),
  side: z.enum(["BUY", "SELL"]),
  quantity: num.positive(),
  price: num.positive(),
  fees: optNum.transform((v) => v ?? 0),
  currency: z.string().trim().length(3).transform((s) => s.toUpperCase()).default("USD"),
  tradedAt: z.coerce.date().default(() => new Date()),
  note: z.string().trim().max(300).optional().nullable(),
  // For new tickers on BUY:
  name: z.string().trim().optional(),
  assetClass: z.enum(ASSET_CLASSES).optional(),
  sector: z.string().trim().optional(),
  geography: z.string().trim().optional(),
});

/**
 * Records a trade and updates the position with average-cost accounting
 * (buys re-average cost; sells realise P&L against current average cost).
 */
export async function recordTrade(input: unknown): Promise<ActionResult> {
  try {
    const t = tradeSchema.parse(input);
    const msg = await prisma.$transaction(async (tx) => {
      const h = await tx.holding.findUnique({ where: { ticker: t.ticker } });
      if (t.side === "BUY") {
        if (h) {
          const qty = h.quantity + t.quantity;
          const avgCost = (h.quantity * h.avgCost + t.quantity * t.price + t.fees) / qty;
          await tx.holding.update({ where: { id: h.id }, data: { quantity: qty, avgCost } });
          await tx.trade.create({ data: { ...strip(t), holdingId: h.id } });
        } else {
          const nh = await tx.holding.create({
            data: {
              ticker: t.ticker,
              name: t.name || t.ticker,
              assetClass: t.assetClass ?? "EQUITY",
              sector: t.sector || "Diversified",
              geography: t.geography || "US",
              currency: t.currency,
              quantity: t.quantity,
              avgCost: (t.quantity * t.price + t.fees) / t.quantity,
            },
          });
          await tx.trade.create({ data: { ...strip(t), holdingId: nh.id } });
        }
        return `Bought ${t.quantity} ${t.ticker}`;
      }
      if (!h || h.quantity + 1e-9 < t.quantity) throw new Error(`Cannot sell ${t.quantity} ${t.ticker}: position is ${h?.quantity ?? 0}`);
      const realizedPnl = t.quantity * (t.price - h.avgCost) - t.fees;
      const qty = Math.max(0, h.quantity - t.quantity);
      await tx.holding.update({ where: { id: h.id }, data: { quantity: qty < 1e-9 ? 0 : qty } });
      await tx.trade.create({ data: { ...strip(t), realizedPnl, holdingId: h.id } });
      return `Sold ${t.quantity} ${t.ticker} · realised ${realizedPnl >= 0 ? "+" : ""}${realizedPnl.toFixed(2)} ${t.currency}`;
    });
    refresh();
    return { ok: true, message: msg };
  } catch (e) {
    return fail(e);
  }
}

function strip(t: z.infer<typeof tradeSchema>) {
  return { ticker: t.ticker, side: t.side, quantity: t.quantity, price: t.price, fees: t.fees, currency: t.currency, tradedAt: t.tradedAt, note: t.note ?? null };
}

/** Risk-model overrides; inputs in percent (vol, expected return) and plain number (beta). Blank = automatic. */
export async function setRiskOverrides(id: string, input: { vol?: string; beta?: string; expReturn?: string }): Promise<ActionResult> {
  try {
    const parse = (v: string | undefined, scale: number, lo: number, hi: number, label: string) => {
      if (v === undefined || v.trim() === "") return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(`${label} must be between ${lo} and ${hi}`);
      return n / scale;
    };
    const h = await prisma.holding.update({
      where: { id },
      data: {
        volOverride: parse(input.vol, 100, 0, 300, "Volatility (%)"),
        betaOverride: parse(input.beta, 1, -3, 5, "Beta"),
        expReturnOverride: parse(input.expReturn, 100, -50, 100, "Expected return (%)"),
      },
    });
    refresh();
    return { ok: true, message: `Assumptions for ${h.ticker} saved` };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteTrade(id: string): Promise<ActionResult> {
  try {
    await prisma.trade.delete({ where: { id } });
    refresh();
    return { ok: true, message: "Trade removed from ledger (position unchanged)" };
  } catch (e) {
    return fail(e);
  }
}

export async function refreshQuotes(): Promise<ActionResult> {
  try {
    const s = await getPortfolioSnapshot({ force: true });
    refresh();
    const live = (s.sources.yahoo ?? 0) + (s.sources.cache ?? 0);
    return { ok: true, message: live ? `Refreshed ${live} live quotes` : "Live quotes unavailable — using simulated prices" };
  } catch (e) {
    return fail(e);
  }
}

// ───────────────────────────── CSV import ─────────────────────────────
// Header aliases cover generic exports and common broker formats (e.g. moomoo, IBKR, Trading 212).

const ALIASES: Record<string, string[]> = {
  ticker: ["ticker", "symbol", "code", "instrument", "stock code"],
  name: ["name", "description", "security", "stock name", "company"],
  side: ["side", "action", "direction", "buy/sell", "type"],
  quantity: ["quantity", "qty", "fill qty", "filled qty", "shares", "units", "no. of shares", "position", "order qty"],
  price: ["price", "fill price", "avg price", "average price", "execution price", "price / share", "t. price", "current price"],
  avgCost: ["avg cost", "average cost", "avgcost", "cost basis", "cost price", "average cost price", "diluted cost"],
  currency: ["currency", "ccy", "currency (price / share)"],
  date: ["date", "time", "fill time", "trade date", "datetime", "date/time", "order time"],
  status: ["status", "order status"],
  assetClass: ["asset class", "assetclass", "asset type", "class"],
  sector: ["sector"],
  geography: ["geography", "region", "country", "market", "markets"],
  fees: ["fees", "commission", "fee", "comm/fee", "total fees"],
};

function mapRow(row: Record<string, string>) {
  const lower = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.trim().toLowerCase(), (v ?? "").toString().trim()]));
  const get = (key: keyof typeof ALIASES) => {
    for (const a of ALIASES[key]) if (lower[a] !== undefined && lower[a] !== "") return lower[a];
    return undefined;
  };
  const n = (s?: string) => {
    if (s === undefined || /^-+$/.test(s)) return undefined;
    const v = Number(s.replace(/[,$£€+\s]/g, "").replace(/@.*$/, ""));
    return Number.isFinite(v) ? v : undefined;
  };
  // moomoo / Futu order history: "Filled@Avg Price" = "0.3824@265.12"
  const filledAt = lower["filled@avg price"] ?? lower["filled@avg. price"];
  const fm = filledAt?.match(/^([\d.,]+)\s*@\s*([\d.,]+)/);
  const filled = fm ? { qty: Number(fm[1].replace(/,/g, "")), price: Number(fm[2].replace(/,/g, "")) } : null;
  return {
    ticker: get("ticker")?.toUpperCase(),
    name: get("name"),
    side: get("side")?.toUpperCase(),
    quantity: filled ? filled.qty : n(get("quantity")),
    price: filled ? filled.price : n(get("price")),
    avgCost: n(get("avgCost")),
    currency: get("currency")?.toUpperCase(),
    date: get("date"),
    status: get("status")?.toLowerCase(),
    assetClass: get("assetClass")?.toUpperCase(),
    sector: get("sector"),
    geography: ((g) => (g === "MY" || g === "HK" || g === "SG" || g === "CN" ? "Asia Pacific" : g === "US" ? "US" : g))(get("geography")),
    fees: lower["platform fees"] !== undefined ? n(lower["total"]) : n(get("fees")),
  };
}

/** Offset (minutes) of an IANA zone at a given instant, e.g. America/New_York → -300 / -240. */
function zoneOffset(zone: string, at: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return (asUtc - at.getTime()) / 60000;
}

function parseDate(s?: string) {
  if (!s) return new Date();
  const zone = /\s(ET|EST|EDT)$/i.test(s) ? "America/New_York" : /\s(MYT)$/i.test(s) ? "Asia/Kuala_Lumpur" : /\s(HKT)$/i.test(s) ? "Asia/Hong_Kong" : null;
  const d = parseLocal(s.replace(/\s(ET|EST|EDT|MYT|HKT|SGT)$/i, "").trim());
  if (!zone) return d;
  // parseLocal read the wall-clock time as if it were UTC; shift by the zone's offset.
  const wall = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());
  return new Date(wall - zoneOffset(zone, new Date(wall)) * 60000);
}

function parseLocal(input: string) {
  let cleaned = input;
  // Broker "Fill Time" often omits the year ("Nov 25 10:00:44"): assume the most recent such date.
  if (!/\b\d{4}\b/.test(cleaned)) {
    const now = new Date();
    const withYear = (y: number) => new Date(cleaned.replace(/^([A-Za-z]{3,9}\s+\d{1,2})/, `$1 ${y}`));
    const d0 = withYear(now.getFullYear());
    if (!Number.isNaN(d0.getTime())) return d0.getTime() > now.getTime() + 86_400_000 ? withYear(now.getFullYear() - 1) : d0;
    cleaned = `${cleaned} ${now.getFullYear()}`;
  }
  const d = new Date(cleaned);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

export async function importCsv(kind: "holdings" | "trades", csv: string, mode: "merge" | "replace" = "merge"): Promise<ActionResult> {
  try {
    const parsed = Papa.parse<Record<string, string>>(csv.trim(), { header: true, skipEmptyLines: true });
    if (parsed.errors.length && !parsed.data.length) throw new Error(parsed.errors[0].message);
    const rows = parsed.data.map(mapRow);
    let count = 0;
    let skipped = 0;
    let duplicates = 0;
    const touched = new Set<string>();

    if (kind === "holdings") {
      if (mode === "replace") await prisma.holding.deleteMany();
      for (const r of rows) {
        if (!r.ticker || !r.quantity || !Number.isFinite(r.quantity)) {
          skipped++;
          continue;
        }
        const prof = TICKER_PROFILE[r.ticker];
        const explicitClass = (ASSET_CLASSES as readonly string[]).includes(r.assetClass ?? "") ? r.assetClass! : undefined;
        const assetClass = explicitClass ?? prof?.assetClass ?? (r.ticker.endsWith("-USD") ? "CRYPTO" : "EQUITY");
        const currency = r.currency && r.currency.length === 3 ? r.currency : "USD";
        const existing = await prisma.holding.findUnique({ where: { ticker: r.ticker } });
        if (existing) {
          // Broker exports rarely carry classification: only overwrite what the file actually provides.
          await prisma.holding.update({
            where: { id: existing.id },
            data: {
              quantity: r.quantity,
              avgCost: r.avgCost ?? r.price ?? existing.avgCost,
              currency,
              ...(r.name ? { name: r.name } : {}),
              ...(explicitClass ? { assetClass: explicitClass } : {}),
              ...(r.sector ? { sector: r.sector } : {}),
              ...(r.geography ? { geography: r.geography } : {}),
            },
          });
        } else {
          await prisma.holding.create({
            data: {
              ticker: r.ticker,
              name: r.name || prof?.name || r.ticker,
              assetClass,
              sector: r.sector || prof?.sector || (assetClass === "CRYPTO" ? "Digital Assets" : "Diversified"),
              geography: r.geography || prof?.geography || "US",
              currency,
              quantity: r.quantity,
              avgCost: r.avgCost ?? r.price ?? 0,
            },
          });
        }
        count++;
      }
    } else {
      // Trades are appended to the ledger only; positions are not modified (import holdings separately).
      for (const r of rows) {
        const side = r.side?.startsWith("S") ? "SELL" : r.side?.startsWith("B") ? "BUY" : null;
        const okStatus = !r.status || r.status.includes("fill") || r.status.includes("exec") || r.status.includes("done");
        if (!r.ticker || !side || !r.quantity || !r.price || !okStatus) {
          skipped++;
          continue;
        }
        const tradedAt = parseDate(r.date);
        const qtyAbs = Math.abs(r.quantity);
        // Skip fills already in the ledger (same ticker/side/day, qty and price within rounding).
        const dayStart = new Date(tradedAt);
        dayStart.setHours(0, 0, 0, 0);
        const dupes = await prisma.trade.findMany({
          where: { ticker: r.ticker, side, tradedAt: { gte: new Date(dayStart.getTime() - 86_400_000), lt: new Date(dayStart.getTime() + 2 * 86_400_000) } },
        });
        if (dupes.some((d) => Math.abs(d.quantity - qtyAbs) < 1e-4 && Math.abs(d.price - r.price!) / r.price! < 0.002)) {
          duplicates++;
          continue;
        }
        const h = await prisma.holding.findUnique({ where: { ticker: r.ticker } });
        await prisma.trade.create({
          data: {
            ticker: r.ticker,
            side,
            quantity: Math.abs(r.quantity),
            price: r.price,
            fees: r.fees ?? 0,
            currency: r.currency && r.currency.length === 3 ? r.currency : "USD",
            tradedAt,
            holdingId: h?.id ?? null,
            realizedPnl: null, // recomputed below by replaying the ledger
            note: "Imported from CSV",
          },
        });
        touched.add(r.ticker);
        count++;
      }
    }
    if (kind === "trades" && touched.size) await recomputeRealized([...touched]);
    refresh();
    return {
      ok: true,
      message: `Imported ${count} ${kind}${duplicates ? ` · ${duplicates} already in ledger` : ""}${skipped ? ` · skipped ${skipped} unfilled/invalid row(s)` : ""}`,
    };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Replays each ticker's fills in time order with average-cost accounting and
 * stores realised P&L on every sell. Sells of lots bought before the ledger
 * starts get null (unknown cost basis).
 */
async function recomputeRealized(tickers: string[]) {
  for (const ticker of tickers) {
    const trades = await prisma.trade.findMany({ where: { ticker }, orderBy: { tradedAt: "asc" } });
    let qty = 0;
    let cost = 0;
    for (const t of trades) {
      if (t.side === "BUY") {
        qty += t.quantity;
        cost += t.quantity * t.price;
        continue;
      }
      if (qty <= 1e-9) {
        if (t.realizedPnl !== null) await prisma.trade.update({ where: { id: t.id }, data: { realizedPnl: null } });
        continue;
      }
      const sold = Math.min(t.quantity, qty);
      const avg = cost / qty;
      const realized = sold * (t.price - avg);
      cost -= avg * sold;
      qty -= sold;
      if (qty < 1e-9) (qty = 0), (cost = 0);
      await prisma.trade.update({ where: { id: t.id }, data: { realizedPnl: Math.round(realized * 100) / 100 } });
    }
  }
}
