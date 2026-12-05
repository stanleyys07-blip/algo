import { Suspense } from "react";

import { Pipeline } from "@/components/applications/Pipeline";
import { PageHeader } from "@/components/ui/primitives";
import { nextDeadline } from "@/lib/applications/calc";
import { shortDate } from "@/lib/format";
import { getApplications } from "@/lib/loaders";

export default async function ApplicationsPage() {
  const apps = await getApplications("MASTERS");
  const next = nextDeadline(apps);
  const examples = apps.some((a) => a.notes?.startsWith("Example entry"));
  return (
    <div>
      <PageHeader
        eyebrow="Master's · Application command center"
        title={
          <>
            Applications <span className="italic text-gold">Pipeline</span>
          </>
        }
        subtitle={
          <>
            {apps.length} programmes tracked{next ? ` · next deadline ${next.university}, ${shortDate(next.deadline)}` : ""}.
            {examples && <span className="text-amber"> Includes example programmes — replace them with your real shortlist.</span>}
          </>
        }
      />
      <Suspense>
        <Pipeline apps={apps} track="MASTERS" />
      </Suspense>
    </div>
  );
}
