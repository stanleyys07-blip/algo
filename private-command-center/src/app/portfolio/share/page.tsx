import { ShareView } from "@/components/share/ShareView";
import { getShareData } from "@/lib/share/load";

export default async function SharePage() {
  const d = await getShareData();
  return (
    <div className="pt-2">
      <header className="mx-auto mb-6 max-w-5xl animate-fade-up">
        <div className="eyebrow">Privacy view</div>
        <h1 className="display mt-2 text-4xl">
          {d.owner}&apos;s <span className="italic text-gold">Portfolio</span>
        </h1>
      </header>
      <ShareView d={d} />
    </div>
  );
}
