import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function Card({ className, children, as: Tag = "section" }: { className?: string; children: ReactNode; as?: "section" | "div" | "article" }) {
  return <Tag className={cn("card", className)}>{children}</Tag>;
}

export function CardHeader({
  eyebrow,
  title,
  icon: Icon,
  right,
  className,
}: {
  eyebrow?: string;
  title?: ReactNode;
  icon?: LucideIcon;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4 px-5 pt-5", className)}>
      <div className="min-w-0">
        {eyebrow && (
          <div className="eyebrow flex items-center gap-2">
            {Icon && <Icon className="h-3.5 w-3.5 text-gold/80" strokeWidth={1.75} />}
            {eyebrow}
          </div>
        )}
        {title && <h3 className="mt-1.5 truncate text-[15px] font-medium text-alabaster">{title}</h3>}
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

export function PageHeader({ eyebrow, title, subtitle, right }: { eyebrow: string; title: ReactNode; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-6 animate-fade-up">
      <div>
        <div className="eyebrow text-gold/80">{eyebrow}</div>
        <h1 className="display mt-2 text-[42px] leading-none md:text-5xl">{title}</h1>
        {subtitle && <p className="mt-3 max-w-2xl text-sm text-mist">{subtitle}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </header>
  );
}

type Tone = "gold" | "emerald" | "crimson" | "amber" | "sky" | "mist";

const TONES: Record<Tone, string> = {
  gold: "border-gold/30 bg-gold-soft text-gold",
  emerald: "border-emerald/30 bg-emerald-soft text-emerald",
  crimson: "border-crimson/35 bg-crimson-soft text-crimson",
  amber: "border-amber/30 bg-amber-soft text-amber",
  sky: "border-sky/30 bg-sky-soft text-sky",
  mist: "border-hairline-strong bg-slate-raised text-mist",
};

export function Badge({ tone = "mist", children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-4", TONES[tone], className)}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone,
  size = "md",
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "pos" | "neg" | "gold";
  size?: "sm" | "md" | "lg";
}) {
  return (
    <div className="min-w-0">
      <div className="eyebrow">{label}</div>
      <div
        className={cn(
          "num mt-1.5 truncate",
          size === "lg" ? "text-[34px] leading-none" : size === "md" ? "text-xl" : "text-base",
          tone === "pos" && "text-emerald",
          tone === "neg" && "text-crimson",
          tone === "gold" && "text-gold",
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-1 text-xs text-mist">{sub}</div>}
    </div>
  );
}

export function Progress({ value, tone = "gold", className }: { value: number; tone?: "gold" | "emerald" | "crimson" | "sky" | "amber"; className?: string }) {
  const color = { gold: "bg-gold", emerald: "bg-emerald", crimson: "bg-crimson", sky: "bg-sky", amber: "bg-amber" }[tone];
  return (
    <div className={cn("h-1 w-full overflow-hidden rounded-full bg-hairline", className)}>
      <div className={cn("h-full rounded-full transition-[width] duration-700 ease-out", color)} style={{ width: `${Math.max(0, Math.min(100, value * 100))}%` }} />
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="mb-3 rounded-full border border-hairline p-3">
        <Icon className="h-5 w-5 text-gold/70" strokeWidth={1.5} />
      </div>
      <div className="text-sm font-medium">{title}</div>
      {children && <div className="mt-1 max-w-sm text-sm text-mist">{children}</div>}
    </div>
  );
}

export function SourceDot({ source }: { source: string }) {
  const map: Record<string, { c: string; t: string }> = {
    yahoo: { c: "bg-emerald", t: "Live (Yahoo, delayed)" },
    cache: { c: "bg-sky", t: "Cached quote" },
    mock: { c: "bg-amber", t: "Simulated price" },
    manual: { c: "bg-gold", t: "Manual override" },
    cash: { c: "bg-mist", t: "Cash" },
    cost: { c: "bg-fog", t: "No quote — at cost" },
  };
  const s = map[source] ?? map.cost;
  return <span title={s.t} className={cn("inline-block h-1.5 w-1.5 shrink-0 rounded-full", s.c)} />;
}
