"use client";

import { Check, Plus, X } from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";

import { useToast } from "@/components/shell/toast";
import { PILLARS } from "@/lib/types";
import { cn } from "@/lib/utils";
import { addFocusTask, deleteFocusTask, toggleFocusTask } from "@/server/actions/general";

const PILLAR_TONE: Record<string, string> = {
  PORTFOLIO: "text-gold",
  ACADEMICS: "text-sky",
  APPLICATIONS: "text-emerald",
  PERSONAL: "text-mist",
};

export function FocusList({ tasks }: { tasks: { id: string; title: string; pillar: string; done: boolean }[] }) {
  const toast = useToast();
  const [, start] = useTransition();
  const [optimistic, toggle] = useOptimistic(tasks, (state, id: string) => state.map((t) => (t.id === id ? { ...t, done: !t.done } : t)));
  const [title, setTitle] = useState("");
  const [pillar, setPillar] = useState<string>("ACADEMICS");
  const done = optimistic.filter((t) => t.done).length;

  return (
    <div>
      <div className="mb-3 flex items-center justify-between px-5">
        <span className="num text-xs text-mist">
          {done}/{optimistic.length} complete
        </span>
        <div className="h-1 w-24 overflow-hidden rounded-full bg-hairline">
          <div className="h-full bg-gold transition-all duration-500" style={{ width: `${optimistic.length ? (done / optimistic.length) * 100 : 0}%` }} />
        </div>
      </div>
      <ul className="px-2">
        {optimistic.map((t) => (
          <li key={t.id} className="group flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-slate-hover/60">
            <button
              aria-label={t.done ? "Mark not done" : "Mark done"}
              onClick={() =>
                start(async () => {
                  toggle(t.id);
                  const r = await toggleFocusTask(t.id);
                  if (!r.ok) toast(r);
                })
              }
              className={cn(
                "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition",
                t.done ? "border-gold bg-gold text-obsidian" : "border-hairline-strong hover:border-gold/60",
              )}
            >
              {t.done && <Check className="h-3 w-3" strokeWidth={3} />}
            </button>
            <span className={cn("flex-1 text-sm transition", t.done && "text-fog line-through decoration-fog/60")}>{t.title}</span>
            <span className={cn("text-[10px] uppercase tracking-[0.16em]", PILLAR_TONE[t.pillar])}>{t.pillar.slice(0, 4)}</span>
            <button
              aria-label="Delete"
              onClick={() => start(async () => toast(await deleteFocusTask(t.id)))}
              className="invisible text-fog hover:text-crimson group-hover:visible"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-2 flex gap-2 border-t border-hairline px-5 pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!title.trim()) return;
          start(async () => {
            const r = await addFocusTask({ title, pillar });
            toast(r);
            if (r.ok) setTitle("");
          });
        }}
      >
        <input value={title} onChange={(e) => setTitle(e.target.value)} className="field h-8 flex-1 text-[13px]" placeholder="Add a focus item…" />
        <select value={pillar} onChange={(e) => setPillar(e.target.value)} className="field h-8 w-28 text-xs">
          {PILLARS.map((p) => <option key={p}>{p}</option>)}
        </select>
        <button className="btn-ghost h-8 px-2" aria-label="Add">
          <Plus className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
