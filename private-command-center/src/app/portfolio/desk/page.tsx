import { Sparkles } from "lucide-react";
import { Suspense } from "react";

import { LiveMemo } from "@/components/advisory/LiveMemo";
import { DeskView } from "@/components/desk/DeskView";
import { Card, CardHeader, PageHeader } from "@/components/ui/primitives";
import { aiEnabled } from "@/lib/advisory/load";
import { prisma } from "@/lib/db";
import { getDesk } from "@/lib/research/load";

export default async function DeskPage() {
  const [d, latest] = await Promise.all([getDesk(), prisma.advisoryMemo.findFirst({ where: { source: "MORNING" }, orderBy: { createdAt: "desc" } })]);
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={`Portfolio · Research terminal · ${today}`}
        title={
          <>
            Morning <span className="italic text-gold">Desk</span>
          </>
        }
        subtitle="Everything an equity analyst screens first thing in the morning, for your holdings: prices, valuation, analyst targets and estimates, upcoming catalysts and the latest news."
      />
      <DeskView
        rows={d.rows}
        catalysts={d.catalysts}
        feed={d.feed}
        street={d.street}
        recentChanges={d.recentChanges}
        brief={d.brief}
        status={d.status}
        base={d.snapshot.baseCurrency}
        home={d.snapshot.secondaryCurrency}
        homeFx={d.snapshot.fx[d.snapshot.secondaryCurrency] ?? null}
        simulatedPrices={d.priceSource === "mock"}
      />
      <Card className="overflow-hidden">
        <CardHeader eyebrow="AI morning note · Claude + web search" icon={Sparkles} title="Today's analyst briefing on your holdings" className="pb-4" />
        <Suspense>
          <LiveMemo
            enabled={aiEnabled()}
            endpoint="/api/morning-note"
            latest={latest ? { content: latest.content, createdAt: latest.createdAt.toISOString() } : null}
            copy={{
              button: "Write today's morning note",
              again: "Refresh morning note",
              working: "Researching the news and writing…",
              emptyTitle: "No morning note yet today.",
              emptyText:
                "Claude searches the web for the last 24–48 hours of news on your holdings and the market, combines it with the data above, and writes a plain-English analyst briefing with sources. Takes about a minute.",
              offTitle: "AI morning notes are off.",
            }}
          />
        </Suspense>
      </Card>
      <p className="text-center text-[11px] text-fog">
        Market data and analyst figures from Yahoo Finance (delayed, may be incomplete). Analyst targets and ratings are third-party opinions. Informational only — not investment advice.
      </p>
    </div>
  );
}
