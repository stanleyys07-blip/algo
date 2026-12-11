"use client";

import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { useMemo, useState, useTransition } from "react";

import { useToast } from "@/components/shell/toast";
import { Modal } from "@/components/ui/client";
import { SourceDot } from "@/components/ui/primitives";
import type { Position } from "@/lib/finance/portfolio";
import { money, num, pct, qty, signClass } from "@/lib/format";
import { ASSET_CLASSES, CURRENCIES, GEOGRAPHIES, SECTORS } from "@/lib/types";
import { cn } from "@/lib/utils";
import { deleteHolding, importCsv, setManualPrice, upsertHolding } from "@/server/actions/portfolio";

type SortKey = "ticker" | "weight" | "marketValue" | "unrealized" | "unrealizedPct" | "dayChangePct";

export function HoldingsTable({ positions, base }: { positions: Position[]; base: string }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "weight", dir: -1 });
  const [editing, setEditing] = useState<Position | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const [filter, setFilter] = useState("");
  const toast = useToast();
  const [pending, start] = useTransition();

  const rows = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const xs = positions.filter((p) => !f || `${p.ticker} ${p.name} ${p.sector}`.toLowerCase().includes(f));
    return xs.sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      return (typeof av === "string" ? av.localeCompare(bv as string) : (av as number) - (bv as number)) * sort.dir;
    });
  }, [positions, sort, filter]);

  const Th = ({ k, children, right }: { k?: SortKey; children: React.ReactNode; right?: boolean }) => (
    <th className={cn("px-3 py-2.5 font-medium", right && "text-right")}>
      {k ? (
        <button
          className={cn("inline-flex items-center gap-1 hover:text-alabaster", sort.key === k && "text-gold")}
          onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? ((s.dir * -1) as 1 | -1) : -1 }))}
        >
          {children}
          {sort.key === k && (sort.dir === -1 ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
        </button>
      ) : (
        children
      )}
    </th>
  );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
        <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter positions…" className="field h-8 w-56 text-[13px]" />
        <div className="ml-auto flex gap-2">
          <button className="btn-ghost h-8 text-xs" onClick={() => setImporting(true)}>
            <Upload className="h-3.5 w-3.5" /> Import CSV
          </button>
          <button className="btn-gold h-8 text-xs" onClick={() => setEditing("new")}>
            <Plus className="h-3.5 w-3.5" /> Add holding
          </button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="table-head">
            <tr>
              <Th k="ticker">Instrument</Th>
              <th className="px-3 py-2.5 text-right font-medium">Qty</th>
              <th className="px-3 py-2.5 text-right font-medium">Avg cost</th>
              <th className="px-3 py-2.5 text-right font-medium">Price</th>
              <Th k="dayChangePct" right>Day</Th>
              <Th k="marketValue" right>Value ({base})</Th>
              <Th k="unrealized" right>Unrealised</Th>
              <Th k="unrealizedPct" right>Return</Th>
              <Th k="weight" right>Weight</Th>
              <th className="w-16" />
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="row group">
                <td className="px-3 py-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-hairline bg-obsidian font-mono text-[10px] text-gold">
                      {p.ticker.replace(/[-.].*$/, "").slice(0, 4)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-medium">
                        {p.ticker}
                        <span className="text-[10px] uppercase tracking-wider text-fog">{p.assetClass}</span>
                      </div>
                      <div className="truncate text-xs text-fog">
                        {p.name} · {p.sector}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="num px-3 text-right text-mist">{p.assetClass === "CASH" ? "—" : qty(p.quantity)}</td>
                <td className="num px-3 text-right text-mist">{p.assetClass === "CASH" ? "—" : money(p.avgCost, p.currency)}</td>
                <td className="px-3 text-right">
                  {p.assetClass === "CASH" ? (
                    <span className="num text-mist">—</span>
                  ) : (
                    <PriceCell p={p} onSave={(v) => start(async () => toast(await setManualPrice(p.id, v)))} disabled={pending} />
                  )}
                </td>
                <td className={cn("num px-3 text-right", signClass(p.dayChangePct))}>{p.assetClass === "CASH" ? "—" : pct(p.dayChangePct, { sign: true })}</td>
                <td className="num px-3 text-right">{money(p.marketValue, base)}</td>
                <td className={cn("num px-3 text-right", signClass(p.unrealized))}>{money(p.unrealized, base, { sign: true })}</td>
                <td className={cn("num px-3 text-right", signClass(p.unrealizedPct))}>{pct(p.unrealizedPct, { sign: true, decimals: 1 })}</td>
                <td className="px-3 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <div className="h-1 w-14 overflow-hidden rounded-full bg-hairline">
                      <div className={cn("h-full", p.weight > 0.15 ? "bg-crimson" : "bg-gold")} style={{ width: `${Math.min(100, p.weight * 400)}%` }} />
                    </div>
                    <span className="num w-12 text-right">{pct(p.weight, { decimals: 1 })}</span>
                  </div>
                </td>
                <td className="px-2 text-right">
                  <div className="invisible flex justify-end gap-0.5 group-hover:visible">
                    <button className="btn-quiet h-7 px-1.5" aria-label="Edit" onClick={() => setEditing(p)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      className="btn-quiet h-7 px-1.5 hover:text-crimson"
                      aria-label="Delete"
                      onClick={() => confirm(`Delete ${p.ticker}? Trades stay in the ledger.`) && start(async () => toast(await deleteHolding(p.id)))}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "Add holding" : `Edit ${editing?.ticker ?? ""}`} eyebrow="Holdings manager">
        {editing !== null && <HoldingForm initial={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      </Modal>
      <Modal open={importing} onClose={() => setImporting(false)} title="Import from CSV" eyebrow="Holdings manager" width="max-w-2xl">
        <CsvImporter onDone={() => setImporting(false)} />
      </Modal>
    </div>
  );
}

function PriceCell({ p, onSave, disabled }: { p: Position; onSave: (v: number | null) => void; disabled: boolean }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(String(num(p.price, 2)).replace(/,/g, ""));
  if (edit)
    return (
      <form
        className="flex justify-end gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(v.trim() === "" ? null : Number(v));
          setEdit(false);
        }}
      >
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={() => setEdit(false)} className="field num h-7 w-24 text-right text-xs" placeholder="auto" />
      </form>
    );
  return (
    <button
      disabled={disabled}
      onClick={() => setEdit(true)}
      title="Click to override price (leave empty for live)"
      className="num inline-flex items-center gap-1.5 rounded px-1 hover:bg-slate-hover"
    >
      <SourceDot source={p.priceSource} />
      {money(p.price, p.currency)}
      {p.manualPrice !== null && (
        <span
          role="button"
          className="text-[10px] text-gold hover:text-crimson"
          onClick={(e) => {
            e.stopPropagation();
            onSave(null);
          }}
        >
          ×
        </span>
      )}
    </button>
  );
}

function HoldingForm({ initial, onDone }: { initial: Position | null; onDone: () => void }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <form
      className="grid grid-cols-2 gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(e.currentTarget).entries());
        start(async () => {
          const r = await upsertHolding(initial?.id ?? null, v);
          toast(r);
          if (r.ok) onDone();
        });
      }}
    >
      <div>
        <label className="label">Ticker</label>
        <input name="ticker" required defaultValue={initial?.ticker} className="field num uppercase" placeholder="AAPL / VWRL.L / BTC-USD" />
      </div>
      <div>
        <label className="label">Name</label>
        <input name="name" required defaultValue={initial?.name} className="field" placeholder="Apple Inc." />
      </div>
      <div>
        <label className="label">Asset class</label>
        <select name="assetClass" defaultValue={initial?.assetClass ?? "EQUITY"} className="field">
          {ASSET_CLASSES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Sector</label>
        <select name="sector" defaultValue={initial?.sector ?? "Technology"} className="field">
          {SECTORS.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Geography</label>
        <select name="geography" defaultValue={initial?.geography ?? "US"} className="field">
          {GEOGRAPHIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Currency</label>
        <select name="currency" defaultValue={initial?.currency ?? "USD"} className="field">
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Quantity</label>
        <input name="quantity" type="number" step="any" min="0" required defaultValue={initial?.quantity} className="field num" />
      </div>
      <div>
        <label className="label">Avg cost / unit</label>
        <input name="avgCost" type="number" step="any" min="0" required defaultValue={initial?.avgCost} className="field num" />
      </div>
      <div>
        <label className="label">Manual price (optional)</label>
        <input name="manualPrice" type="number" step="any" min="0" defaultValue={initial?.manualPrice ?? ""} className="field num" placeholder="Live" />
      </div>
      <div>
        <label className="label">Notes</label>
        <input name="notes" className="field" placeholder="Thesis, target…" />
      </div>
      <div className="col-span-2 mt-2 flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button disabled={pending} className="btn-gold">
          {pending ? "Saving…" : "Save holding"}
        </button>
      </div>
    </form>
  );
}

function CsvImporter({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [kind, setKind] = useState<"holdings" | "trades">("holdings");
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [text, setText] = useState("");
  return (
    <div className="space-y-4">
      <p className="text-sm text-mist">
        Upload a broker export or paste CSV. Headers are matched flexibly — e.g. <span className="num text-alabaster">Symbol, Name, Quantity, Average Cost, Currency</span> for holdings, or{" "}
        <span className="num text-alabaster">Symbol, Side, Fill Qty, Fill Price, Fill Time, Status</span> for trades (moomoo, IBKR, Trading 212 style). Unfilled / cancelled orders are skipped.
      </p>
      <div className="flex flex-wrap gap-3">
        <select value={kind} onChange={(e) => setKind(e.target.value as "holdings" | "trades")} className="field w-40">
          <option value="holdings">Holdings</option>
          <option value="trades">Trades (ledger)</option>
        </select>
        {kind === "holdings" && (
          <select value={mode} onChange={(e) => setMode(e.target.value as "merge" | "replace")} className="field w-48">
            <option value="merge">Merge / update by ticker</option>
            <option value="replace">Replace all holdings</option>
          </select>
        )}
        <label className="btn-ghost cursor-pointer">
          <Upload className="h-4 w-4" /> Choose file
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={async (e) => setText((await e.target.files?.[0]?.text()) ?? "")} />
        </label>
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} className="field num h-auto py-2 text-xs" placeholder={"Symbol,Name,Quantity,Average Cost,Currency\nAAPL,Apple Inc.,10,185.50,USD"} />
      <div className="flex justify-end gap-2">
        <button className="btn-ghost" onClick={onDone}>
          Cancel
        </button>
        <button
          disabled={pending || !text.trim()}
          className="btn-gold"
          onClick={() =>
            start(async () => {
              const r = await importCsv(kind, text, mode);
              toast(r);
              if (r.ok) onDone();
            })
          }
        >
          {pending ? "Importing…" : "Import"}
        </button>
      </div>
    </div>
  );
}
