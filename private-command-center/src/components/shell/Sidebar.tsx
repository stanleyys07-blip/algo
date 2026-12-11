"use client";

import { BookOpenCheck, Briefcase, CalendarCheck, EyeOff, MonitorDot, BriefcaseBusiness, CandlestickChart, GraduationCap, LayoutDashboard, Landmark, ScrollText, Settings2 } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Executive Overview", icon: LayoutDashboard, key: "G O" },
  { section: "Portfolio" },
  { href: "/portfolio/desk", label: "Morning Desk", icon: MonitorDot, key: "G D" },
  { href: "/portfolio", label: "Holdings", icon: Briefcase, key: "G P" },
  { href: "/portfolio/plan", label: "Monthly Plan", icon: CalendarCheck, key: "G L" },
  { href: "/portfolio/advisory", label: "Advisory Committee", icon: Landmark, key: "G A" },
  { href: "/portfolio/trades", label: "Trade Ledger", icon: CandlestickChart, key: "G T" },
  { href: "/portfolio/share", label: "Privacy View", icon: EyeOff, key: "G V" },
  { section: "Academics" },
  { href: "/academics", label: "Grade Tracker", icon: BookOpenCheck, key: "G G" },
  { section: "Careers" },
  { href: "/applications", label: "Master's Applications", icon: GraduationCap, key: "G M" },
  { href: "/internships", label: "Internships", icon: BriefcaseBusiness, key: "G I" },
  { section: "System" },
  { href: "/settings", label: "Settings & Backup", icon: Settings2, key: "G S" },
] as const;

export function Sidebar({ ownerName }: { ownerName: string }) {
  const path = usePathname();
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-hairline bg-obsidian/95 backdrop-blur md:flex">
      <div className="flex h-16 items-center gap-3 px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-gold/40 bg-gold-soft">
          <ScrollText className="h-4 w-4 text-gold" strokeWidth={1.75} />
        </div>
        <div className="leading-tight">
          <div className="display text-[19px]">Command Center</div>
          <div className="max-w-[150px] truncate text-[10px] uppercase tracking-[0.22em] text-fog">{ownerName}&apos;s Office</div>
        </div>
      </div>
      <div className="gold-rule mx-5 opacity-60" />
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4">
        {NAV.map((item, i) => {
          if ("section" in item)
            return (
              <div key={i} className="px-2.5 pb-1.5 pt-5 text-[10px] font-medium uppercase tracking-[0.22em] text-fog">
                {item.section}
              </div>
            );
          const active = item.href === "/" ? path === "/" : path === item.href || (item.href !== "/portfolio" && path.startsWith(item.href));
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "group relative flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] transition-colors",
                active ? "bg-slate-card text-alabaster" : "text-mist hover:bg-slate-card/60 hover:text-alabaster",
              )}
            >
              {active && <span className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-r bg-gold" />}
              <Icon className={cn("h-4 w-4", active ? "text-gold" : "text-fog group-hover:text-mist")} strokeWidth={1.6} />
              <span className="flex-1">{item.label}</span>
              <span className="hidden font-mono text-[10px] text-fog/70 group-hover:inline">{item.key}</span>
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-hairline p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-full border border-hairline-strong bg-slate-card font-serif text-sm text-gold">
            {ownerName.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-sm">{ownerName}</div>
            <div className="text-[11px] text-fog">Local · SQLite · private</div>
          </div>
        </div>
      </div>
    </aside>
  );
}

export const NAV_LINKS = NAV.filter((n): n is Extract<(typeof NAV)[number], { href: string }> => "href" in n);
