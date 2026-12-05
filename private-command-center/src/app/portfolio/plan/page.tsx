import { PlanView } from "@/components/plan/PlanView";
import { PageHeader } from "@/components/ui/primitives";
import { parsePlanConfig } from "@/lib/plan/plan";
import { getPlan } from "@/lib/plan/load";

export default async function PlanPage() {
  const { plan, settings, snapshot } = await getPlan();
  return (
    <div>
      <PageHeader
        eyebrow="Portfolio · Monthly plan"
        title={
          <>
            Monthly <span className="italic text-gold">Investing Plan</span>
          </>
        }
        subtitle="Tell it how much you invest each month and it shows exactly where the money should go to move your portfolio toward a healthier mix — without selling anything."
      />
      <PlanView
        plan={plan}
        config={parsePlanConfig(settings.planConfig)}
        base={snapshot.baseCurrency}
        home={snapshot.secondaryCurrency}
        homeFx={snapshot.fx[snapshot.secondaryCurrency] ?? null}
        minOrder={settings.minOrder}
        holdings={snapshot.positions.map((p) => ({ ticker: p.ticker, name: p.name, assetClass: p.assetClass, sector: p.sector }))}
      />
    </div>
  );
}
