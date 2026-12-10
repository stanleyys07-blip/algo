import { ShareView } from "@/components/share/ShareView";
import { PageHeader } from "@/components/ui/primitives";
import { getShareData } from "@/lib/share/load";

export default async function SharePage() {
  const d = await getShareData();
  return (
    <div>
      <PageHeader
        eyebrow="Portfolio · Privacy view"
        title={
          <>
            {d.owner}&apos;s <span className="italic text-gold">Performance</span>
          </>
        }
        subtitle="How the portfolio is doing against popular ETFs, and what it holds — shown only in percentages, so you can show it to anyone."
      />
      <ShareView d={d} />
    </div>
  );
}
