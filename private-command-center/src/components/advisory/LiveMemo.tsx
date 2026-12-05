"use client";

import { Loader2, Sparkles, Square } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { Badge } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

export function LiveMemo({ enabled, latest }: { enabled: boolean; latest: { content: string; createdAt: string } | null }) {
  const [text, setText] = useState<string>(latest?.content ?? "");
  const [status, setStatus] = useState<"idle" | "streaming" | "error">("idle");
  const [stamp, setStamp] = useState<string | null>(latest?.createdAt ?? null);
  const abortRef = useRef<AbortController | null>(null);
  const router = useRouter();
  const params = useSearchParams();

  const run = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setText("");
    setStatus("streaming");
    try {
      const res = await fetch("/api/advisory", { method: "POST", signal: ctrl.signal });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        setText(`> ${j.error}`);
        setStatus("error");
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        setText((t) => t + dec.decode(value, { stream: true }));
      }
      setStatus("idle");
      setStamp(new Date().toISOString());
      router.refresh();
    } catch (e) {
      if ((e as Error).name !== "AbortError") {
        setText((t) => t + `\n\n> Stream interrupted: ${(e as Error).message}`);
        setStatus("error");
      } else setStatus("idle");
    }
  }, [router]);

  useEffect(() => {
    if (enabled && params.get("run") === "1") run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline px-6 py-4">
        <div className="flex items-center gap-2">
          <Badge tone={enabled ? "gold" : "mist"} dot>
            {enabled ? "Claude · live" : "Offline"}
          </Badge>
          {stamp && status !== "streaming" && <span className="num text-[11px] text-fog">Last written {new Date(stamp).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>}
          {status === "streaming" && (
            <span className="flex items-center gap-1.5 text-xs text-gold">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Writing your check-up…
            </span>
          )}
        </div>
        {status === "streaming" ? (
          <button className="btn-ghost h-8 text-xs" onClick={() => abortRef.current?.abort()}>
            <Square className="h-3 w-3" /> Stop
          </button>
        ) : (
          <button className="btn-gold h-8 text-xs" onClick={run} disabled={!enabled} title={enabled ? "" : "Add ANTHROPIC_API_KEY to .env to enable"}>
            <Sparkles className="h-3.5 w-3.5" /> {text ? "Write a fresh check-up" : "Write my check-up"}
          </button>
        )}
      </div>
      <div className={cn("px-6 py-6 md:px-10", !text && "py-14")}>
        {text ? (
          <article className="memo mx-auto max-w-3xl">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
            {status === "streaming" && <span className="ml-0.5 inline-block h-4 w-1.5 animate-pulse bg-gold align-middle" />}
          </article>
        ) : (
          <div className="mx-auto max-w-md text-center">
            <div className="display text-2xl">{enabled ? "No AI check-up yet." : "AI check-ups are off."}</div>
            <p className="mt-2 text-sm text-mist">
              {enabled ? (
                "Claude reads your numbers (holdings, performance, risk and what-if results) and writes a short plain-English check-up — what\'s going well, what to watch, and ideas to consider. It only uses your data."
              ) : (
                <>
                  Add <code className="num text-gold">ANTHROPIC_API_KEY</code> to <code className="num text-gold">.env</code> and restart to enable live Claude memos. The quant memo above is always available offline.
                </>
              )}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
