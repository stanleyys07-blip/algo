"use client";

import { Command, Plus, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { openPalette } from "@/components/shell/CommandPalette";
import { NAV_LINKS } from "@/components/shell/Sidebar";
import { Clock } from "@/components/ui/client";
import { cn } from "@/lib/utils";

export function TopBar() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-20 border-b border-hairline bg-obsidian/80 backdrop-blur-xl">
      <div className="flex h-16 items-center gap-4 px-5 md:px-8">
        <button
          onClick={() => openPalette("root")}
          className="group flex h-9 w-full max-w-md items-center gap-3 rounded-lg border border-hairline bg-slate-card/70 px-3 text-sm text-fog transition hover:border-hairline-strong hover:text-mist"
        >
          <Search className="h-4 w-4" />
          <span className="flex-1 text-left">Search or quick-add…</span>
          <span className="flex items-center gap-1">
            <span className="kbd"><Command className="h-2.5 w-2.5" /></span>
            <span className="kbd">K</span>
          </span>
        </button>
        <div className="ml-auto flex items-center gap-5">
          <Clock />
          <button onClick={() => openPalette("trade")} className="btn-gold h-8 px-3 text-xs">
            <Plus className="h-3.5 w-3.5" /> Quick add
          </button>
        </div>
      </div>
      {/* Mobile nav */}
      <nav className="flex gap-1 overflow-x-auto px-4 pb-2 md:hidden">
        {NAV_LINKS.map((n) => (
          <Link key={n.href} href={n.href} className={cn("whitespace-nowrap rounded-md px-2.5 py-1 text-xs", path === n.href ? "bg-slate-card text-gold" : "text-mist")}>
            {n.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
