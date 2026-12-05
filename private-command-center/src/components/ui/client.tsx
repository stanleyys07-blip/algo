"use client";

import { X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { MS_DAY } from "@/lib/format";
import { cn } from "@/lib/utils";

export function Modal({
  open,
  onClose,
  title,
  eyebrow,
  children,
  width = "max-w-lg",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  eyebrow?: string;
  children: ReactNode;
  width?: string;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open || !mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 pt-[10vh] backdrop-blur-sm" onMouseDown={onClose}>
      <div className={cn("card w-full animate-scale-in border-hairline-strong bg-slate-raised", width)} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal>
        <div className="flex items-start justify-between border-b border-hairline px-5 py-4">
          <div>
            {eyebrow && <div className="eyebrow text-gold/80">{eyebrow}</div>}
            <h2 className="display mt-1 text-2xl">{title}</h2>
          </div>
          <button className="btn-quiet h-8" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** Live countdown badge; ticks every second when < 2 days, else every minute. */
export function Countdown({ to, done, compact }: { to: string | Date; done?: boolean; compact?: boolean }) {
  const target = new Date(to).getTime();
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const ms = target - Date.now() < 2 * MS_DAY ? 1000 : 60_000;
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [target]);

  if (done)
    return <span className="num inline-flex items-center rounded-md border border-emerald/30 bg-emerald-soft px-1.5 py-0.5 text-[11px] text-emerald">Submitted</span>;
  if (now === null) return <span className="num inline-block h-5 w-16 rounded-md bg-slate-raised" />;

  const diff = target - now;
  const abs = Math.abs(diff);
  const d = Math.floor(abs / MS_DAY);
  const h = Math.floor((abs % MS_DAY) / 3_600_000);
  const m = Math.floor((abs % 3_600_000) / 60_000);
  const s = Math.floor((abs % 60_000) / 1000);
  const tone =
    diff < 0 ? "border-crimson/40 bg-crimson-soft text-crimson" : diff < 7 * MS_DAY ? "border-crimson/35 bg-crimson-soft text-crimson" : diff < 21 * MS_DAY ? "border-amber/30 bg-amber-soft text-amber" : "border-hairline-strong bg-slate-raised text-mist";
  let text: string;
  if (diff < 0) text = d > 0 ? `${d}d overdue` : `${h}h overdue`;
  else if (d >= 2) text = compact ? `${d}d` : `${d}d ${h}h`;
  else text = `${d * 24 + h}h ${String(m).padStart(2, "0")}m${compact ? "" : ` ${String(s).padStart(2, "0")}s`}`;
  return <span className={cn("num inline-flex items-center whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px]", tone)}>{text}</span>;
}

export function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!now) return <span className="num w-40" />;
  const ny = now.toLocaleTimeString("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit" });
  const ldn = now.toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });
  const kl = now.toLocaleTimeString("en-GB", { timeZone: "Asia/Kuala_Lumpur", hour: "2-digit", minute: "2-digit" });
  const nyParts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "numeric", hour12: false }).formatToParts(now);
  const wd = nyParts.find((p) => p.type === "weekday")?.value;
  const mins = Number(nyParts.find((p) => p.type === "hour")?.value) * 60 + Number(nyParts.find((p) => p.type === "minute")?.value);
  const open = wd !== "Sat" && wd !== "Sun" && mins >= 570 && mins < 960;
  return (
    <div className="num hidden items-center gap-4 text-xs text-mist lg:flex">
      <span className="flex items-center gap-1.5">
        <span className={cn("h-1.5 w-1.5 rounded-full", open ? "bg-emerald" : "bg-fog")} />
        NYSE {open ? "open" : "closed"}
      </span>
      <span>NY {ny}</span>
      <span>LDN {ldn}</span>
      <span>KL {kl}</span>
    </div>
  );
}
