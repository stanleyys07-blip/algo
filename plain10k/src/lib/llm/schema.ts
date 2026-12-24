import { z } from "zod";

const citation = z.object({
  passageId: z.string().describe("The id attribute of the passage quoted"),
  quote: z.string().describe("Exact, continuous text copied from that passage: one or two sentences, no ellipses"),
});

export const OverviewSchema = z.object({
  bullets: z.array(z.object({ text: z.string(), citations: z.array(citation) })).describe("3 or 4 bullets on how the company makes money"),
  analogy: z.string().describe("One everyday analogy for the business model"),
  cash: z.object({ text: z.string().describe("Exactly 2 sentences"), citations: z.array(citation) }),
  debt: z.object({ text: z.string().describe("2 or 3 sentences"), citations: z.array(citation) }),
});

export const FindingsSchema = z.object({
  redFlags: z.array(z.object({ title: z.string(), text: z.string(), citations: z.array(citation) })).describe("The 3 most important, most important first"),
  changes: z
    .array(
      z.object({
        changeId: z.string(),
        title: z.string(),
        whyItMatters: z.string(),
        latestQuote: z.string().nullable().describe("Exact text from the latest side; null if the change has no latest side"),
        priorQuote: z.string().nullable().describe("Exact text from the prior side; null if the change has no prior side"),
      }),
    )
    .describe("Up to 5, most meaningful first"),
});

export type Overview = z.infer<typeof OverviewSchema>;
export type Findings = z.infer<typeof FindingsSchema>;
