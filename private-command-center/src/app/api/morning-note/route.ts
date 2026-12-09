// Streams an equity-research-style morning note on the user's holdings.
// Claude gets the desk data (prices, targets, estimates, catalysts, headlines)
// and a web search tool to pick up the last 24–48h of news and macro events.

import Anthropic from "@anthropic-ai/sdk";

import { aiEnabled } from "@/lib/advisory/load";
import { prisma } from "@/lib/db";
import { getDesk } from "@/lib/research/load";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SYSTEM = `You are a senior equity research analyst writing the morning note for one private investor who is a beginner.
You receive their holdings with prices, analyst targets, estimates, upcoming catalysts and recent headlines (JSON), and you can search the web.

Research:
- Use web search to check the most important news from the last 24–48 hours for their largest and most newsworthy holdings, plus this week's market-moving events (central bank meetings, inflation data, major earnings in their sectors). Prefer reputable financial sources.
- Use at most 6 searches. Focus on what could move THIS portfolio.

Ground rules:
- Portfolio facts (weights, prices, targets, dates) come only from the JSON. News and macro facts must come from your searches — never invent headlines, numbers or dates. If you couldn't confirm something, leave it out.
- Weights are decimals (0.204 = 20.4%). Money is in baseCurrency.
- If researchStatus says data is a fixture or stale, mention it once.

Style:
- Plain English for a beginner: short sentences, explain any jargon in brackets the first time (under 10 words).
- Be specific: name the ticker, the event, the date, and why it matters to them.
- Informational only — no buy/sell instructions.

Format (GitHub-flavoured Markdown), under ~550 words:
# Morning note — {weekday, date}
One sentence: the one thing that matters most today for this portfolio.
## Overnight & market backdrop
2–3 bullets.
## Your holdings in the news
Bullets, biggest positions first. Format: **TICKER** — what happened, why it matters.
## Catalysts ahead
Upcoming earnings / events from the JSON and your searches, with dates.
## What analysts think
2–3 bullets using targets, ratings and recent rating changes from the JSON.
## Watch today
2–3 short bullets.
End with one italic line: informational, not investment advice.`;

export async function POST() {
  if (!aiEnabled()) {
    return Response.json({ error: "ANTHROPIC_API_KEY is not set — the offline morning brief above is still available." }, { status: 503 });
  }
  const desk = await getDesk();
  const context = {
    date: new Date().toISOString(),
    baseCurrency: desk.snapshot.baseCurrency,
    homeCurrency: desk.snapshot.secondaryCurrency,
    researchStatus: desk.status.text,
    priceSource: desk.priceSource,
    nav: Math.round(desk.snapshot.totals.nav * 100) / 100,
    streetImpliedValue: { low: Math.round(desk.street.low), mean: Math.round(desk.street.mean), high: Math.round(desk.street.high), coveredWeight: desk.street.covered },
    holdings: desk.rows.map((r) => ({
      ticker: r.ticker,
      name: r.name,
      weight: Math.round(r.weight * 10000) / 10000,
      price: r.price,
      lastSessionChange: Math.round(r.dayChangePct * 10000) / 10000,
      unrealizedReturn: Math.round(r.unrealizedPct * 10000) / 10000,
      forwardPE: r.research?.forwardPE ?? null,
      targets: r.research ? { low: r.research.targetLow, mean: r.research.targetMean, high: r.research.targetHigh, analysts: r.research.analysts } : null,
      consensus: r.research?.recommendationKey ?? null,
      nextEarnings: r.research?.nextEarnings ?? null,
      estimates: r.research?.estimates.map((e) => ({ period: e.label, eps: e.epsAvg, epsGrowth: e.epsGrowth, revenueGrowth: e.revenueGrowth })) ?? [],
    })),
    catalysts: desk.catalysts,
    recentRatingChanges: desk.recentChanges.slice(0, 10),
    recentHeadlines: desk.feed.slice(0, 25).map((n) => ({ ticker: n.ticker, title: n.title, publisher: n.publisher, publishedAt: n.publishedAt })),
  };

  const client = new Anthropic();
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let text = "";
      const send = (s: string) => {
        text += s;
        controller.enqueue(encoder.encode(s));
      };
      try {
        const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [
          { role: "user", content: `Portfolio desk data (JSON):\n\n${JSON.stringify(context)}\n\nResearch and write today's morning note.` },
        ];
        const sources = new Map<string, string>();
        // Server-side web search can pause a long turn; continue it up to 3 times.
        for (let round = 0; round < 4; round++) {
          const msg = client.beta.messages.stream({
            model: process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5",
            max_tokens: 16000,
            thinking: { type: "adaptive" },
            output_config: { effort: "medium" },
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            system: SYSTEM,
            tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 6 }],
            messages,
          });
          for await (const event of msg) {
            if (event.type === "content_block_delta" && event.delta.type === "text_delta") send(event.delta.text);
          }
          const final = await msg.finalMessage();
          for (const block of final.content) {
            if (block.type === "text")
              for (const c of block.citations ?? []) if (c.type === "web_search_result_location" && c.url) sources.set(c.url, c.title ?? c.url);
          }
          if (final.stop_reason === "pause_turn") {
            messages.push({ role: "assistant", content: final.content });
            continue;
          }
          if (final.stop_reason === "refusal") send("\n\n> The model declined to complete this note. The offline brief above is still available.");
          if (final.stop_reason === "max_tokens") send("\n\n> Note truncated at the output limit.");
          break;
        }
        if (sources.size) send(`\n\n---\n**Sources**\n${[...sources].slice(0, 12).map(([url, title]) => `- [${title}](${url})`).join("\n")}\n`);
        if (text.trim()) await prisma.advisoryMemo.create({ data: { source: "MORNING", headline: text.split("\n").find((l) => l.trim() && !l.startsWith("#"))?.slice(0, 240) ?? "Morning note", content: text } });
      } catch (err) {
        let message = "Unexpected error while writing the note.";
        if (err instanceof Anthropic.AuthenticationError) message = "Anthropic API key was rejected — check ANTHROPIC_API_KEY.";
        else if (err instanceof Anthropic.RateLimitError) message = "Rate limited by the Anthropic API — try again shortly.";
        else if (err instanceof Anthropic.APIError) message = `Anthropic API error ${err.status ?? ""}: ${err.message}`;
        else if (err instanceof Error) message = err.message;
        send(`\n\n> **Morning note unavailable:** ${message}`);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
