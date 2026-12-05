import { CandlestickChart } from "lucide-react";

import { TradesTable } from "@/components/portfolio/TradesTable";
import { Card, CardHeader, PageHeader, Stat } from "@/components/ui/primitives";
import { getSettings, prisma } from "@/lib/db";
import { money } from "@/lib/format";
import { sum } from "@/lib/utils";

export default async function TradesPage() {
  const [trades, settings] = await Promise.all([prisma.trade.findMany({ orderBy: { tradedAt: "desc" } }), getSettings()]);
  const ccy = settings.baseCurrency;
  const buys = trades.filter((t) => t.side === "BUY");
  const sells = trades.filter((t) => t.side === "SELL");
  const realized = sum(sells.map((t) => t.realizedPnl ?? 0));
  const wins = sells.filter((t) => (t.realizedPnl ?? 0) > 0).length;
  const ytd = trades.filter((t) => t.tradedAt.getFullYear() === new Date().getFullYear());

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Portfolio · Ledger" title="Trade Ledger" subtitle="Every fill, with realised P&L on sells computed against average cost at the time of sale." />
      <Card className="animate-fade-up">
        <div className="grid grid-cols-2 gap-6 p-6 md:grid-cols-5">
          <Stat label="Fills" value={trades.length} sub={`${buys.length} buys · ${sells.length} sells`} />
          <Stat label="Bought" value={money(sum(buys.map((t) => t.quantity * t.price)), ccy)} />
          <Stat label="Sold" value={money(sum(sells.map((t) => t.quantity * t.price)), ccy)} />
          <Stat label="Realised P&L" value={money(realized, ccy, { sign: true })} tone={realized >= 0 ? "pos" : "neg"} sub={sells.length ? `${wins}/${sells.length} winning sells` : undefined} />
          <Stat label="Fills this year" value={ytd.length} sub={money(sum(ytd.map((t) => t.quantity * t.price)), ccy) + " turnover"} />
        </div>
      </Card>
      <Card className="animate-fade-up">
        <CardHeader eyebrow="Fills" icon={CandlestickChart} title="All trades" className="pb-4" />
        <TradesTable
          trades={trades.map((t) => ({
            id: t.id,
            ticker: t.ticker,
            side: t.side,
            quantity: t.quantity,
            price: t.price,
            fees: t.fees,
            currency: t.currency,
            realizedPnl: t.realizedPnl,
            tradedAt: t.tradedAt.toISOString(),
            note: t.note,
          }))}
        />
      </Card>
    </div>
  );
}
