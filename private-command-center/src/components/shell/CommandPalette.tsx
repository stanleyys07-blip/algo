"use client";

import {
  ArrowLeftRight,
  BookOpenCheck,
  CornerDownLeft,
  Download,
  GraduationCap,
  ListChecks,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";

import { NAV_LINKS } from "@/components/shell/Sidebar";
import { useToast } from "@/components/shell/toast";
import { toInputDate } from "@/lib/format";
import { ASSET_CLASSES, CHECKLIST_CATEGORIES, PILLARS } from "@/lib/types";
import { cn } from "@/lib/utils";
import { setMark } from "@/server/actions/academics";
import { upsertChecklistItem } from "@/server/actions/applications";
import { addFocusTask } from "@/server/actions/general";
import { recordTrade, refreshQuotes } from "@/server/actions/portfolio";

type Mode = "root" | "trade" | "grade" | "focus" | "appTask";
export interface TradePrefill {
  ticker?: string;
  side?: "BUY" | "SELL";
  quantity?: number;
  price?: number;
  note?: string;
}

interface PaletteData {
  tickers: { ticker: string; name: string; currency: string }[];
  pendingAssessments: { id: string; label: string; mark: number | null }[];
  applications: { id: string; label: string }[];
}

interface Command {
  id: string;
  label: string;
  hint?: string;
  icon: LucideIcon;
  group: string;
  run: () => void;
}

export function useCommandPalette() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("root");
  const [prefill, setPrefill] = useState<TradePrefill | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMode("root");
        setPrefill(null);
        setOpen((o) => !o);
      }
    };
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent).detail as { mode: Mode; prefill?: TradePrefill };
      setMode(d?.mode ?? "root");
      setPrefill(d?.prefill ?? null);
      setOpen(true);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-palette", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("open-palette", onOpen);
    };
  }, []);
  return { open, setOpen, mode, setMode, prefill };
}

export function openPalette(mode: Mode = "root", prefill?: TradePrefill) {
  window.dispatchEvent(new CustomEvent("open-palette", { detail: { mode, prefill } }));
}

export function CommandPalette() {
  const { open, setOpen, mode, setMode, prefill } = useCommandPalette();
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [data, setData] = useState<PaletteData | null>(null);
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  // "G then X" navigation chords
  useEffect(() => {
    let armed = false;
    let timer: ReturnType<typeof setTimeout>;
    const map: Record<string, string> = { o: "/", p: "/portfolio", a: "/portfolio/advisory", l: "/portfolio/plan", d: "/portfolio/desk", v: "/portfolio/share", t: "/portfolio/trades", g: "/academics", m: "/applications", i: "/internships", s: "/settings" };
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (armed && map[k]) {
        router.push(map[k]);
        armed = false;
        return;
      }
      if (k === "g") {
        armed = true;
        clearTimeout(timer);
        timer = setTimeout(() => (armed = false), 900);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setSel(0);
    fetch("/api/palette")
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ tickers: [], pendingAssessments: [], applications: [] }));
    setTimeout(() => inputRef.current?.focus(), 10);
  }, [open, mode]);

  const close = useCallback(() => {
    setOpen(false);
    setMode("root");
  }, [setOpen, setMode]);

  const commands: Command[] = useMemo(
    () => [
      { id: "trade", label: "Record a trade", hint: "Buy / sell · updates position", icon: ArrowLeftRight, group: "Quick add", run: () => setMode("trade") },
      { id: "grade", label: "Record a grade", hint: "Enter a mark for an assessment", icon: BookOpenCheck, group: "Quick add", run: () => setMode("grade") },
      { id: "apptask", label: "Add application task", hint: "Checklist item with due date", icon: GraduationCap, group: "Quick add", run: () => setMode("appTask") },
      { id: "focus", label: "Add to today's focus", hint: "Daily checklist", icon: Target, group: "Quick add", run: () => setMode("focus") },
      ...NAV_LINKS.map((n) => ({ id: n.href, label: `Go to ${n.label}`, hint: n.key, icon: n.icon, group: "Navigate", run: () => (router.push(n.href), close()) })),
      {
        id: "refresh",
        label: "Refresh market quotes",
        icon: RefreshCw,
        group: "Actions",
        run: () =>
          start(async () => {
            toast(await refreshQuotes());
            close();
          }),
      },
      { id: "memo", label: "Convene the Advisory Committee", hint: "Generate IC memo", icon: Sparkles, group: "Actions", run: () => (router.push("/portfolio/advisory?run=1"), close()) },
      { id: "export", label: "Download JSON backup", icon: Download, group: "Actions", run: () => (window.location.href = "/api/export?format=json", close()) },
      { id: "checklists", label: "Next 7 days action queue", icon: ListChecks, group: "Navigate", run: () => (router.push("/applications#queue"), close()) },
    ],
    [router, close, setMode, toast],
  );

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? commands.filter((c) => (c.label + " " + c.group + " " + (c.hint ?? "")).toLowerCase().includes(s)) : commands;
  }, [q, commands]);

  if (!open) return null;

  const onRootKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") (e.preventDefault(), setSel((s) => Math.min(s + 1, filtered.length - 1)));
    else if (e.key === "ArrowUp") (e.preventDefault(), setSel((s) => Math.max(s - 1, 0)));
    else if (e.key === "Enter") filtered[sel]?.run();
    else if (e.key === "Escape") close();
  };

  const finish = (r: { ok: boolean; message?: string; error?: string }) => {
    toast(r);
    if (r.ok) {
      close();
      router.refresh();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-[12vh] backdrop-blur-sm" onMouseDown={close}>
      <div className="card w-full max-w-xl animate-scale-in overflow-hidden border-hairline-strong bg-slate-raised" onMouseDown={(e) => e.stopPropagation()}>
        {mode === "root" ? (
          <>
            <div className="flex items-center gap-3 border-b border-hairline px-4">
              <Search className="h-4 w-4 text-fog" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => (setQ(e.target.value), setSel(0))}
                onKeyDown={onRootKey}
                placeholder="Type a command — trade, grade, task, go to…"
                className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-fog"
              />
              <span className="kbd">esc</span>
            </div>
            <div className="max-h-[52vh] overflow-y-auto p-2">
              {filtered.length === 0 && <div className="px-3 py-8 text-center text-sm text-mist">No matching commands</div>}
              {filtered.map((c, i) => {
                const showGroup = i === 0 || filtered[i - 1].group !== c.group;
                const Icon = c.icon;
                return (
                  <div key={c.id}>
                    {showGroup && <div className="px-3 pb-1 pt-3 text-[10px] uppercase tracking-[0.2em] text-fog">{c.group}</div>}
                    <button
                      onMouseEnter={() => setSel(i)}
                      onClick={c.run}
                      disabled={pending}
                      className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm", sel === i ? "bg-slate-hover text-alabaster" : "text-mist")}
                    >
                      <Icon className={cn("h-4 w-4", sel === i ? "text-gold" : "text-fog")} strokeWidth={1.6} />
                      <span className="flex-1">{c.label}</span>
                      {c.hint && <span className="text-xs text-fog">{c.hint}</span>}
                      {sel === i && <CornerDownLeft className="h-3.5 w-3.5 text-fog" />}
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div className="p-5">
            <button className="eyebrow mb-3 text-gold/80 hover:text-gold" onClick={() => setMode("root")}>
              ← Commands
            </button>
            {mode === "trade" && <TradeForm data={data} prefill={prefill} pending={pending} onSubmit={(v) => start(async () => finish(await recordTrade(v)))} />}
            {mode === "grade" && <GradeForm data={data} pending={pending} onSubmit={(id, mark) => start(async () => finish(await setMark(id, mark)))} />}
            {mode === "focus" && <FocusForm pending={pending} onSubmit={(v) => start(async () => finish(await addFocusTask(v)))} />}
            {mode === "appTask" && <AppTaskForm data={data} pending={pending} onSubmit={(v) => start(async () => finish(await upsertChecklistItem(null, v)))} />}
          </div>
        )}
      </div>
    </div>
  );
}

function formValues(e: React.FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget).entries()) as Record<string, string>;
}

function TradeForm({ data, prefill, pending, onSubmit }: { data: PaletteData | null; prefill: TradePrefill | null; pending: boolean; onSubmit: (v: Record<string, string>) => void }) {
  const [ticker, setTicker] = useState(prefill?.ticker ?? "");
  const known = data?.tickers.find((t) => t.ticker === ticker.toUpperCase());
  return (
    <form onSubmit={(e) => onSubmit(formValues(e))} className="space-y-4">
      <h2 className="display text-2xl">Record a trade</h2>
      {prefill && <p className="-mt-2 text-xs text-fog">Pre-filled from your monthly plan — change quantity and price to your actual fill.</p>}
      {prefill?.note && <input type="hidden" name="note" value={prefill.note} />}
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2 grid grid-cols-[1fr_auto] gap-3">
          <div>
            <label className="label">Ticker</label>
            <input name="ticker" list="pal-tickers" required autoFocus className="field num uppercase" value={ticker} onChange={(e) => setTicker(e.target.value)} placeholder="NVDA" />
            <datalist id="pal-tickers">{data?.tickers.map((t) => <option key={t.ticker} value={t.ticker}>{t.name}</option>)}</datalist>
          </div>
          <div>
            <label className="label">Side</label>
            <div className="flex h-9 rounded-lg border border-hairline p-0.5">
              {["BUY", "SELL"].map((s) => (
                <label key={s} className="relative flex-1">
                  <input type="radio" name="side" value={s} defaultChecked={s === (prefill?.side ?? "BUY")} className="peer sr-only" />
                  <span className="flex h-full cursor-pointer items-center rounded-md px-3 text-xs text-fog peer-checked:bg-slate-hover peer-checked:text-gold">{s}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
        <div>
          <label className="label">Quantity</label>
          <input name="quantity" type="number" step="any" min="0" required className="field num" placeholder="0.25" defaultValue={prefill?.quantity ? +prefill.quantity.toFixed(4) : undefined} />
        </div>
        <div>
          <label className="label">Price</label>
          <input name="price" type="number" step="any" min="0" required className="field num" placeholder="0.00" defaultValue={prefill?.price ? +prefill.price.toFixed(2) : undefined} />
        </div>
        <div>
          <label className="label">Fees</label>
          <input name="fees" type="number" step="any" min="0" className="field num" placeholder="0.00" />
        </div>
        <div>
          <label className="label">Currency</label>
          <input name="currency" className="field num uppercase" defaultValue={known?.currency ?? "USD"} key={known?.currency} maxLength={3} />
        </div>
        <div className="col-span-2">
          <label className="label">Trade date</label>
          <input name="tradedAt" type="datetime-local" className="field num" defaultValue={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)} />
        </div>
        {!known && ticker.length > 0 && (
          <div className="col-span-2 grid grid-cols-2 gap-3 rounded-lg border border-dashed border-hairline-strong p-3">
            <div className="col-span-2 text-xs text-mist">New position — tell us a little about it.</div>
            <input name="name" className="field" placeholder="Name (e.g. Apple Inc.)" />
            <select name="assetClass" className="field" defaultValue="EQUITY">
              {ASSET_CLASSES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <input name="sector" className="field" placeholder="Sector (e.g. Technology)" />
            <input name="geography" className="field" placeholder="Geography (e.g. US)" defaultValue="US" />
          </div>
        )}
      </div>
      <button disabled={pending} className="btn-gold w-full">{pending ? "Recording…" : "Record trade"}</button>
    </form>
  );
}

function GradeForm({ data, pending, onSubmit }: { data: PaletteData | null; pending: boolean; onSubmit: (id: string, mark: number | null) => void }) {
  return (
    <form
      onSubmit={(e) => {
        const v = formValues(e);
        onSubmit(v.assessment, v.mark === "" ? null : Number(v.mark));
      }}
      className="space-y-4"
    >
      <h2 className="display text-2xl">Record a grade</h2>
      <div>
        <label className="label">Assessment</label>
        <select name="assessment" required className="field" autoFocus>
          {data?.pendingAssessments.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
              {a.mark !== null ? ` (currently ${a.mark}%)` : ""}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="label">Mark (out of 100)</label>
        <input name="mark" type="number" step="0.1" min="0" max="100" required className="field num" placeholder="72" />
      </div>
      <button disabled={pending} className="btn-gold w-full">{pending ? "Saving…" : "Save mark"}</button>
    </form>
  );
}

function FocusForm({ pending, onSubmit }: { pending: boolean; onSubmit: (v: Record<string, string>) => void }) {
  return (
    <form onSubmit={(e) => onSubmit(formValues(e))} className="space-y-4">
      <h2 className="display text-2xl">Add to today&apos;s focus</h2>
      <input name="title" required autoFocus className="field" placeholder="e.g. Econometrics past paper (2h)" />
      <select name="pillar" className="field" defaultValue="ACADEMICS">
        {PILLARS.map((p) => <option key={p}>{p}</option>)}
      </select>
      <button disabled={pending} className="btn-gold w-full">Add</button>
    </form>
  );
}

function AppTaskForm({ data, pending, onSubmit }: { data: PaletteData | null; pending: boolean; onSubmit: (v: Record<string, string>) => void }) {
  return (
    <form onSubmit={(e) => onSubmit(formValues(e))} className="space-y-4">
      <h2 className="display text-2xl">Add application task</h2>
      <select name="applicationId" required className="field" autoFocus>
        {data?.applications.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
      </select>
      <input name="label" required className="field" placeholder="e.g. Chase Referee 2" />
      <div className="grid grid-cols-2 gap-3">
        <select name="category" className="field" defaultValue="OTHER">
          {CHECKLIST_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        <input name="dueDate" type="date" className="field num" defaultValue={toInputDate(new Date(Date.now() + 3 * 86_400_000))} />
      </div>
      <input name="detail" className="field" placeholder="Detail (optional)" />
      <button disabled={pending} className="btn-gold w-full">Add task</button>
    </form>
  );
}
