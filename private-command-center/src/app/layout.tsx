import "./globals.css";

import type { Metadata } from "next";

import { CommandPalette } from "@/components/shell/CommandPalette";
import { Sidebar } from "@/components/shell/Sidebar";
import { ToastProvider } from "@/components/shell/toast";
import { TopBar } from "@/components/shell/TopBar";
import { getSettings } from "@/lib/db";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings();
  return {
    title: `Command Center · ${s.ownerName}`,
    description: "Portfolio advisory, grade tracking and Master's applications — one private console.",
  };
}

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSettings();
  return (
    <html lang="en-GB" suppressHydrationWarning>
      {/* Browser extensions (Grammarly, password managers) inject attributes here before React loads. */}
      <body suppressHydrationWarning>
        <ToastProvider>
          <Sidebar ownerName={settings.ownerName} />
          <div className="md:pl-[248px]">
            <TopBar />
            <main className="mx-auto max-w-[1480px] px-5 py-8 md:px-8 md:py-10">{children}</main>
          </div>
          <CommandPalette />
        </ToastProvider>
      </body>
    </html>
  );
}
