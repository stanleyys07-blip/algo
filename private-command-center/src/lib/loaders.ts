import "server-only";

import type { ModuleLite } from "@/lib/academics/calc";
import type { ApplicationLite } from "@/lib/applications/calc";
import { prisma } from "@/lib/db";

export async function getModules(): Promise<ModuleLite[]> {
  const rows = await prisma.module.findMany({
    include: { assessments: { orderBy: [{ sortOrder: "asc" }] } },
    orderBy: [{ session: "desc" }, { createdAt: "asc" }],
  });
  return rows.map((m) => ({
    id: m.id,
    code: m.code,
    title: m.title,
    session: m.session,
    term: m.term,
    credits: m.credits,
    targetMark: m.targetMark,
    assessments: m.assessments.map((a) => ({
      id: a.id,
      title: a.title,
      type: a.type,
      weight: a.weight,
      mark: a.mark,
      dueDate: a.dueDate?.toISOString() ?? null,
      dueLabel: a.dueLabel,
    })),
  }));
}

export async function getApplications(track?: "MASTERS" | "INTERNSHIP"): Promise<ApplicationLite[]> {
  const rows = await prisma.application.findMany({
    where: track ? { track } : undefined,
    include: { checklist: { orderBy: { sortOrder: "asc" } } },
    orderBy: { deadline: "asc" },
  });
  return rows.map((a) => ({
    id: a.id,
    track: a.track,
    division: a.division,
    compensation: a.compensation,
    referral: a.referral,
    university: a.university,
    program: a.program,
    country: a.country,
    city: a.city,
    intake: a.intake,
    stage: a.stage,
    priority: a.priority,
    deadline: a.deadline.toISOString(),
    scholarshipDeadline: a.scholarshipDeadline?.toISOString() ?? null,
    scholarshipName: a.scholarshipName,
    scholarshipStatus: a.scholarshipStatus,
    tuition: a.tuition,
    tuitionCurrency: a.tuitionCurrency,
    portalUrl: a.portalUrl,
    notes: a.notes,
    checklist: a.checklist.map((c) => ({ id: c.id, category: c.category, label: c.label, detail: c.detail, status: c.status, dueDate: c.dueDate?.toISOString() ?? null })),
  }));
}

/** Upcoming unmarked assessments (for the overview and action queue). */
export function upcomingAssessments(modules: ModuleLite[], horizonDays = 60, now = new Date()) {
  const out: { id: string; module: string; title: string; weight: number; dueDate: string; dueLabel: string | null; days: number }[] = [];
  for (const m of modules)
    for (const a of m.assessments) {
      if (a.mark !== null || !a.dueDate) continue;
      const days = (new Date(a.dueDate).getTime() - now.getTime()) / 86_400_000;
      if (days >= -1 && days <= horizonDays) out.push({ id: a.id, module: m.title, title: a.title, weight: a.weight, dueDate: a.dueDate, dueLabel: a.dueLabel, days });
    }
  return out.sort((x, y) => x.days - y.days);
}
