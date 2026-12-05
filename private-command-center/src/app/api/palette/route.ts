import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const [holdings, modules, apps] = await Promise.all([
    prisma.holding.findMany({ select: { ticker: true, name: true, currency: true }, orderBy: { ticker: "asc" } }),
    prisma.module.findMany({ include: { assessments: { orderBy: { sortOrder: "asc" } } }, orderBy: [{ session: "desc" }, { code: "asc" }] }),
    prisma.application.findMany({ select: { id: true, university: true, program: true, track: true }, orderBy: { deadline: "asc" } }),
  ]);
  const pendingFirst = modules
    .flatMap((m) => m.assessments.map((a) => ({ id: a.id, label: `${m.title} · ${a.title} (${a.weight}%)`, mark: a.mark })))
    .sort((a, b) => Number(a.mark !== null) - Number(b.mark !== null));
  return Response.json({
    tickers: holdings,
    pendingAssessments: pendingFirst,
    applications: apps.map((a) => ({ id: a.id, label: `${a.track === "INTERNSHIP" ? "Internship · " : "Master's · "}${a.university} — ${a.program}` })),
  });
}
