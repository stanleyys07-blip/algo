import { readCache, writeCache } from "@/lib/cache";
import { UserError } from "@/lib/types";

const GAP_MS = 150; // under the SEC's limit of 10 requests a second
let lane: Promise<unknown> = Promise.resolve();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function userAgent(): string {
  const value = process.env.SEC_USER_AGENT?.trim();
  if (!value || !value.includes("@")) {
    throw new UserError(
      'The SEC asks apps to identify themselves. Set SEC_USER_AGENT in .env.local to an app name and contact email, like "Plain10K you@yourdomain".',
    );
  }
  return value;
}

async function request(url: string): Promise<string> {
  const headers = { "User-Agent": userAgent() };
  for (let attempt = 0; ; attempt++) {
    let response: Response | null = null;
    try {
      response = await fetch(url, { headers, signal: AbortSignal.timeout(60_000), cache: "no-store" });
    } catch {
      // Network failure or timeout: retried below.
    }
    if (response?.ok) return response.text();
    if (response?.status === 404) throw new UserError("The SEC has no file at the address we expected for this company.");
    if (response?.status === 403) {
      throw new UserError("The SEC refused our request. Check that SEC_USER_AGENT has a real contact email, then try again in a few minutes.");
    }
    if (attempt >= 3) throw new UserError("The SEC's website is not responding right now. Please try again shortly.");
    await sleep(1000 * 2 ** attempt);
  }
}

/** Fetches from the SEC one request at a time, with a disk cache. */
export async function secFetch(url: string, maxAgeMs = Infinity, cacheKey = url): Promise<string> {
  const cached = await readCache(cacheKey, maxAgeMs);
  if (cached !== null) return cached;
  const mine = lane.then(() => request(url));
  lane = mine.catch(() => undefined).then(() => sleep(GAP_MS));
  const body = await mine;
  await writeCache(cacheKey, body);
  return body;
}
