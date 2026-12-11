import Papa from "papaparse";

import { exportDataset } from "@/lib/backup";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

const stamp = () => new Date().toISOString().slice(0, 10);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const format = url.searchParams.get("format") ?? "json";
  const table = url.searchParams.get("table") ?? "holdings";

  if (format === "json") {
    const data = await exportDataset(prisma);
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="command-center-backup-${stamp()}.json"`,
      },
    });
  }

  let rows: Record<string, unknown>[];
  switch (table) {
    case "holdings":
      rows = (await prisma.holding.findMany({ orderBy: { ticker: "asc" } })).map(({ id: _id, createdAt: _c, updatedAt: _u, ...r }) => r);
      break;
    case "trades":
      rows = (await prisma.trade.findMany({ orderBy: { tradedAt: "asc" } })).map(({ id: _id, holdingId: _h, ...r }) => ({ ...r, tradedAt: r.tradedAt.toISOString() }));
      break;
    case "assessments":
      rows = (await prisma.assessment.findMany({ include: { module: true }, orderBy: [{ moduleId: "asc" }, { sortOrder: "asc" }] })).map((a) => ({
        session: a.module.session,
        moduleCode: a.module.code,
        module: a.module.title,
        credits: a.module.credits,
        assessment: a.title,
        type: a.type,
        weight: a.weight,
        mark: a.mark,
        due: a.dueDate?.toISOString().slice(0, 10) ?? a.dueLabel ?? "",
      }));
      break;
    case "applications":
      rows = (await prisma.application.findMany({ include: { checklist: true }, orderBy: { deadline: "asc" } })).map((a) => ({
        university: a.university,
        program: a.program,
        country: a.country,
        intake: a.intake,
        stage: a.stage,
        priority: a.priority,
        deadline: a.deadline.toISOString(),
        scholarship: a.scholarshipName ?? "",
        scholarshipStatus: a.scholarshipStatus,
        scholarshipDeadline: a.scholarshipDeadline?.toISOString() ?? "",
        checklistDone: a.checklist.filter((c) => c.status === "DONE").length,
        checklistTotal: a.checklist.length,
      }));
      break;
    default:
      return Response.json({ error: "Unknown table" }, { status: 400 });
  }
  return new Response(Papa.unparse(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${table}-${stamp()}.csv"`,
    },
  });
}
