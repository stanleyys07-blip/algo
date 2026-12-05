import { BookOpen, ChevronDown, Gauge, Landmark, Lightbulb, ScrollText, ShieldCheck, SlidersHorizontal, Sparkles } from "lucide-react";
import { Suspense } from "react";

import { AssumptionsPanel } from "@/components/advisory/AssumptionsPanel";
import { LiveMemo } from "@/components/advisory/LiveMemo";
import { StressTester } from "@/components/advisory/StressTester";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/primitives";
import { GLOSSARY, type Light } from "@/lib/advisory/briefing";
import { AI_INFRA, DESKS, type ActionKind, type DeskId } from "@/lib/advisory/engine";
import { aiEnabled, getAdvisoryBundle } from "@/lib/advisory/load";
import { prisma } from "@/lib/db";
import { money, pct } from "@/lib/format";
import type { Severity } from "@/lib/types";
import { cn } from "@/lib/utils";

const SEV_TONE: Record<Severity, "crimson" | "amber" | "sky" | "mist" | "gold"> = { critical: "crimson", high: "crimson", medium: "amber", low: "sky", info: "mist" };
const LIGHT: Record<Light, { dot: string; text: string }> = {
  good: { dot: "bg-emerald", text: "text-emerald" },
  watch: { dot: "bg-amber", text: "text-amber" },
  act: { dot: "bg-crimson", text: "text-crimson" },
};
const ACTION_TONE: Record<ActionKind, "gold" | "sky" | "emerald" | "amber"> = { REBALANCE: "gold", HEDGE: "sky", WATCHLIST: "emerald", TAX: "amber" };

export default async function AdvisoryPage() {
  const [{ snapshot, memo, risk, settings, briefing: b }, latest, history] = await Promise.all([
    getAdvisoryBundle(),
    prisma.advisoryMemo.findFirst({ where: { source: "CLAUDE" }, orderBy: { createdAt: "desc" } }),
    prisma.advisoryMemo.count(),
  ]);
  const ccy = snapshot.baseCurrency;
  const enabled = aiEnabled();
  const desks: DeskId[] = ["macro", "equity", "execution"];
  const date = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Portfolio · Advisory Desk"
        title={
          <>
            Investment <span className="italic text-gold">Committee</span>
          </>
        }
        subtitle="A plain-English check-up of your portfolio: what's going well, what to watch, and ideas to consider. Recalculated every time you open this page."
      />

      {/* Plain-English briefing */}
      <Card className="animate-fade-up overflow-hidden">
        <div className="border-b border-hairline bg-gradient-to-b from-gold/[0.05] to-transparent px-6 py-6 md:px-10">
          <div className="eyebrow text-gold/80">Your portfolio in 30 seconds · {date}</div>
          <h2 className="display mt-3 max-w-4xl text-[30px] leading-tight">{b.oneLiner}</h2>
        </div>
        <div className="grid grid-cols-1 gap-px bg-hairline sm:grid-cols-2 xl:grid-cols-4">
          {b.tiles.map((t) => (
            <div key={t.key} className="bg-slate-card p-5">
              <div className="flex items-center gap-2">
                <span className={cn("h-2.5 w-2.5 rounded-full", LIGHT[t.light].dot)} />
                <span className="eyebrow">{t.label}</span>
              </div>
              <div className={cn("mt-2 text-[17px] font-medium", LIGHT[t.light].text)}>{t.verdict}</div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-mist">{t.text}</p>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 border-t border-hairline p-6 md:px-10 lg:grid-cols-2">
          <div>
            <div className="eyebrow mb-3 flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 text-gold/80" /> What matters most
            </div>
            <ol className="space-y-3">
              {b.keyPoints.map((k, i) => (
                <li key={i} className="flex gap-3 text-[14px] leading-relaxed text-alabaster/90">
                  <span className="num mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-gold/40 text-[11px] text-gold">{i + 1}</span>
                  {k}
                </li>
              ))}
            </ol>
          </div>
          <div>
            <div className="eyebrow mb-3 flex items-center gap-2">
              <Lightbulb className="h-3.5 w-3.5 text-gold/80" /> Ideas to consider
            </div>
            <div className="space-y-3">
              {b.ideas.map((i) => (
                <div key={i.title} className="rounded-lg border border-hairline bg-obsidian/40 p-4">
                  <div className="text-sm font-medium">{i.title}</div>
                  <p className="mt-1 text-[13px] leading-relaxed text-mist">{i.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
        <p className="border-t border-hairline px-6 py-3 text-[11px] leading-relaxed text-fog md:px-10">
          {b.dataNote} Educational analysis of your own data — not personal financial advice. It doesn&apos;t know your goals, timeline or tax situation.
        </p>
      </Card>

      {/* Stress tester */}
      <Card className="animate-fade-up">
        <CardHeader eyebrow="What if…?" icon={Gauge} title="See how your portfolio might react to big market events" />
        <div className="p-5">
          <StressTester positions={snapshot.positions} base={ccy} home={snapshot.secondaryCurrency} homeFx={snapshot.fx[snapshot.secondaryCurrency] ?? null} />
        </div>
      </Card>

      {/* Detailed memo */}
      <details className="group">
        <summary className="card flex cursor-pointer list-none items-center justify-between px-5 py-4 hover:border-hairline-strong">
          <span className="flex items-center gap-2 text-sm">
            <ScrollText className="h-4 w-4 text-gold/80" /> Detailed committee memo <span className="text-fog">— the full technical analysis behind the summary</span>
          </span>
          <ChevronDown className="h-4 w-4 text-fog transition group-open:rotate-180" />
        </summary>
        <div className="mt-3">
      <Card className="animate-fade-up overflow-hidden">
        <div className="border-b border-hairline bg-gradient-to-b from-gold/[0.04] to-transparent px-6 py-6 md:px-10">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="eyebrow flex items-center gap-2 text-gold/80">
                <ScrollText className="h-3.5 w-3.5" /> Memorandum · Quant desk · {date}
              </div>
              <h2 className="display mt-3 max-w-3xl text-3xl leading-tight">{memo.headline}</h2>
            </div>
            <div className="num text-right text-xs text-fog">
              <div>To: {settings.ownerName}</div>
              <div>From: Investment Committee</div>
              <div>Re: {money(snapshot.totals.nav, ccy)} portfolio</div>
            </div>
          </div>
          <ul className="mt-5 grid gap-2 md:grid-cols-2">
            {memo.summary.map((s) => (
              <li key={s} className="flex gap-2.5 text-sm text-alabaster/85">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-gold" />
                {s}
              </li>
            ))}
          </ul>
        </div>

        <div className="grid grid-cols-1 divide-y divide-hairline lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {desks.map((d, i) => {
            const items = memo.findings.filter((f) => f.desk === d);
            return (
              <section key={d} className="p-6">
                <div className="eyebrow">Desk {i + 1}</div>
                <h3 className="display mt-1.5 text-xl">{DESKS[d].name}</h3>
                <div className="mt-0.5 text-xs text-fog">{DESKS[d].lead}</div>
                <ul className="mt-5 space-y-4">
                  {items.map((f) => (
                    <li key={f.title}>
                      <div className="flex items-start gap-2">
                        <Badge tone={SEV_TONE[f.severity]} className="mt-0.5">
                          {f.severity}
                        </Badge>
                        <div className="text-sm font-medium leading-snug">{f.title}</div>
                      </div>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-mist">{f.detail}</p>
                    </li>
                  ))}
                  {items.length === 0 && <li className="text-sm text-mist">No flags from this desk.</li>}
                </ul>
              </section>
            );
          })}
        </div>

        <div className="border-t border-hairline p-6">
          <div className="eyebrow mb-4 flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-gold/80" /> Action ledger · Watchlist / Rebalance / Hedge / Tax
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {memo.actions.map((a) => (
              <div key={a.title} className="rounded-lg border border-hairline bg-obsidian/40 p-4">
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={ACTION_TONE[a.kind]}>{a.kind}</Badge>
                  <span className="text-[10px] uppercase tracking-wider text-fog">{a.severity}</span>
                </div>
                <div className="mt-2.5 text-sm font-medium">{a.title}</div>
                <p className="mt-1 text-[13px] leading-relaxed text-mist">{a.rationale}</p>
                {a.sizing && <div className="num mt-2.5 border-t border-hairline pt-2 text-xs text-gold">{a.sizing}</div>}
              </div>
            ))}
          </div>
        </div>
        <p className="border-t border-hairline px-6 py-4 text-[11px] leading-relaxed text-fog">{memo.disclaimer}</p>
      </Card>

        </div>
      </details>

      {/* Assumptions */}
      <details className="group">
        <summary className="card flex cursor-pointer list-none items-center justify-between px-5 py-4 hover:border-hairline-strong">
          <span className="flex items-center gap-2 text-sm">
            <SlidersHorizontal className="h-4 w-4 text-gold/80" /> Assumptions & data <span className="text-fog">— where the risk numbers come from, and edit them</span>
          </span>
          <span className="flex items-center gap-3">
            <Badge tone={snapshot.riskSources.measured ? "emerald" : "mist"}>
              {snapshot.riskSources.measured} measured · {snapshot.riskSources.assumed} estimated{snapshot.riskSources.override ? ` · ${snapshot.riskSources.override} yours` : ""}
            </Badge>
            <ChevronDown className="h-4 w-4 text-fog transition group-open:rotate-180" />
          </span>
        </summary>
        <Card className="mt-3 pt-5">
          <AssumptionsPanel
            rows={snapshot.positions
              .filter((p) => p.assetClass !== "CASH")
              .map((p) => ({ id: p.id, ticker: p.ticker, name: p.name, weight: p.weight, vol: p.risk.vol, beta: p.risk.beta, expReturn: p.risk.expReturn, src: p.risk.src, assumed: p.risk.assumed, obs: p.risk.obs }))}
            aiTheme={[...AI_INFRA].filter((t) => snapshot.positions.some((p) => p.ticker === t)).concat(["(+ other chip names if you buy them)"])}
            correlationSource={risk.correlationSource}
          />
        </Card>
      </details>

      {/* Live memo */}
      <Card className="animate-fade-up overflow-hidden">
        <CardHeader eyebrow="AI check-up · Claude" icon={Sparkles} title="A personal note on your portfolio" right={<span className="num text-[11px] text-fog">{history} memo{history === 1 ? "" : "s"} on file</span>} className="pb-4" />
        <Suspense>
          <LiveMemo enabled={enabled} latest={latest ? { content: latest.content, createdAt: latest.createdAt.toISOString() } : null} />
        </Suspense>
      </Card>

      <details className="group">
        <summary className="card flex cursor-pointer list-none items-center justify-between px-5 py-4 hover:border-hairline-strong">
          <span className="flex items-center gap-2 text-sm">
            <BookOpen className="h-4 w-4 text-gold/80" /> Jargon explained
          </span>
          <ChevronDown className="h-4 w-4 text-fog transition group-open:rotate-180" />
        </summary>
        <Card className="mt-3">
          <dl className="grid gap-x-8 gap-y-4 p-5 md:grid-cols-2">
            {GLOSSARY.map((g) => (
              <div key={g.term}>
                <dt className="text-sm font-medium">{g.term}</dt>
                <dd className="mt-0.5 text-[13px] text-mist">{g.meaning}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </details>

      <div className={cn("flex items-center justify-center gap-2 text-[11px] text-fog")}>
        <Landmark className="h-3 w-3" /> Educational analytics on your own data — not investment advice.
      </div>
    </div>
  );
}
