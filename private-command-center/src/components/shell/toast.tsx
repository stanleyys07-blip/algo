"use client";

import { CheckCircle2, AlertTriangle } from "lucide-react";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

import type { ActionResult } from "@/server/actions/portfolio";
import { cn } from "@/lib/utils";

type ToastItem = { id: number; ok: boolean; text: string };
const Ctx = createContext<(r: ActionResult | { ok: boolean; message?: string; error?: string }) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((r: { ok: boolean; message?: string; error?: string }) => {
    const text = r.ok ? r.message : r.error;
    if (!text) return;
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs, { id, ok: r.ok, text }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), r.ok ? 3200 : 6000);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[60] flex flex-col gap-2">
        {items.map((t) => (
          <div
            key={t.id}
            className={cn(
              "pointer-events-auto flex max-w-sm animate-fade-up items-start gap-2.5 rounded-lg border bg-slate-raised px-3.5 py-2.5 text-sm shadow-card",
              t.ok ? "border-hairline-strong" : "border-crimson/40",
            )}
          >
            {t.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-crimson" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
