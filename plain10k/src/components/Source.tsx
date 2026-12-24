"use client";

import { ExternalLink, Quote, X } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Citation } from "@/lib/types";

export interface NumberSource {
  title: string;
  note?: string;
  rows: { tag: string; period: string; value: string }[];
}
type Source = { kind: "quote"; citation: Citation } | { kind: "number"; source: NumberSource };

const Open = createContext<(source: Source) => void>(() => {});

export function SourceProvider({ children }: { children: ReactNode }) {
  const [source, setSource] = useState<Source | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  // A native modal dialog traps focus, closes on Escape and returns focus to its link.
  useEffect(() => {
    if (source) dialog.current?.showModal();
  }, [source]);

  return (
    <Open.Provider value={setSource}>
      {children}
      <dialog
        ref={dialog}
        className="drawer border-l border-hairline bg-panel"
        aria-labelledby="source-title"
        onClose={() => setSource(null)}
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
      >
        {source && (
          <div className="min-h-full p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <h2 id="source-title" className="text-2xl">{source.kind === "quote" ? "From the filing" : source.source.title}</h2>
              <button onClick={() => dialog.current?.close()} aria-label="Close" className="rounded-lg p-2 text-muted hover:bg-blush hover:text-ink">
                <X size={20} aria-hidden />
              </button>
            </div>
            {source.kind === "quote" ? <QuoteSource citation={source.citation} /> : <NumberSourceView source={source.source} />}
          </div>
        )}
      </dialog>
    </Open.Provider>
  );
}

function QuoteSource({ citation: c }: { citation: Citation }) {
  const at = c.paragraph.indexOf(c.quote);
  return (
    <>
      <p className="mt-1 text-sm text-muted">{c.section}, {c.year === "latest" ? "latest 10-K" : "last year's 10-K"}</p>
      <div className="mt-6 space-y-4 font-serif text-lg leading-relaxed">
        {c.before && <p className="text-base text-muted">{c.before}</p>}
        <p>
          {c.paragraph.slice(0, at)}
          <mark className="bg-blush px-0.5 text-ink shadow-[inset_0_-2px_0_var(--color-claret)]">{c.quote}</mark>
          {c.paragraph.slice(at + c.quote.length)}
        </p>
        {c.after && <p className="text-base text-muted">{c.after}</p>}
      </div>
      {c.url && (
        <a href={c.url} target="_blank" rel="noreferrer" className="mt-8 inline-flex items-center gap-2 font-medium text-claret underline underline-offset-4">
          Open the filing at sec.gov <ExternalLink size={16} aria-hidden />
        </a>
      )}
    </>
  );
}

function NumberSourceView({ source }: { source: NumberSource }) {
  return (
    <>
      <p className="mt-3 text-muted">{source.note ?? "Taken directly from the figures the company tagged in its latest 10-K."}</p>
      <dl className="mt-6 divide-y divide-hairline border-y border-hairline">
        {source.rows.map((row, i) => (
          <div key={i} className="py-3">
            <dt className="text-sm text-muted">
              <span className="break-all">{row.tag}</span>, {row.period}
            </dt>
            <dd className="font-medium tabular-nums">{row.value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

const link = "inline-flex items-center gap-1.5 text-sm font-medium text-claret underline decoration-claret/40 underline-offset-4 hover:decoration-claret";

export function QuoteLinks({ citations }: { citations: Citation[] }) {
  const open = useContext(Open);
  return (
    <span className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
      {citations.map((citation, i) => (
        <button key={i} className={link} onClick={() => open({ kind: "quote", citation })}>
          <Quote size={13} aria-hidden /> View source excerpt{citations.length > 1 ? ` ${i + 1}` : ""}
        </button>
      ))}
    </span>
  );
}

export function NumberLink({ source, children = "Where these numbers come from" }: { source: NumberSource; children?: ReactNode }) {
  const open = useContext(Open);
  return <button className={link} onClick={() => open({ kind: "number", source })}>{children}</button>;
}
