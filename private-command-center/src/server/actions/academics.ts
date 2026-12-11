"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { prisma } from "@/lib/db";
import { ASSESSMENT_TYPES } from "@/lib/types";
import type { ActionResult } from "@/server/actions/portfolio";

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

const moduleSchema = z.object({
  code: z.string().trim().min(1).max(20),
  title: z.string().trim().min(1).max(120),
  session: z.string().trim().min(1).max(20),
  term: z.string().trim().max(40).default(""),
  credits: z.coerce.number().int().positive(),
  targetMark: optNum,
});

export async function upsertModule(id: string | null, input: unknown): Promise<ActionResult> {
  try {
    const data = moduleSchema.parse(input);
    if (id) await prisma.module.update({ where: { id }, data });
    else await prisma.module.create({ data });
    return done(`${data.title} saved`);
  } catch (e) {
    return fail(e);
  }
}

export async function deleteModule(id: string): Promise<ActionResult> {
  try {
    await prisma.module.delete({ where: { id } });
    return done();
  } catch (e) {
    return fail(e);
  }
}

const assessmentSchema = z.object({
  moduleId: z.string().min(1),
  title: z.string().trim().min(1).max(120),
  type: z.enum(ASSESSMENT_TYPES),
  weight: z.coerce.number().min(0).max(100),
  mark: optNum.refine((v) => v === null || (v >= 0 && v <= 100), "Mark must be 0–100"),
  dueDate: optDate,
  dueLabel: z.string().trim().max(80).optional().nullable(),
});

export async function upsertAssessment(id: string | null, input: unknown): Promise<ActionResult> {
  try {
    const data = assessmentSchema.parse(input);
    if (id) await prisma.assessment.update({ where: { id }, data });
    else {
      const count = await prisma.assessment.count({ where: { moduleId: data.moduleId } });
      await prisma.assessment.create({ data: { ...data, sortOrder: count } });
    }
    return done(`${data.title} saved`);
  } catch (e) {
    return fail(e);
  }
}

export async function setMark(id: string, mark: number | null): Promise<ActionResult> {
  try {
    if (mark !== null && (!Number.isFinite(mark) || mark < 0 || mark > 100)) throw new Error("Mark must be 0–100");
    const a = await prisma.assessment.update({ where: { id }, data: { mark }, include: { module: true } });
    return done(mark === null ? `Cleared ${a.module.title} · ${a.title}` : `${a.module.title} · ${a.title}: ${mark}%`);
  } catch (e) {
    return fail(e);
  }
}

export async function deleteAssessment(id: string): Promise<ActionResult> {
  try {
    await prisma.assessment.delete({ where: { id } });
    return done();
  } catch (e) {
    return fail(e);
  }
}

export async function updateAcademicSettings(input: unknown): Promise<ActionResult> {
  try {
    const data = z
      .object({
        targetMark: z.coerce.number().min(0).max(100),
        currentSession: z.string().trim().min(1),
        yearWeights: z.string().refine((s) => {
          try {
            const o = JSON.parse(s);
            return typeof o === "object" && o !== null && Object.values(o).every((v) => typeof v === "number");
          } catch {
            return false;
          }
        }, 'Session weights must be JSON like {"2025/26":0.4,"2026/27":0.6}'),
      })
      .parse(input);
    await prisma.settings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
    return done("Academic settings saved");
  } catch (e) {
    return fail(e);
  }
}
