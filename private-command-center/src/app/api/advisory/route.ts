// Streams a live Investment Committee memo from Claude, grounded strictly in
// the quant engine's computed metrics. Falls back (HTTP 503) when no key is set
// so the UI can show the offline memo instead.

import Anthropic from "@anthropic-ai/sdk";

import { memoContext } from "@/lib/advisory/engine";
import { aiEnabled, getAdvisoryBundle } from "@/lib/advisory/load";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SYSTEM = `You are the Investment Committee of a bulge-bracket private wealth desk, writing for one private client.
Three senior desks contribute, in this order:
1. Macro & Asset Allocation Strategist
2. Equity Research / Concentration Risk Officer
3. Portfolio Execution / Rebalancing Advisor

Ground rules:
- The JSON you receive is the ONLY source of facts. Every number you cite must appear in it or be simple arithmetic on it. Never invent prices, news, earnings dates, analyst targets or macro data. If something is unknown, say so.
- Weights and returns in the JSON are decimals (0.204 = 20.4%). Money is in baseCurrency unless stated.
- "actualAccount" is the real time-weighted performance reconstructed from the trade ledger; "backtest1yCurrentHoldings" holds today's quantities constant and is NOT the client's actual return. Never confuse the two.
- Price sources marked "mock" are simulated; if any position uses them, note that figures are indicative.
- Be direct and specific to these holdings. Prefer sizing in money and shares. No generic filler.
- You may refine or disagree with the quantFindings, but explain why using the data.

Format (GitHub-flavoured Markdown):
# Investment Committee Memo
A one-line **Committee view**.
## Executive Summary — 3–5 bullets.
## 1 · Macro & Asset Allocation
## 2 · Equity Research & Concentration Risk
## 3 · Execution & Rebalancing
## Action Ledger — a table with columns: Action (Watchlist / Rebalance / Hedge / Tax), Instrument, Sizing, Rationale.
## Scenario Lens — one short paragraph on the stress results.
End with a short italic disclaimer that this is educational, not investment advice.
Keep it under ~900 words.`;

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
  const m = md.match(/\*\*Committee view\*\*[:\s—-]*([^\n]+)/i);
  return m?.[1]?.trim().slice(0, 240);
}
