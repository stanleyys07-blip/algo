import { analyzeTicker } from "@/lib/analyze";
import { streamCard } from "@/lib/stream";
import { UserError } from "@/lib/types";

export const maxDuration = 300;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { ticker?: unknown } | null;
  return streamCard(async (progress) => {
    if (typeof body?.ticker !== "string") throw new UserError("Please enter a stock ticker.");
    return analyzeTicker(body.ticker, progress);
  });
}
