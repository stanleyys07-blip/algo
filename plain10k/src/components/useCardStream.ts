"use client";

import { useCallback, useRef, useState } from "react";
import { readStream } from "@/lib/stream";
import type { HealthCard } from "@/lib/types";

type State =
  | { status: "idle" }
  | { status: "loading"; message: string }
  | { status: "error"; message: string }
  | { status: "done"; card: HealthCard };

export function useCardStream() {
  const [state, setState] = useState<State>({ status: "idle" });
  const latest = useRef(0);

  const start = useCallback(async (url: string, body: BodyInit) => {
    const run = ++latest.current;
    let finished = false;
    const update = (next: State) => {
      if (run === latest.current) setState(next);
    };
    update({ status: "loading", message: "Getting started…" });
    try {
      await readStream(await fetch(url, { method: "POST", body }), (event) => {
        if (event.type === "progress") return update({ status: "loading", message: event.message });
        finished = true;
        update(event.type === "card" ? { status: "done", card: event.card } : { status: "error", message: event.message });
      });
    } catch {
      // A dropped connection is reported below, like a stream that ends early.
    }
    if (!finished) update({ status: "error", message: "The connection dropped before we finished. Please try again." });
  }, []);

  return { state, start };
}
