// Yahoo Finance research client (fundamentals, analyst data, calendar, news).
//
// quoteSummary needs a session cookie + "crumb" token (the same handshake the
// popular yfinance library uses). News comes from the public search endpoint.
// Everything is cached in SQLite: research for 6h, news for 30 min.
//
// For offline development only, RESEARCH_FIXTURE_FILE may point to a JSON file
// of the form { "summary": { "META": <quoteSummary json> }, "news": { "META": <search json> } }.
import "server-only";

import { readFileSync } from "node:fs";

import { prisma } from "@/lib/db";
import { parseNews, parseSummary, type NewsItem, type Research } from "@/lib/research/parse";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const SUMMARY_TTL = 6 * 60 * 60 * 1000;
const NEWS_TTL = 30 * 60 * 1000;
const MODULES = [
  "price",
  "summaryDetail",
  "financialData",
  "defaultKeyStatistics",
  "calendarEvents",
  "recommendationTrend",
  "earningsTrend",
  "upgradeDowngradeHistory",
].join(",");

let session: { cookie: string; crumb: string; at: number } | null = null;

async function timedFetch(url: string, init: RequestInit = {}, ms = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store", headers: { "User-Agent": UA, ...(init.headers ?? {}) } });
  } finally {
    clearTimeout(t);
  }
}

async function getSession(force = false) {
  if (session && !force && Date.now() - session.at < 60 * 60 * 1000) return session;
  const r1 = await timedFetch("https://fc.yahoo.com", { redirect: "manual" });
  const cookies = (r1.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).filter(Boolean);
  if (!cookies.length) throw new Error("Yahoo did not return a session cookie");
  const cookie = cookies.join("; ");
  const r2 = await timedFetch("https://query2.finance.yahoo.com/v1/test/getcrumb", { headers: { Cookie: cookie } });
  const crumb = (await r2.text()).trim();
  if (!r2.ok || !crumb || crumb.includes("<")) throw new Error("Yahoo crumb request failed");
  session = { cookie, crumb, at: Date.now() };
  return session;
}

function fixture(kind: "summary" | "news", symbol: string): unknown | null {
  const file = process.env.RESEARCH_FIXTURE_FILE;
  if (!file) return null;
  try {
    const j = JSON.parse(readFileSync(file, "utf8")) as Record<string, Record<string, unknown>>;
    return j[kind]?.[symbol] ?? null;
  } catch {
    return null;
  }
}

async function cached<T>(key: string, ttl: number, force: boolean, load: () => Promise<{ data: T; source: string } | null>) {
  const row = await prisma.researchCache.findUnique({ where: { key } });
  if (row && !force && Date.now() - row.fetchedAt.getTime() < ttl) return { data: JSON.parse(row.payload) as T, source: row.source, fetchedAt: row.fetchedAt.toISOString(), stale: false };
  const fresh = await load().catch(() => null);
  if (fresh) {
    const fetchedAt = new Date();
    await prisma.researchCache.upsert({
      where: { key },
      update: { payload: JSON.stringify(fresh.data), source: fresh.source, fetchedAt },
      create: { key, payload: JSON.stringify(fresh.data), source: fresh.source, fetchedAt },
    });
    return { data: fresh.data, source: fresh.source, fetchedAt: fetchedAt.toISOString(), stale: false };
  }
  // Live failed: serve the last good copy if we have one.
  if (row) return { data: JSON.parse(row.payload) as T, source: row.source, fetchedAt: row.fetchedAt.toISOString(), stale: true };
  return null;
}

export async function getResearch(symbol: string, force = false) {
  return cached<Research>(`summary:${symbol}`, SUMMARY_TTL, force, async () => {
    const fx = fixture("summary", symbol);
    if (fx) {
      const p = parseSummary(symbol, fx);
      return p ? { data: p, source: "fixture" } : null;
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      const s = await getSession(attempt > 0);
      const url = `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=${MODULES}&crumb=${encodeURIComponent(s.crumb)}`;
      const res = await timedFetch(url, { headers: { Cookie: s.cookie, Accept: "application/json" } });
      if (res.status === 401 || res.status === 403) continue; // crumb expired → new session
      if (!res.ok) return null;
      const p = parseSummary(symbol, await res.json());
      return p ? { data: p, source: "yahoo" } : null;
    }
    return null;
  });
}

export async function getNews(symbol: string, force = false) {
  return cached<NewsItem[]>(`news:${symbol}`, NEWS_TTL, force, async () => {
    const fx = fixture("news", symbol);
    if (fx) return { data: parseNews(fx), source: "fixture" };
    const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(symbol)}&quotesCount=0&newsCount=8&enableFuzzyQuery=false`;
    const res = await timedFetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    return { data: parseNews(await res.json()), source: "yahoo" };
  });
}

/** Run async jobs with a concurrency limit (be gentle with the free endpoints). */
export async function pool<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}
