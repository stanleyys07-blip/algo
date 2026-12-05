// Streams a live Investment Committee memo from Claude, grounded strictly in
// the quant engine's computed metrics. Falls back (HTTP 503) when no key is set
// so the UI can show the offline memo instead.

import Anthropic from "@anthropic-ai/sdk";

import { memoContext } from "@/lib/advisory/engine";
import { aiEnabled, getAdvisoryBundle } from "@/lib/advisory/load";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SYSTEM = `You are a friendly, experienced investment committee writing a short note to one private investor who is a beginner.
Your job is to help them understand their own portfolio and the few things that matter most — not to impress them.

Ground rules:
- The JSON you receive is the ONLY source of facts. Every number you cite must appear in it or be simple arithmetic on it. Never invent prices, news, earnings dates, analyst targets or macro data. If something is unknown, say so.
- Weights and returns in the JSON are decimals (0.204 = 20.4%). Money is in baseCurrency; where helpful also give the homeCurrency amount using fxUsdPerUnit.
- "actualAccount" is the real time-weighted performance reconstructed from the trade ledger; "backtest1yCurrentHoldings" holds today's quantities constant and is NOT the investor's actual return. Never confuse the two.
- Risk figures marked as measured come from real price history; others are estimates — say "roughly" for estimates.
- If price sources are "mock", say once that prices are simulated and figures are indicative.

Style:
- Plain English, short sentences, no jargon. If you must use a term (beta, volatility, correlation, diversification), explain it in brackets the first time in under 10 words.
- Round numbers sensibly (e.g. "about $455", "roughly 22%").
- Be warm but honest. Acknowledge what is going well before what to watch.
- Ideas are options to consider, not instructions. Never tell them to buy or sell a specific amount as advice; frame as "one option is…".

Format (GitHub-flavoured Markdown), under ~450 words:
# Your portfolio check-up
One sentence: the big picture.
## The short version
3 bullets: the most important things to know.
## What's going well
1–3 bullets.
## What to keep an eye on
2–4 bullets, most important first, each with why it matters in everyday terms.
## Ideas to consider
2–3 numbered ideas, each one sentence of what and one of why, with a rough size in money where it helps.
## If markets get rough
2–3 sentences using the stress scenarios: what a bad day/year could look like for this portfolio in money terms.
End with one short italic line: this is educational, based only on your data, and not personal financial advice.`;

export async function POST() {
  if (!aiEnabled()) {
    return Response.json({ error: "ANTHROPIC_API_KEY is not set — showing the offline quant memo instead." }, { status: 503 });
  }

  const bundle = await getAdvisoryBundle();
  const context = memoContext(bundle);
  const client = new Anthropic();
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let text = "";
      try {
        const msg = client.beta.messages.stream({
          model: process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5",
          max_tokens: 16000,
          thinking: { type: "adaptive" },
          output_config: { effort: "high" },
          // Server-side refusal fallback: the API re-routes a declined request automatically.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          system: SYSTEM,
          messages: [
            {
              role: "user",
              content: `Client: ${bundle.settings.ownerName}. Address the memo to them by name.\n\nPortfolio data (JSON):\n\n${JSON.stringify(context)}\n\nWrite the committee memo now.`,
            },
          ],
        });

        for await (const event of msg) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            text += event.delta.text;
            controller.enqueue(encoder.encode(event.delta.text));
          }
        }
        const final = await msg.finalMessage();
        if (final.stop_reason === "refusal") {
          const note = "\n\n> The model declined to complete this memo. The offline quant memo remains available.";
          text += note;
          controller.enqueue(encoder.encode(note));
        } else if (final.stop_reason === "max_tokens") {
          const note = "\n\n> Memo truncated at the output limit.";
          text += note;
          controller.enqueue(encoder.encode(note));
        }
        if (text.trim()) {
          await prisma.advisoryMemo.create({
            data: { source: "CLAUDE", headline: extractHeadline(text) ?? bundle.memo.headline, content: text },
          });
        }
      } catch (err) {
        let message = "Unexpected error while generating the memo.";
        if (err instanceof Anthropic.AuthenticationError) message = "Anthropic API key was rejected — check ANTHROPIC_API_KEY.";
        else if (err instanceof Anthropic.RateLimitError) message = "Rate limited by the Anthropic API — try again shortly.";
        else if (err instanceof Anthropic.APIError) message = `Anthropic API error ${err.status ?? ""}: ${err.message}`;
        else if (err instanceof Error) message = err.message;
        controller.enqueue(encoder.encode(`\n\n> **Live memo unavailable:** ${message}`));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}

function extractHeadline(md: string) {
  const m = md.match(/^#\s.*\n+([^\n#][^\n]+)/m);
  return m?.[1]?.replace(/[*_]/g, "").trim().slice(0, 240);
}
