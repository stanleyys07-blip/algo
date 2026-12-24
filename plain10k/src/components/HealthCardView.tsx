"use client";

import { CircleCheck, CircleHelp, Info, OctagonAlert, TriangleAlert } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { formatChange, formatMoney, formatPercent, formatShares } from "@/lib/metrics/format";
import type { Change, Citation, Figure, FilingRef, HealthCard, MetricKey, RiskLevel, Written, Year } from "@/lib/types";
import { wordDiff, type Piece } from "@/lib/word-diff";
import { Bars } from "./Bars";
import { NumberLink, QuoteLinks, SourceProvider, type NumberSource } from "./Source";

const CLARET = "var(--color-claret)";
const GOLD = "var(--color-gold)";

const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

function numberSource(title: string, card: HealthCard, keys: MetricKey[], note?: string): NumberSource {
  const rows = (["latest", "prior"] as Year[]).flatMap((year) =>
    keys.flatMap((key) =>
      (card.financials?.[key][year]?.sources ?? []).map((s) => ({
        tag: s.tag,
        period: s.start ? `year ended ${longDate(s.end)}` : `on ${longDate(s.end)}`,
        value: key === "dilutedShares" ? s.value.toLocaleString("en-US") : `$${s.value.toLocaleString("en-US")}`,
      })),
    ),
  );
  return { title, note, rows };
}

export function HealthCardView({ card, isExample, onRetry }: { card: HealthCard; isExample?: boolean; onRetry?: () => void }) {
  const incomplete = [card.business, card.cash, card.debt, card.redFlags, card.changes].some((part) => !part.ok);
  return (
    <SourceProvider>
      <article className="pt-10 sm:pt-16">
        <p className="text-sm text-muted">Business Health Card{isExample && ", saved example"}</p>
        <h1 className="mt-2 text-4xl sm:text-6xl">
          {card.company} {card.ticker && <span className="font-sans text-xl font-normal tracking-normal text-muted sm:text-2xl">{card.ticker}</span>}
        </h1>
        <p className="mt-4 text-muted">
          {card.filings.latest.periodEnd ? `Fiscal year ended ${longDate(card.filings.latest.periodEnd)}. ` : ""}
          <FilingLink filing={card.filings.latest}>Latest 10-K</FilingLink>
          {card.filings.prior?.url && <> compared with <FilingLink filing={card.filings.prior}>last year&apos;s</FilingLink></>}
        </p>
        <p className="mt-6 flex items-start gap-3 rounded-xl bg-blush px-5 py-4 text-sm">
          <Info size={18} aria-hidden className="mt-0.5 shrink-0" />
          For learning, not advice. Numbers are computed from the company&apos;s own tagged figures. Explanations are written by AI, so check the excerpts.
        </p>
        {incomplete && onRetry && (
          <button onClick={onRetry} className="mt-4 font-medium text-claret underline underline-offset-4">Some sections are missing. Try them again</button>
        )}
        <Headline card={card} />
        <Business card={card} />
        <Cash card={card} />
        <Debt card={card} />
        <RedFlags card={card} />
        <Changes card={card} />
        <p className="mt-14 border-t border-hairline pt-8 empty:hidden">
          <Link href="/" className="font-medium text-claret underline underline-offset-4">Read another company</Link>
        </p>
      </article>
    </SourceProvider>
  );
}

function FilingLink({ filing, children }: { filing: FilingRef; children: ReactNode }) {
  if (!filing.url) return <>{children}</>;
  return <a href={filing.url} target="_blank" rel="noreferrer" className="text-claret underline underline-offset-4">{children}</a>;
}

function Section({ number, title, lead, children }: { number: number; title: string; lead: string; children: ReactNode }) {
  return (
    <section className="mt-14 border-t border-hairline pt-8">
      <h2 className="text-3xl sm:text-4xl"><span className="mr-3 text-claret tabular-nums">{number}</span>{title}</h2>
      <p className="mt-2 max-w-2xl text-muted">{lead}</p>
      <div className="mt-8">{children}</div>
    </section>
  );
}

function Show<T>({ part, children }: { part: Written<T>; children: (data: T) => ReactNode }) {
  if (part.ok) return children(part.data);
  return <p className="rounded-xl border border-hairline bg-panel p-5 text-muted">{part.error}</p>;
}

function Headline({ card }: { card: HealthCard }) {
  const { financials: f, derived: d } = card;
  if (!f || !d) {
    return <p className="mt-8 text-muted">This file has no tagged figures we can verify, so the number panels are empty. HTML filings from sec.gov include them.</p>;
  }
  const items: { label: string; figure: Figure | null; change?: number | null; format?: (v: number) => string }[] = [
    { label: "Sales", figure: f.revenue.latest, change: d.growth.revenue },
    { label: "Profit", figure: f.netIncome.latest, change: d.growth.netIncome },
    { label: "Shares, yearly average", figure: f.dilutedShares.latest, change: d.growth.dilutedShares, format: formatShares },
  ];
  return (
    <div className="mt-8">
      <dl className="grid gap-6 border-y border-hairline py-6 sm:grid-cols-4">
        {items.map(({ label, figure, change, format = formatMoney }) => (
          <Stat key={label} label={label} value={figure ? format(figure.value) : null} detail={change == null ? null : `${formatChange(change)} on last year`} />
        ))}
        <Stat
          label="Kept from each $1 of sales, before interest and tax"
          value={d.operatingMargin.latest === null ? null : `${(d.operatingMargin.latest * 100).toFixed(1)}¢`}
          detail={d.operatingMargin.prior === null ? null : `${(d.operatingMargin.prior * 100).toFixed(1)}¢ last year`}
        />
      </dl>
      <p className="mt-3">
        <NumberLink source={numberSource("Headline figures", card, ["revenue", "operatingIncome", "netIncome", "dilutedShares"], "Tagged by the company in its latest 10-K. Shares are the diluted average for the year. Changes are our arithmetic.")} />
      </p>
    </div>
  );
}

function Stat({ label, value, detail }: { label: string; value: string | null; detail: string | null }) {
  return (
    <div className="flex flex-col">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-auto pt-1 font-serif text-2xl tabular-nums">{value ?? <span className="text-lg text-muted">not reported</span>}</dd>
      <dd className="text-sm text-muted tabular-nums">{detail ?? "\u00A0"}</dd>
    </div>
  );
}

function Business({ card }: { card: HealthCard }) {
  return (
    <Section number={1} title="How they actually make money" lead="What they sell, who pays, and what keeps them coming back.">
      <div className={card.revenueParts ? "grid gap-10 lg:grid-cols-[3fr_2fr]" : "max-w-2xl"}>
        <Show part={card.business}>
          {({ bullets, analogy }) => (
            <div>
              <ul className="space-y-5">
                {bullets.map((b, i) => <li key={i} className="border-l-2 border-claret pl-5">{b.text}<QuoteLinks citations={b.citations} /></li>)}
              </ul>
              {analogy && (
                <p className="mt-8 rounded-xl bg-blush p-5 font-serif text-xl leading-snug">
                  {analogy}
                  <span className="mt-2 block font-sans text-sm leading-normal text-muted">Our comparison, not the company&apos;s.</span>
                </p>
              )}
            </div>
          )}
        </Show>
        {card.revenueParts && (
          <div>
            <h3 className="mb-4 text-xl">Where sales come from</h3>
            <Bars bars={card.revenueParts.map((p) => ({ label: p.label, value: p.value, color: CLARET, detail: formatPercent(p.share) }))} />
            <p className="mt-4 text-sm text-muted">Split tagged by the company in its filing. Shares are our arithmetic.</p>
          </div>
        )}
      </div>
    </Section>
  );
}

function Cash({ card }: { card: HealthCard }) {
  const { financials: f, derived: d } = card;
  const comparable = f && d && !card.isFinancialCompany && (f.netIncome.latest || d.freeCashFlow.latest !== null);
  return (
    <Section number={2} title="Cash vs. profit check" lead="Profit is an accounting result. Free cash flow is what was left in the bank after running and maintaining the business.">
      <div className={comparable ? "grid gap-10 md:grid-cols-2" : "max-w-2xl"}>
        {comparable && (
          <div>
            <Bars
              bars={(["latest", "prior"] as Year[]).flatMap((y) => {
                const when = y === "latest" ? "this year" : "last year";
                return [
                  { label: `Profit, ${when}`, value: f.netIncome[y]?.value ?? null, color: GOLD },
                  { label: `Free cash flow, ${when}`, value: d.freeCashFlow[y], color: CLARET },
                ];
              })}
            />
            <p className="mt-5"><NumberLink source={numberSource("Cash and profit", card, ["netIncome", "operatingCashFlow", "capex"], "Free cash flow is operating cash flow minus capital spending. The rest is tagged by the company in its latest 10-K.")} /></p>
          </div>
        )}
        <div>
          {card.isFinancialCompany && <p className="mb-4 text-muted">Banks and insurers move customers&apos; money through their cash flow, so we skip this chart for them.</p>}
          <Show part={card.cash}>{(c) => <div className="text-lg">{c.text}<QuoteLinks citations={c.citations} /></div>}</Show>
        </div>
      </div>
    </Section>
  );
}

const LEVELS: Record<RiskLevel, { icon: typeof Info; color: string; label: string }> = {
  Low: { icon: CircleCheck, color: "text-forest", label: "Low risk" },
  Moderate: { icon: TriangleAlert, color: "text-amber", label: "Moderate risk" },
  High: { icon: OctagonAlert, color: "text-crimson", label: "High risk" },
  "Not scored": { icon: CircleHelp, color: "text-muted", label: "Not scored" },
};

function Debt({ card }: { card: HealthCard }) {
  const { financials: f, derived: d, debtScore } = card;
  const { icon: Icon, color, label } = LEVELS[debtScore.level];
  const shown = f && d && !card.isFinancialCompany;
  return (
    <Section number={3} title="Debt and survival runway" lead="If times got hard, could the company pay what it owes?">
      <div className={shown ? "grid gap-10 md:grid-cols-2" : "max-w-2xl"}>
        <div>
          <p className={`flex items-center gap-2.5 font-serif text-3xl ${color}`}><Icon size={28} aria-hidden /> {label}</p>
          <p className="mt-2 text-muted">{debtScore.rule}</p>
          <div className="mt-5"><Show part={card.debt}>{(c) => <div className="text-lg">{c.text}<QuoteLinks citations={c.citations} /></div>}</Show></div>
        </div>
        {shown && (
          <div>
            <Bars
              bars={[
                { label: "Cash and short-term investments", value: d.liquidCash.latest, color: CLARET },
                { label: "Total debt", value: f.totalDebt.latest?.value ?? null, color: CLARET },
                { label: "Cash from operations, this year", value: f.operatingCashFlow.latest?.value ?? null, color: CLARET },
              ]}
            />
            <p className="mt-5">
              <NumberLink source={numberSource("Debt and cash", card, ["cash", "shortTermInvestments", "totalDebt", "operatingCashFlow"], "Tagged by the company in its latest 10-K. Debt is borrowings; ordinary leases on stores and offices are not included. The risk cut-offs are Plain10K's own, not an industry standard.")} />
            </p>
          </div>
        )}
      </div>
    </Section>
  );
}

function RedFlags({ card }: { card: HealthCard }) {
  return (
    <Section number={4} title="Top red flags" lead="Risks the company itself discloses. Every company has some; these are the ones to understand first.">
      <Show part={card.redFlags}>
        {(flags) => (
          <>
            <ol className="divide-y divide-hairline">
              {flags.map((flag, i) => (
                <li key={i} className="grid gap-2 py-6 first:pt-0 md:grid-cols-[2fr_3fr] md:gap-10">
                  <h3 className="text-2xl leading-snug">{flag.title}</h3>
                  <div>{flag.text}<QuoteLinks citations={flag.citations} /></div>
                </li>
              ))}
            </ol>
            {flags.length < 3 && <p className="text-sm text-muted">We only show red flags whose quotes we could match to the filing, so there are fewer than three here.</p>}
          </>
        )}
      </Show>
    </Section>
  );
}

function Changes({ card }: { card: HealthCard }) {
  return (
    <Section number={5} title="What quietly changed since last year" lead="New, dropped or reworded passages, found by comparing the two filings.">
      {card.paragraphsChanged === null ? (
        <p className="text-muted">There is no earlier 10-K to compare with. If you uploaded a file, add last year&apos;s to see this section.</p>
      ) : (
        <Show part={card.changes}>
          {(changes) =>
            changes.length === 0 ? (
              <p className="text-muted">Nothing stood out. The wording is much the same as last year.</p>
            ) : (
              <>
                <ol className="space-y-12">{changes.map((change, i) => <ChangeItem key={i} change={change} />)}</ol>
                <p className="mt-8 text-sm text-muted tabular-nums">
                  Chosen from {card.paragraphsChanged} {card.paragraphsChanged === 1 ? "paragraph" : "paragraphs"} with new, dropped or reworded text.
                </p>
              </>
            )
          }
        </Show>
      )}
    </Section>
  );
}

const KINDS = { added: "New this year", removed: "Dropped this year", reworded: "Reworded" };

function ChangeItem({ change }: { change: Change }) {
  const { latest, prior } = change;
  const pieces = latest && prior ? wordDiff(prior.quote, latest.quote) : null;
  return (
    <li>
      <p className="text-sm font-medium text-claret">{KINDS[change.kind]}</p>
      <h3 className="mt-1 text-2xl leading-snug">{change.title}</h3>
      <p className="mt-2 max-w-2xl">{change.whyItMatters}</p>
      <div className="mt-5 grid overflow-hidden rounded-xl border border-hairline md:grid-cols-2">
        <Side heading="Last year" citation={prior} pieces={pieces?.before} empty="We found no matching wording in last year's filing." />
        <Side heading="This year" citation={latest} pieces={pieces?.after} empty="We found no matching wording in this year's filing." tinted />
      </div>
    </li>
  );
}

function Side({ heading, citation, pieces, empty, tinted }: { heading: string; citation: Citation | null; pieces?: Piece[]; empty: string; tinted?: boolean }) {
  return (
    <div className={`p-5 ${tinted ? "bg-blush" : "bg-panel"}`}>
      <h4 className="text-sm font-medium">{heading}</h4>
      {citation ? (
        <>
          <blockquote className="mt-2 font-serif text-lg leading-relaxed">
            {pieces
              ? pieces.map((p, i) => (
                  <span key={i}>{i > 0 && " "}{p.changed ? <strong className="font-semibold underline decoration-claret decoration-2 underline-offset-4">{p.text}</strong> : p.text}</span>
                ))
              : citation.quote}
          </blockquote>
          <QuoteLinks citations={[citation]} />
        </>
      ) : (
        <p className="mt-2 text-muted">{empty}</p>
      )}
    </div>
  );
}
