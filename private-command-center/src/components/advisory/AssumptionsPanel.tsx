"use client";

import { RotateCcw } from "lucide-react";
import { useState, useTransition } from "react";

import { useToast } from "@/components/shell/toast";
import { Badge } from "@/components/ui/primitives";
import type { RiskSource } from "@/lib/market/reference";
import { cn } from "@/lib/utils";
import { setRiskOverrides } from "@/server/actions/portfolio";

export interface AssumptionRow {
  id: string;
  ticker: string;
  name: string;
  weight: number;
  vol: number;
  beta: number;
  expReturn: number;
  src: { vol: RiskSource; beta: RiskSource; expReturn: RiskSource };
  assumed: { vol: number; beta: number; expReturn: number };
  obs?: number;
}

const SRC_TONE: Record<RiskSource, "emerald" | "mist" | "gold"> = { measured: "emerald", assumed: "mist", override: "gold" };
const SRC_LABEL: Record<RiskSource, string> = { measured: "measured", assumed: "estimate", override: "yours" };

export function AssumptionsPanel({ rows, aiTheme, correlationSource }: { rows: AssumptionRow[]; aiTheme: string[]; correlationSource: string }) {
  return (
    <div>
      <div className="grid gap-4 px-5 pb-4 text-[13px] text-mist md:grid-cols-3">
        <Explain title="How bumpy (volatility)">How much the price typically swings in a year. 30% means a typical year could be roughly ±30%.</Explain>
        <Explain title="Moves with market (beta)">1.0 moves with the market; 1.5 tends to move 50% more; 0.5 half as much.</Explain>
        <Explain title="Expected yearly return">A long-run guess used only for the risk/return score. It can&apos;t be measured — set your own if you disagree.</Explain>
      </div>
      <div className="flex flex-wrap items-center gap-3 px-5 pb-3 text-[11px] text-fog">
        <span className="flex items-center gap-1.5"><Badge tone="emerald">measured</Badge> from the last year of real daily prices</span>
        <span className="flex items-center gap-1.5"><Badge tone="mist">estimate</Badge> built-in assumption (used when real history isn&apos;t available)</span>
        <span className="flex items-center gap-1.5"><Badge tone="gold">yours</Badge> your override</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="table-head">
            <tr>
              <th className="px-5 py-2.5 font-medium">Holding</th>
              <th className="px-3 py-2.5 text-right font-medium">Weight</th>
              <th className="px-3 py-2.5 font-medium">How bumpy</th>
              <th className="px-3 py-2.5 font-medium">Moves with market</th>
              <th className="px-3 py-2.5 font-medium">Expected yearly return</th>
              <th className="w-24" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Row key={r.id} r={r} />
            ))}
          </tbody>
        </table>
      </div>
      <div className="space-y-1.5 border-t border-hairline px-5 py-4 text-[12px] text-fog">
        <p>
          <span className="text-mist">Correlations</span> (whether holdings move together) are{" "}
          {correlationSource === "measured" ? "measured from real daily prices." : correlationSource === "mixed" ? "measured where a year of real prices exists, estimated otherwise." : "estimated from sector and style until real price history loads."}
        </p>
        <p>
          <span className="text-mist">AI compute & semis theme</span> is defined as: {aiTheme.join(", ")}.
        </p>
        <p>
          <span className="text-mist">Alert thresholds:</span> single stock above 18% = high, above 10% = medium; one theme above 45% = critical, above 30% = high; less than 3% in cash/bonds = no cushion.
        </p>
      </div>
    </div>
  );
}

function Explain({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-hairline bg-obsidian/40 p-3">
      <div className="mb-1 text-xs font-medium text-alabaster">{title}</div>
      {children}
    </div>
  );
}

function Row({ r }: { r: AssumptionRow }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [edit, setEdit] = useState(false);
  const [vol, setVol] = useState(r.src.vol === "override" ? (r.vol * 100).toFixed(1) : "");
  const [beta, setBeta] = useState(r.src.beta === "override" ? r.beta.toFixed(2) : "");
  const [er, setEr] = useState(r.src.expReturn === "override" ? (r.expReturn * 100).toFixed(1) : "");
  const hasOverride = r.src.vol === "override" || r.src.beta === "override" || r.src.expReturn === "override";

  const save = (vals: { vol: string; beta: string; expReturn: string }) =>
    start(async () => {
      const res = await setRiskOverrides(r.id, vals);
      toast(res);
      if (res.ok) setEdit(false);
    });

  return (
    <tr className="row align-top">
      <td className="px-5 py-3">
        <div className="font-medium">{r.ticker}</div>
        <div className="max-w-[180px] truncate text-xs text-fog">{r.name}</div>
      </td>
      <td className="num px-3 py-3 text-right text-mist">{(r.weight * 100).toFixed(1)}%</td>
      <td className="px-3 py-3">
        {edit ? (
          <Input value={vol} onChange={setVol} suffix="%" placeholder={(r.assumed.vol * 100).toFixed(0)} />
        ) : (
          <Cell value={`±${(r.vol * 100).toFixed(0)}%`} src={r.src.vol} hint={r.src.vol === "measured" ? `${r.obs ?? 0} trading days · estimate was ${(r.assumed.vol * 100).toFixed(0)}%` : undefined} />
        )}
      </td>
      <td className="px-3 py-3">
        {edit ? (
          <Input value={beta} onChange={setBeta} suffix="×" placeholder={r.assumed.beta.toFixed(2)} />
        ) : (
          <Cell value={`${r.beta.toFixed(2)}×`} src={r.src.beta} hint={r.src.beta === "measured" ? `estimate was ${r.assumed.beta.toFixed(2)}×` : undefined} />
        )}
      </td>
      <td className="px-3 py-3">
        {edit ? (
          <Input value={er} onChange={setEr} suffix="%" placeholder={(r.assumed.expReturn * 100).toFixed(1)} />
        ) : (
          <Cell value={`${(r.expReturn * 100).toFixed(1)}%`} src={r.src.expReturn} />
        )}
      </td>
      <td className="px-3 py-3 text-right">
        {edit ? (
          <div className="flex justify-end gap-1">
            <button className="btn-quiet h-7 text-xs" onClick={() => setEdit(false)} disabled={pending}>
              Cancel
            </button>
            <button className="btn-gold h-7 px-2.5 text-xs" onClick={() => save({ vol, beta, expReturn: er })} disabled={pending}>
              Save
            </button>
          </div>
        ) : (
          <div className="flex justify-end gap-1">
            {hasOverride && (
              <button title="Reset to automatic" className="btn-quiet h-7 px-1.5" onClick={() => save({ vol: "", beta: "", expReturn: "" })} disabled={pending}>
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
            <button className="btn-ghost h-7 px-2.5 text-xs" onClick={() => setEdit(true)}>
              Edit
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}

function Cell({ value, src, hint }: { value: string; src: RiskSource; hint?: string }) {
  return (
    <div title={hint}>
      <div className="flex items-center gap-2">
        <span className="num">{value}</span>
        <Badge tone={SRC_TONE[src]}>{SRC_LABEL[src]}</Badge>
      </div>
      {hint && <div className="mt-0.5 text-[11px] text-fog">{hint}</div>}
    </div>
  );
}

function Input({ value, onChange, suffix, placeholder }: { value: string; onChange: (v: string) => void; suffix: string; placeholder: string }) {
  return (
    <div className="flex items-center gap-1">
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={`auto (${placeholder})`} inputMode="decimal" className={cn("field num h-8 w-28 text-xs")} />
      <span className="text-xs text-fog">{suffix}</span>
    </div>
  );
}
