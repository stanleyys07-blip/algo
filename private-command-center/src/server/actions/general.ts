"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { restoreDataset } from "@/lib/backup";
import { prisma } from "@/lib/db";
import { PILLARS } from "@/lib/types";
import type { ActionResult } from "@/server/actions/portfolio";

function done(message?: string): ActionResult {
  revalidatePath("/", "layout");
  return { ok: true, message };
}
function fail(e: unknown): ActionResult {
  if (e instanceof z.ZodError) return { ok: false, error: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
}

export async function addFocusTask(input: unknown): Promise<ActionResult> {
  try {
    const d = z.object({ title: z.string().trim().min(1).max(200), pillar: z.enum(PILLARS) }).parse(input);
    const today = new Date();
    today.setHours(8, 0, 0, 0);
    await prisma.focusTask.create({ data: { ...d, forDate: today } });
    return done("Added to today's focus");
  } catch (e) {
    return fail(e);
  }
}

export async function toggleFocusTask(id: string): Promise<ActionResult> {
  try {
    const t = await prisma.focusTask.findUniqueOrThrow({ where: { id } });
    await prisma.focusTask.update({ where: { id }, data: { done: !t.done } });
    return done();
  } catch (e) {
    return fail(e);
  }
}

export async function deleteFocusTask(id: string): Promise<ActionResult> {
  try {
    await prisma.focusTask.delete({ where: { id } });
    return done();
  } catch (e) {
    return fail(e);
  }
}

/** Carry yesterday's unfinished tasks forward to today. */
export async function rollForwardFocus(): Promise<ActionResult> {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const forDate = new Date(today);
    forDate.setHours(8);
    const r = await prisma.focusTask.updateMany({ where: { done: false, forDate: { lt: today } }, data: { forDate } });
    return done(`Rolled ${r.count} task(s) forward`);
  } catch (e) {
    return fail(e);
  }
}

export async function updateSettings(input: unknown): Promise<ActionResult> {
  try {
    const d = z
      .object({
        ownerName: z.string().trim().min(1).max(60),
        secondaryCurrency: z.string().trim().length(3).transform((s) => s.toUpperCase()),
        benchmark: z.enum(["SPY", "VT", "QQQ"]),
        riskFreeRate: z.coerce.number().min(0).max(0.2),
        degreeTitle: z.string().trim().max(120),
        institution: z.string().trim().max(120),
      })
      .parse(input);
    await prisma.settings.upsert({ where: { id: 1 }, update: d, create: { id: 1, ...d } });
    await prisma.quoteCache.deleteMany({ where: { symbol: { endsWith: "=X" } } });
    return done("Settings saved");
  } catch (e) {
    return fail(e);
  }
}

export async function restoreBackup(json: string): Promise<ActionResult> {
  try {
    const counts = await restoreDataset(prisma, JSON.parse(json));
    return done(`Restored ${counts.holdings} holdings, ${counts.trades} trades, ${counts.modules} modules, ${counts.applications} applications`);
  } catch (e) {
    return fail(e);
  }
}

export async function savePlanBudget(input: { monthlyBudget: number; minOrder: number }): Promise<ActionResult> {
  try {
    const d = z.object({ monthlyBudget: z.coerce.number().min(0).max(1_000_000), minOrder: z.coerce.number().min(0).max(10_000) }).parse(input);
    await prisma.settings.upsert({ where: { id: 1 }, update: d, create: { id: 1, ...d } });
    return done("Monthly budget saved");
  } catch (e) {
    return fail(e);
  }
}

export async function savePlanConfig(config: unknown): Promise<ActionResult> {
  try {
    const c = z
      .object({
        groups: z
          .array(
            z.object({
              id: z.string().min(1).max(40),
              name: z.string().trim().min(1).max(60),
              target: z.number().min(0).max(1),
              blurb: z.string().max(200),
              buyTicker: z.string().trim().max(20),
            }),
          )
          .min(1)
          .max(10),
        assign: z.record(z.string()),
      })
      .parse(config);
    const sum = c.groups.reduce((a, g) => a + g.target, 0);
    if (Math.abs(sum - 1) > 0.005) throw new Error(`Targets add up to ${(sum * 100).toFixed(0)}% — they need to total 100%`);
    await prisma.settings.upsert({ where: { id: 1 }, update: { planConfig: JSON.stringify(c) }, create: { id: 1, planConfig: JSON.stringify(c) } });
    return done("Plan saved");
  } catch (e) {
    return fail(e);
  }
}

export async function resetPlanConfig(): Promise<ActionResult> {
  try {
    await prisma.settings.update({ where: { id: 1 }, data: { planConfig: "" } });
    return done("Plan reset to the default groups");
  } catch (e) {
    return fail(e);
  }
}
