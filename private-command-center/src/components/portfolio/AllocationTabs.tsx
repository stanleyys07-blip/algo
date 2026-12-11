"use client";

import { useState } from "react";

import { Donut } from "@/components/charts/charts";
import type { Slice } from "@/lib/finance/portfolio";
import { cn } from "@/lib/utils";

const TABS = [
  ["sector", "Sector"],
  ["assetClass", "Asset class"],
  ["geography", "Geography"],
  ["currency", "Currency"],
] as const;

export function AllocationTabs({ allocation, currency, nav }: { allocation: Record<(typeof TABS)[number][0], Slice[]>; currency: string; nav: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("sector");
  return (
    <div>
      <div className="mb-5 flex gap-1 rounded-lg border border-hairline p-0.5">
        {TABS.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={cn("flex-1 rounded-md px-2 py-1 text-xs transition", tab === k ? "bg-slate-hover text-gold" : "text-fog hover:text-alabaster")}>
            {l}
          </button>
        ))}
      </div>
      <Donut data={allocation[tab]} currency={currency} centerLabel="NAV" centerValue={nav} height={200} stacked />
    </div>
  );
}
