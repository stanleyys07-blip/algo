import { Gauge, Landmark, ScrollText, ShieldCheck, Sparkles } from "lucide-react";
import { Suspense } from "react";

import { LiveMemo } from "@/components/advisory/LiveMemo";
import { StressTester } from "@/components/advisory/StressTester";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/primitives";
import { DESKS, type ActionKind, type DeskId } from "@/lib/advisory/engine";
import { aiEnabled, getAdvisoryBundle } from "@/lib/advisory/load";
import { prisma } from "@/lib/db";
import { money, pct } from "@/lib/format";
import type { Severity } from "@/lib/types";
import { cn } from "@/lib/utils";

const SEV_TONE: Record<Severity, "crimson" | "amber" | "sky" | "mist" | "gold"> = { critical: "crimson", high: "crimson", medium: "amber", low: "sky", info: "mist" };
const ACTION_TONE: Record<ActionKind, "gold" | "sky" | "emerald" | "amber"> = { REBALANCE: "gold", HEDGE: "sky", WATCHLIST: "emerald", TAX: "amber" };

export default async function AdvisoryPage() {
  const [{ snapshot, memo, risk, settings }, latest, history] = await Promise.all([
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
        eyebrow="Portfolio · Bulge-Bracket Advisory Desk"
        title={
          <>
            Investment <span className="italic text-gold">Committee</span>
          </>
        }
        subtitle="Three senior desks review your book: macro & allocation, concentration risk, and execution. The quant memo is computed from your positions; Claude adds a narrative memo grounded in those same numbers."
      />

      {/* Quant memo */}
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

      {/* Stress tester */}
      <Card className="animate-fade-up">
        <CardHeader eyebrow="Scenario stress-tester" icon={Gauge} title="What would this do to the book?" right={<span className="num text-xs text-fog">β {risk.equityBeta.toFixed(2)} · duration {risk.durationYears.toFixed(1)}y · non-{ccy} {pct(risk.nonBaseCurrency, { decimals: 0 })}</span>} />
        <div className="p-5">
          <StressTester positions={snapshot.positions} base={ccy} />
        </div>
      </Card>

      {/* Live memo */}
      <Card className="animate-fade-up overflow-hidden">
        <CardHeader eyebrow="AI committee · Claude" icon={Sparkles} title="Narrative IC memo" right={<span className="num text-[11px] text-fog">{history} memo{history === 1 ? "" : "s"} on file</span>} className="pb-4" />
        <Suspense>
          <LiveMemo enabled={enabled} latest={latest ? { content: latest.content, createdAt: latest.createdAt.toISOString() } : null} />
        </Suspense>
      </Card>

      <div className={cn("flex items-center justify-center gap-2 text-[11px] text-fog")}>
        <Landmark className="h-3 w-3" /> Educational analytics on your own data — not investment advice.
      </div>
    </div>
  );
}
