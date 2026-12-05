import { Database, Download, KeyRound, LineChart, UserRound } from "lucide-react";

import { ProfileForm, RestoreForm } from "@/components/settings/SettingsForms";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/primitives";
import { aiEnabled } from "@/lib/advisory/load";
import { getSettings, prisma } from "@/lib/db";

export default async function SettingsPage() {
  const [s, counts, quotes] = await Promise.all([
    getSettings(),
    Promise.all([prisma.holding.count(), prisma.trade.count(), prisma.module.count(), prisma.assessment.count(), prisma.application.count(), prisma.advisoryMemo.count()]),
    prisma.quoteCache.groupBy({ by: ["source"], _count: true }),
  ]);
  const provider = (process.env.MARKET_DATA_PROVIDER ?? "yahoo").toLowerCase();
  const model = process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="System" title="Settings & Backup" subtitle="Everything lives in a local SQLite file on this machine. Export often; restore any time." />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="animate-fade-up">
          <CardHeader eyebrow="Profile & preferences" icon={UserRound} title="Personal settings" />
          <div className="p-5">
            <ProfileForm s={s} />
          </div>
        </Card>

        <Card className="animate-fade-up">
          <CardHeader eyebrow="Backup" icon={Download} title="One-click export" />
          <div className="space-y-4 p-5">
            <div className="flex flex-wrap gap-2">
              <a href="/api/export?format=json" className="btn-gold">
                <Download className="h-4 w-4" /> Full JSON backup
              </a>
              <RestoreForm />
            </div>
            <div>
              <div className="label">CSV exports</div>
              <div className="flex flex-wrap gap-2">
                {["holdings", "trades", "assessments", "applications"].map((t) => (
                  <a key={t} href={`/api/export?format=csv&table=${t}`} className="btn-ghost h-8 text-xs capitalize">
                    {t}.csv
                  </a>
                ))}
              </div>
            </div>
            <p className="text-xs text-fog">
              The JSON backup uses the same format as <code className="num text-gold">prisma/data/personal.json</code>: save a backup there and <code className="num text-gold">npm run db:reset</code> rebuilds the database from it.
            </p>
          </div>
        </Card>

        <Card className="animate-fade-up">
          <CardHeader eyebrow="Integrations" icon={KeyRound} title="AI & market data" />
          <dl className="mt-3 divide-y divide-hairline/70 px-5 pb-4 text-sm">
            <div className="flex items-center justify-between py-3">
              <dt>
                <div>Claude advisory memos</div>
                <div className="text-xs text-fog">ANTHROPIC_API_KEY in .env · model {model}</div>
              </dt>
              <dd>{aiEnabled() ? <Badge tone="emerald" dot>Connected</Badge> : <Badge tone="amber">Offline engine</Badge>}</dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt>
                <div>Market data</div>
                <div className="text-xs text-fog">MARKET_DATA_PROVIDER={provider} · 15-min cache · mock fallback</div>
              </dt>
              <dd className="flex gap-1.5">
                {quotes.map((q) => (
                  <Badge key={q.source} tone={q.source === "yahoo" ? "emerald" : "amber"}>
                    {q._count} {q.source}
                  </Badge>
                ))}
              </dd>
            </div>
          </dl>
        </Card>

        <Card className="animate-fade-up">
          <CardHeader eyebrow="Local database" icon={Database} title="SQLite · prisma/dev.db" />
          <div className="grid grid-cols-3 gap-4 p-5">
            {[
              ["Holdings", counts[0]],
              ["Trades", counts[1]],
              ["Modules", counts[2]],
              ["Assessments", counts[3]],
              ["Applications", counts[4]],
              ["Memos", counts[5]],
            ].map(([k, v]) => (
              <div key={k as string}>
                <div className="eyebrow">{k}</div>
                <div className="num mt-1 text-xl">{v}</div>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 border-t border-hairline px-5 py-3 text-xs text-fog">
            <LineChart className="h-3.5 w-3.5" /> Browse raw tables with <code className="num text-gold">npm run db:studio</code>
          </div>
        </Card>
      </div>
    </div>
  );
}
