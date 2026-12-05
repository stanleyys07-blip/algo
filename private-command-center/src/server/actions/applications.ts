"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { ALL_STAGES, CHECKLIST_CATEGORIES, CHECKLIST_STATUSES, PRIORITIES, SCHOLARSHIP_STATUSES, stagesFor, TRACKS } from "@/lib/types";
import type { ActionResult } from "@/server/actions/portfolio";

const optStr = z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(500).nullable().optional());
const optNum = z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().finite().nullable());
const optDate = z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.date().nullable());

function done(message?: string): ActionResult {
  revalidatePath("/", "layout");
  return { ok: true, message };
}
function fail(e: unknown): ActionResult {
  if (e instanceof z.ZodError) return { ok: false, error: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
}

const appSchema = z.object({
  track: z.enum(TRACKS).default("MASTERS"),
  division: optStr,
  compensation: optNum,
  referral: optStr,
  university: z.string().trim().min(1).max(120),
  program: z.string().trim().min(1).max(160),
  country: z.string().trim().min(1).max(60),
  city: optStr,
  intake: z.string().trim().min(1).max(40),
  stage: z.enum(ALL_STAGES as [string, ...string[]]),
  priority: z.enum(PRIORITIES),
  deadline: z.coerce.date(),
  scholarshipDeadline: optDate,
  scholarshipName: optStr,
  scholarshipStatus: z.enum(SCHOLARSHIP_STATUSES).default("NONE"),
  tuition: optNum,
  tuitionCurrency: z.string().trim().length(3).transform((s) => s.toUpperCase()).default("GBP"),
  portalUrl: optStr,
  notes: optStr,
});

const DEFAULT_CHECKLIST = [
  { category: "DOCUMENT", label: "Personal statement / SOP" },
  { category: "DOCUMENT", label: "CV" },
  { category: "DOCUMENT", label: "Transcripts" },
  { category: "TEST", label: "GMAT / GRE / IELTS" },
  { category: "REFEREE", label: "Referee 1" },
  { category: "REFEREE", label: "Referee 2" },
];

const INTERNSHIP_CHECKLIST = [
  { category: "DOCUMENT", label: "CV (1 page, tailored)" },
  { category: "DOCUMENT", label: "Cover letter / motivation answers" },
  { category: "TEST", label: "Online tests (numerical / situational)" },
  { category: "TEST", label: "Video interview (e.g. HireVue)" },
  { category: "OTHER", label: "Networking / referral" },
  { category: "OTHER", label: "Technical prep (accounting, valuation, markets)" },
];

export async function upsertApplication(id: string | null, input: unknown): Promise<ActionResult> {
  try {
    const data = appSchema.parse(input);
    if (!stagesFor(data.track).includes(data.stage as never)) throw new Error(`Stage ${data.stage} is not valid for ${data.track.toLowerCase()} applications`);
    if (id) await prisma.application.update({ where: { id }, data });
    else {
      const list = data.track === "INTERNSHIP" ? INTERNSHIP_CHECKLIST : DEFAULT_CHECKLIST;
      await prisma.application.create({ data: { ...data, checklist: { create: list.map((c, i) => ({ ...c, sortOrder: i })) } } });
    }
    return done(`${data.university} saved`);
  } catch (e) {
    return fail(e);
  }
}

export async function moveStage(id: string, stage: string): Promise<ActionResult> {
  try {
    const app = await prisma.application.findUniqueOrThrow({ where: { id }, select: { track: true } });
    if (!stagesFor(app.track).includes(stage as never)) throw new Error(`Invalid stage ${stage}`);
    await prisma.application.update({ where: { id }, data: { stage } });
    return done();
  } catch (e) {
    return fail(e);
  }
}

export async function deleteApplication(id: string): Promise<ActionResult> {
  try {
    await prisma.application.delete({ where: { id } });
    return done();
  } catch (e) {
    return fail(e);
  }
}

const itemSchema = z.object({
  applicationId: z.string().min(1),
  category: z.enum(CHECKLIST_CATEGORIES),
  label: z.string().trim().min(1).max(160),
  detail: optStr,
  status: z.enum(CHECKLIST_STATUSES).default("TODO"),
  dueDate: optDate,
});

export async function upsertChecklistItem(id: string | null, input: unknown): Promise<ActionResult> {
  try {
    const data = itemSchema.parse(input);
    if (id) await prisma.checklistItem.update({ where: { id }, data });
    else {
      const n = await prisma.checklistItem.count({ where: { applicationId: data.applicationId } });
      await prisma.checklistItem.create({ data: { ...data, sortOrder: n } });
    }
    return done(`${data.label} saved`);
  } catch (e) {
    return fail(e);
  }
}

export async function cycleChecklistStatus(id: string): Promise<ActionResult> {
  try {
    const item = await prisma.checklistItem.findUniqueOrThrow({ where: { id } });
    const next = item.status === "TODO" ? "IN_PROGRESS" : item.status === "IN_PROGRESS" ? "DONE" : "TODO";
    await prisma.checklistItem.update({ where: { id }, data: { status: next } });
    return done();
  } catch (e) {
    return fail(e);
  }
}

export async function deleteChecklistItem(id: string): Promise<ActionResult> {
  try {
    await prisma.checklistItem.delete({ where: { id } });
    return done();
  } catch (e) {
    return fail(e);
  }
}

/** Adds clearly-labelled example internships so the tracker isn't empty on first visit. */
export async function addExampleInternships(): Promise<ActionResult> {
  try {
    const { sampleInternships } = await import("@/lib/applications/examples");
    for (const a of sampleInternships(new Date())) {
      const { checklist, ...rest } = a;
      await prisma.application.create({ data: { ...rest, checklist: { create: checklist.map((c, i) => ({ ...c, sortOrder: i })) } } });
    }
    return done("Added example internships — edit or delete them freely");
  } catch (e) {
    return fail(e);
  }
}
