"use client";

import { Plus, Trash2 } from "lucide-react";
import { useMemo, useState, useTransition } from "react";

import { openPalette } from "@/components/shell/CommandPalette";
import { useToast } from "@/components/shell/toast";
import { money, qty, signClass } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deleteTrade } from "@/server/actions/portfolio";

export interface TradeRow {
  id: string;
  ticker: string;
  side: string;
  quantity: number;
  price: number;
  fees: number;
  currency: string;
  realizedPnl: number | null;
  tradedAt: string;
  note: string | null;
}

export function TradesTable({ trades }: { trades: TradeRow[] }) {
  const [side, setSide] = useState<"ALL" | "BUY" | "SELL">("ALL");
  const [q, setQ] = useState("");
  const toast = useToast();
  const [, start] = useTransition();
  const rows = useMemo(
    () => trades.filter((t) => (side === "ALL" || t.side === side) && (!q || t.ticker.includes(q.toUpperCase()))),
    [trades, side, q],
  );
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        <div className="flex rounded-lg border border-hairline p-0.5">
          {(["ALL", "BUY", "SELL"] as const).map((s) => (
            <button key={s} onClick={() => setSide(s)} className={cn("rounded-md px-3 py-1 text-xs", side === s ? "bg-slate-hover text-gold" : "text-fog hover:text-alabaster")}>
              {s}
            </button>
          ))}
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ticker…" className="field num h-8 w-32 text-xs uppercase" />
        <div className="ml-auto flex gap-2">
          <a href="/api/export?format=csv&table=trades" className="btn-ghost h-8 text-xs">
            Export CSV
          </a>
          <button className="btn-gold h-8 text-xs" onClick={() => openPalette("trade")}>
            <Plus className="h-3.5 w-3.5" /> Record trade
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="table-head">
            <tr>
              <th className="px-5 py-2.5 font-medium">Date</th>
              <th className="px-3 py-2.5 font-medium">Side</th>
              <th className="px-3 py-2.5 font-medium">Ticker</th>
              <th className="px-3 py-2.5 text-right font-medium">Qty</th>
              <th className="px-3 py-2.5 text-right font-medium">Price</th>
              <th className="px-3 py-2.5 text-right font-medium">Amount</th>
              <th className="px-3 py-2.5 text-right font-medium">Realised</th>
              <th className="px-3 py-2.5 font-medium">Note</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} className="row group">
                <td className="num px-5 py-2.5 text-mist">{new Date(t.tradedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" })}</td>
                <td className={cn("px-3 text-xs font-medium", t.side === "BUY" ? "text-emerald" : "text-crimson")}>{t.side}</td>
                <td className="num px-3">{t.ticker}</td>
                <td className="num px-3 text-right text-mist">{qty(t.quantity)}</td>
                <td className="num px-3 text-right">{money(t.price, t.currency)}</td>
                <td className="num px-3 text-right">{money(t.quantity * t.price, t.currency)}</td>
                <td className={cn("num px-3 text-right", t.realizedPnl !== null ? signClass(t.realizedPnl) : "text-fog")}>
                  {t.realizedPnl !== null ? money(t.realizedPnl, t.currency, { sign: true }) : "—"}
                </td>
                <td className="max-w-[220px] truncate px-3 text-xs text-fog" title={t.note ?? ""}>
                  {t.note}
                </td>
                <td className="px-2">
                  <button
                    aria-label="Delete trade"
                    className="btn-quiet invisible h-7 px-1.5 hover:text-crimson group-hover:visible"
                    onClick={() => confirm("Remove this trade from the ledger? Positions are not changed.") && start(async () => toast(await deleteTrade(t.id)))}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <div className="py-10 text-center text-sm text-mist">No trades match.</div>}
      </div>
    </div>
  );
}
