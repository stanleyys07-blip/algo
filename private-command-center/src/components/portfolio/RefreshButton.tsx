"use client";

import { RefreshCw } from "lucide-react";
import { useTransition } from "react";

import { useToast } from "@/components/shell/toast";
import { cn } from "@/lib/utils";
import { refreshQuotes } from "@/server/actions/portfolio";

export function RefreshButton() {
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <button className="btn-ghost h-9 text-xs" disabled={pending} onClick={() => start(async () => toast(await refreshQuotes()))}>
      <RefreshCw className={cn("h-3.5 w-3.5", pending && "animate-spin")} /> {pending ? "Refreshing…" : "Refresh quotes"}
    </button>
  );
}
