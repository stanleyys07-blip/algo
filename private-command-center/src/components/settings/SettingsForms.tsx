"use client";

import { Upload } from "lucide-react";
import { useTransition } from "react";

import { useToast } from "@/components/shell/toast";
import { CURRENCIES } from "@/lib/types";
import { restoreBackup, rollForwardFocus, updateSettings } from "@/server/actions/general";

export function ProfileForm({ s }: { s: { ownerName: string; secondaryCurrency: string; benchmark: string; riskFreeRate: number; degreeTitle: string; institution: string } }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <form
      className="grid grid-cols-2 gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(e.currentTarget).entries());
        start(async () => toast(await updateSettings({ ...v, riskFreeRate: Number(v.riskFreeRate) / 100 })));
      }}
    >
      <div>
        <label className="label">Name / salutation</label>
        <input name="ownerName" defaultValue={s.ownerName} className="field" />
      </div>
      <div>
        <label className="label">Home currency (display)</label>
        <select name="secondaryCurrency" defaultValue={s.secondaryCurrency} className="field">
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Benchmark</label>
        <select name="benchmark" defaultValue={s.benchmark} className="field">
          <option value="SPY">S&amp;P 500 (SPY)</option>
          <option value="VT">FTSE All-World (VT)</option>
          <option value="QQQ">Nasdaq-100 (QQQ)</option>
        </select>
      </div>
      <div>
        <label className="label">Risk-free rate (%)</label>
        <input name="riskFreeRate" type="number" step="0.01" defaultValue={(s.riskFreeRate * 100).toFixed(2)} className="field num" />
      </div>
      <div>
        <label className="label">Degree</label>
        <input name="degreeTitle" defaultValue={s.degreeTitle} className="field" />
      </div>
      <div>
        <label className="label">Institution</label>
        <input name="institution" defaultValue={s.institution} className="field" />
      </div>
      <div className="col-span-2 flex justify-between pt-2">
        <button type="button" className="btn-ghost text-xs" onClick={() => start(async () => toast(await rollForwardFocus()))}>
          Roll unfinished focus tasks to today
        </button>
        <button disabled={pending} className="btn-gold">{pending ? "Saving…" : "Save preferences"}</button>
      </div>
    </form>
  );
}

export function RestoreForm() {
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <label className="btn-ghost cursor-pointer">
      <Upload className="h-4 w-4" /> {pending ? "Restoring…" : "Restore from JSON backup"}
      <input
        type="file"
        accept="application/json,.json"
        className="sr-only"
        disabled={pending}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          if (!confirm("Restore replaces ALL current holdings, trades, grades and applications with the backup. Continue?")) return;
          const text = await file.text();
          start(async () => toast(await restoreBackup(text)));
          e.target.value = "";
        }}
      />
    </label>
  );
}
