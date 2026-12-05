import { GradeTracker } from "@/components/academics/GradeTracker";
import { PageHeader } from "@/components/ui/primitives";
import { getSettings, parseYearWeights } from "@/lib/db";
import { getModules } from "@/lib/loaders";

export default async function AcademicsPage() {
  const [settings, modules] = await Promise.all([getSettings(), getModules()]);
  return (
    <div>
      <PageHeader
        eyebrow={`Academics · ${settings.institution} · ${settings.degreeTitle}`}
        title={
          <>
            Grade <span className="italic text-gold">Tracker</span>
          </>
        }
        subtitle="Credit-weighted module ledger with banked marks, the exact average you need on everything still to come, and a what-if simulator. UK Honours bands."
      />
      <GradeTracker modules={modules} target={settings.targetMark} currentSession={settings.currentSession} yearWeights={parseYearWeights(settings.yearWeights)} />
    </div>
  );
}
