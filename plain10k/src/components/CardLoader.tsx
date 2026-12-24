"use client";

import Link from "next/link";
import { useCallback, useEffect } from "react";
import { HealthCardView } from "./HealthCardView";
import { ErrorNote, ProgressNote } from "./Status";
import { useCardStream } from "./useCardStream";

export function CardLoader({ ticker }: { ticker: string }) {
  const { state, start } = useCardStream();
  const load = useCallback(() => void start("/api/analyze", JSON.stringify({ ticker })), [start, ticker]);
  useEffect(load, [load]);

  if (state.status === "done") return <HealthCardView card={state.card} onRetry={load} />;
  return (
    <div className="py-20">
      <h1 className="text-4xl sm:text-5xl">{ticker}</h1>
      <div className="mt-8 max-w-xl">
        {state.status === "error" ? (
          <>
            <ErrorNote message={state.message} />
            <div className="mt-5 flex gap-6 font-medium text-claret">
              <button onClick={load} className="underline underline-offset-4">Try again</button>
              <Link href="/" className="underline underline-offset-4">Look up another company</Link>
            </div>
          </>
        ) : (
          <ProgressNote message={state.status === "loading" ? state.message : "Getting started…"} />
        )}
      </div>
    </div>
  );
}
