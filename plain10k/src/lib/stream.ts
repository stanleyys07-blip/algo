import { UserError, type HealthCard, type StreamEvent } from "@/lib/types";

/** Server side: runs a job and sends its progress as one JSON object per line. */
export function streamCard(job: (progress: (message: string) => void) => Promise<HealthCard>): Response {
  const encoder = new TextEncoder();
  let open = true;
  const body = new ReadableStream({
    async start(controller) {
      // The reader may leave; the job still finishes so its result is cached.
      const send = (event: StreamEvent) => {
        if (open) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        const card = await job((message) => send({ type: "progress", message }));
        send({ type: "card", card });
      } catch (error) {
        if (!(error instanceof UserError)) console.error(error);
        send({ type: "error", message: error instanceof UserError ? error.message : "Something went wrong on our side. Please try again." });
      }
      if (open) controller.close();
      open = false;
    },
    cancel() {
      open = false;
    },
  });
  return new Response(body, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
}

/** Browser side: reads the lines back. */
export async function readStream(response: Response, onEvent: (event: StreamEvent) => void): Promise<void> {
  if (!response.ok || !response.body) throw new Error(`Unexpected response ${response.status}`);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += value ?? "";
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const line of lines) if (line) onEvent(JSON.parse(line) as StreamEvent);
    if (done) return;
  }
}
