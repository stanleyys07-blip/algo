import "@fontsource-variable/inter";
import "@fontsource-variable/newsreader";
import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Plain10K: annual reports in plain English", template: "%s | Plain10K" },
  description: "How a company makes money, whether its profit is real cash, and what changed this year, with every claim linked to its source.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col">
        <header className="border-b border-hairline">
          <div className="mx-auto flex max-w-5xl px-5 py-4 sm:px-8">
            <Link href="/" className="font-serif text-2xl font-semibold tracking-tight">
              Plain<span className="text-claret">10K</span>
            </Link>
          </div>
        </header>
        <main className="mx-auto w-full max-w-5xl flex-1 px-5 sm:px-8">{children}</main>
        <footer className="mt-20 border-t border-hairline">
          <p className="mx-auto max-w-5xl px-5 py-6 text-sm text-muted sm:px-8">
            Plain10K is for learning and research. It is not investment advice. Explanations are written by AI and can be wrong, so check the source
            excerpts. Filings come from SEC EDGAR; Plain10K is not affiliated with the SEC.
          </p>
        </footer>
      </body>
    </html>
  );
}
