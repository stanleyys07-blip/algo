"use client";

import { ArrowRight, FileUp, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { useCardStream } from "./useCardStream";
import { HealthCardView } from "./HealthCardView";
import { ErrorNote, ProgressNote } from "./Status";

const button =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-claret px-5 py-3 font-medium text-panel transition-colors hover:bg-ink disabled:opacity-60";
const input = "w-full rounded-lg border border-muted bg-panel px-4 py-3";
const TABS = ["ticker", "upload"] as const;

export function Home() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("ticker");
  const upload = useCardStream();

  if (upload.state.status === "done") return <HealthCardView card={upload.state.card} />;

  const onTabKey = (event: KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const next = tab === "ticker" ? "upload" : "ticker";
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <div className="py-14 sm:py-24">
      <h1 className="max-w-3xl text-4xl leading-[1.08] sm:text-6xl">Annual reports, in words you already know.</h1>
      <p className="mt-5 max-w-xl text-lg text-muted">
        Enter a US company. We read its latest 10-K, compare it with last year&apos;s, and show you where every claim comes from.
      </p>

      <div className="mt-10 max-w-2xl">
        <div role="tablist" aria-label="Choose a filing" className="flex gap-6 border-b border-hairline" onKeyDown={onTabKey}>
          {TABS.map((name) => (
            <button
              key={name}
              id={`tab-${name}`}
              role="tab"
              aria-selected={tab === name}
              aria-controls={`panel-${name}`}
              tabIndex={tab === name ? 0 : -1}
              onClick={() => setTab(name)}
              className={`-mb-px border-b-2 py-3 font-medium ${tab === name ? "border-claret text-claret" : "border-transparent text-muted hover:text-ink"}`}
            >
              {name === "ticker" ? "Look up a ticker" : "Upload a filing"}
            </button>
          ))}
        </div>
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="pt-6">
          {tab === "ticker" ? <TickerForm /> : <UploadForm stream={upload} />}
        </div>
      </div>
    </div>
  );
}

function TickerForm() {
  const router = useRouter();
  const [ticker, setTicker] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ticker.trim()) router.push(`/c/${encodeURIComponent(ticker.trim().toUpperCase())}`);
  };
  return (
    <>
      <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex-1">
          <span className="mb-1.5 block text-sm font-medium">Stock ticker</span>
          <input
            className={`${input} uppercase tabular-nums placeholder:normal-case placeholder:text-muted`}
            value={ticker}
            onChange={(e) => setTicker(e.target.value)}
            placeholder="For example, MSFT"
            maxLength={10}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
          />
        </label>
        <button className={button}><Search size={18} aria-hidden /> Read the 10-K</button>
      </form>
      <div className="mt-6 flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted">Try an example:</span>
        {[["AAPL", "Apple"], ["COST", "Costco"]].map(([symbol, name]) => (
          <Link key={symbol} href={`/c/${symbol}`} className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-panel px-3 py-2 font-medium hover:border-claret hover:text-claret">
            {name} <span className="text-muted">{symbol}</span> <ArrowRight size={14} aria-hidden />
          </Link>
        ))}
      </div>
    </>
  );
}

function UploadForm({ stream }: { stream: ReturnType<typeof useCardStream> }) {
  const busy = stream.state.status === "loading";
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void stream.start("/api/upload", new FormData(event.currentTarget));
  };
  return (
    <form onSubmit={submit} className="space-y-5">
      <FileField name="latest" label="Latest 10-K" required />
      <FileField name="prior" label="Last year's 10-K (optional, needed to see what changed)" />
      <p className="text-sm text-muted">HTML files saved from the SEC&apos;s website work best. PDFs carry no tagged figures, so those cards have words but no numbers.</p>
      <button className={button} disabled={busy}><FileUp size={18} aria-hidden /> Read this filing</button>
      {stream.state.status === "loading" && <ProgressNote message={stream.state.message} />}
      {stream.state.status === "error" && <ErrorNote message={stream.state.message} />}
    </form>
  );
}

function FileField({ name, label, required }: { name: string; label: string; required?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      <input
        type="file"
        name={name}
        required={required}
        accept=".htm,.html,.pdf"
        className={`${input} text-sm file:mr-4 file:rounded-md file:border-0 file:bg-blush file:px-3 file:py-1.5 file:font-medium file:text-ink`}
      />
    </label>
  );
}
