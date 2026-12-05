import { Suspense } from "react";

import { Pipeline } from "@/components/applications/Pipeline";
import { PageHeader } from "@/components/ui/primitives";
import { nextDeadline } from "@/lib/applications/calc";
import { shortDate } from "@/lib/format";
import { getApplications } from "@/lib/loaders";

export default async function InternshipsPage() {
  const apps = await getApplications("INTERNSHIP");
  const live = apps.filter((a) => a.stage !== "REJECTED");
  const next = nextDeadline(live);
  const offers = apps.filter((a) => a.stage === "OFFER").length;
  const inProcess = apps.filter((a) => ["ONLINE_TEST", "INTERVIEW", "ASSESSMENT_CENTRE"].includes(a.stage)).length;
  const examples = apps.some((a) => a.notes?.startsWith("Example entry"));
  return (
    <div>
      <PageHeader
        eyebrow="Careers · Internship tracker"
        title={
          <>
            Internship <span className="italic text-gold">Pipeline</span>
          </>
        }
        subtitle={
          <>
            {apps.length} applications · {inProcess} in process · {offers} offer{offers === 1 ? "" : "s"}
            {next ? ` · next deadline ${next.university}, ${shortDate(next.deadline)}` : ""}.
            {examples && <span className="text-amber"> Includes example entries — replace them with your real applications.</span>}
          </>
        }
      />
      <Suspense>
        <Pipeline apps={apps} track="INTERNSHIP" />
      </Suspense>
    </div>
  );
}
