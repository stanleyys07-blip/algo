import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { UserError } from "@/lib/types";
import { SYSTEM } from "./prompts";

export function modelName(): string {
  const model = process.env.ANTHROPIC_MODEL?.trim();
  if (!model) throw new UserError("Explanations need a Claude model. Set ANTHROPIC_MODEL in .env.local.");
  return model;
}

/** One structured request. The filing text is cached, so a retry costs far less than the first try. */
async function ask<T>(schema: z.ZodType<T>, filing: string, task: string): Promise<T> {
  const client = new Anthropic();
  const message = await client.beta.messages
    .stream({
      model: modelName(),
      max_tokens: 32_000,
      system: SYSTEM,
      // If a safety filter wrongly declines a filing, the API retries on another model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: zodOutputFormat(schema) },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: filing, cache_control: { type: "ephemeral" } },
            { type: "text", text: task },
          ],
        },
      ],
    })
    .finalMessage();
  if (message.stop_reason !== "end_turn") throw new Error(`Claude stopped early: ${message.stop_reason}`);
  const text = message.content.findLast((block) => block.type === "text");
  return schema.parse(JSON.parse(text?.text ?? ""));
}

/**
 * Asks, checks, and if anything failed the checks asks once more with the
 * problems listed. Returns the attempts in order; the caller picks per section.
 */
export async function askChecked<T, R>(
  schema: z.ZodType<T>,
  filing: string,
  task: string,
  check: (answer: T) => { data: R; problems: string[] },
): Promise<{ data: R; problems: string[] }[]> {
  const attempts: { data: R; problems: string[] }[] = [];
  let failure: unknown;
  let request = task;
  for (let i = 0; i < 2; i++) {
    try {
      const attempt = check(await ask(schema, filing, request));
      attempts.push(attempt);
      if (attempt.problems.length === 0) break;
      request = `${task}\n\nAn earlier answer failed these checks. Avoid them:\n${attempt.problems.map((p) => `- ${p}`).join("\n")}`;
    } catch (error) {
      failure = error;
      // The SDK has already retried what can be retried, such as overload.
      if (error instanceof Anthropic.APIError || error instanceof UserError) break;
    }
  }
  if (attempts.length === 0) throw failure;
  return attempts;
}

export function explainFailure(error: unknown): string {
  if (error instanceof UserError) return error.message;
  if (error instanceof Anthropic.AuthenticationError || (error instanceof Error && /api.?key|authentication method/i.test(error.message))) {
    return "Explanations need a working Anthropic API key. Set ANTHROPIC_API_KEY in .env.local.";
  }
  if (error instanceof Anthropic.NotFoundError) return "The model set in ANTHROPIC_MODEL was not found.";
  if (error instanceof Anthropic.RateLimitError) return "Claude is busy right now. Please try again in a minute.";
  if (error instanceof Anthropic.APIConnectionError) return "We could not reach Claude. Check the connection and try again.";
  return "Claude could not finish this section. Please try again.";
}
