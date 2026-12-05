// Portable dataset format shared by: the seed script, JSON backup export, and JSON restore.
// Dates are ISO strings so the file is human-readable and diff-friendly.

import type { PrismaClient } from "@prisma/client";
import { z } from "zod";

const iso = z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Invalid date");

export const datasetSchema = z.object({
  version: z.literal(1),
  exportedAt: iso.optional(),
  settings: z
    .object({
      ownerName: z.string(),
      baseCurrency: z.string(),
      secondaryCurrency: z.string(),
      benchmark: z.string(),
      riskFreeRate: z.number(),
      targetMark: z.number(),
      currentSession: z.string(),
      yearWeights: z.string(),
      degreeTitle: z.string(),
      institution: z.string(),
      monthlyBudget: z.number(),
      minOrder: z.number(),
      planConfig: z.string(),
    })
    .partial()
    .optional(),
  holdings: z.array(
    z.object({
      ticker: z.string(),
      name: z.string(),
      assetClass: z.string(),
      sector: z.string(),
      geography: z.string(),
      currency: z.string(),
      quantity: z.number(),
      avgCost: z.number(),
      manualPrice: z.number().nullable().optional(),
      notes: z.string().nullable().optional(),
      volOverride: z.number().nullable().optional(),
      betaOverride: z.number().nullable().optional(),
      expReturnOverride: z.number().nullable().optional(),
    }),
  ),
  trades: z.array(
    z.object({
      ticker: z.string(),
      side: z.enum(["BUY", "SELL"]),
      quantity: z.number(),
      price: z.number(),
      fees: z.number().optional(),
      currency: z.string(),
      realizedPnl: z.number().nullable().optional(),
      tradedAt: iso,
      note: z.string().nullable().optional(),
    }),
  ),
  modules: z.array(
    z.object({
      code: z.string(),
      title: z.string(),
      session: z.string(),
      term: z.string(),
      credits: z.number(),
      targetMark: z.number().nullable().optional(),
      assessments: z.array(
        z.object({
          title: z.string(),
          type: z.string(),
          weight: z.number(),
          mark: z.number().nullable().optional(),
          dueDate: iso.nullable().optional(),
          dueLabel: z.string().nullable().optional(),
        }),
      ),
    }),
  ),
  applications: z.array(
    z.object({
      track: z.string().optional(),
      division: z.string().nullable().optional(),
      compensation: z.number().nullable().optional(),
      referral: z.string().nullable().optional(),
      university: z.string(),
      program: z.string(),
      country: z.string(),
      city: z.string().nullable().optional(),
      intake: z.string(),
      stage: z.string(),
      priority: z.string().optional(),
      deadline: iso,
      scholarshipDeadline: iso.nullable().optional(),
      scholarshipName: z.string().nullable().optional(),
      scholarshipStatus: z.string().optional(),
      tuition: z.number().nullable().optional(),
      tuitionCurrency: z.string().optional(),
      portalUrl: z.string().nullable().optional(),
      notes: z.string().nullable().optional(),
      checklist: z.array(
        z.object({
          category: z.string(),
          label: z.string(),
          detail: z.string().nullable().optional(),
          status: z.string().optional(),
          dueDate: iso.nullable().optional(),
        }),
      ),
    }),
  ),
  focusTasks: z
    .array(z.object({ title: z.string(), pillar: z.string(), done: z.boolean().optional(), forDate: iso }))
    .optional(),
});

export type Dataset = z.infer<typeof datasetSchema>;

const d = (s: string | null | undefined) => (s ? new Date(s) : null);

/** Replace all user data with the dataset (quote cache and memos are kept/cleared appropriately). */
export async function restoreDataset(prisma: PrismaClient, raw: unknown) {
  const data = datasetSchema.parse(raw);
  await prisma.$transaction(async (tx) => {
    await tx.checklistItem.deleteMany();
    await tx.application.deleteMany();
    await tx.assessment.deleteMany();
    await tx.module.deleteMany();
    await tx.trade.deleteMany();
    await tx.holding.deleteMany();
    await tx.focusTask.deleteMany();
    await tx.advisoryMemo.deleteMany();

    await tx.settings.upsert({ where: { id: 1 }, update: data.settings ?? {}, create: { id: 1, ...(data.settings ?? {}) } });

    const idByTicker = new Map<string, string>();
    for (const h of data.holdings) {
      const row = await tx.holding.create({ data: { ...h, ticker: h.ticker.toUpperCase(), manualPrice: h.manualPrice ?? null, notes: h.notes ?? null } });
      idByTicker.set(row.ticker, row.id);
    }
    for (const t of data.trades)
      await tx.trade.create({
        data: {
          ...t,
          ticker: t.ticker.toUpperCase(),
          fees: t.fees ?? 0,
          realizedPnl: t.realizedPnl ?? null,
          note: t.note ?? null,
          tradedAt: new Date(t.tradedAt),
          holdingId: idByTicker.get(t.ticker.toUpperCase()) ?? null,
        },
      });

    for (const m of data.modules)
      await tx.module.create({
        data: {
          code: m.code,
          title: m.title,
          session: m.session,
          term: m.term,
          credits: m.credits,
          targetMark: m.targetMark ?? null,
          assessments: {
            create: m.assessments.map((a, i) => ({ ...a, mark: a.mark ?? null, dueDate: d(a.dueDate), dueLabel: a.dueLabel ?? null, sortOrder: i })),
          },
        },
      });

    for (const a of data.applications)
      await tx.application.create({
        data: {
          ...a,
          deadline: new Date(a.deadline),
          scholarshipDeadline: d(a.scholarshipDeadline),
          checklist: {
            create: a.checklist.map((c, i) => ({ ...c, detail: c.detail ?? null, dueDate: d(c.dueDate), sortOrder: i })),
          },
        },
      });

    for (const f of data.focusTasks ?? []) await tx.focusTask.create({ data: { ...f, forDate: new Date(f.forDate) } });
  });
  return {
    holdings: data.holdings.length,
    trades: data.trades.length,
    modules: data.modules.length,
    applications: data.applications.length,
  };
}

export async function exportDataset(prisma: PrismaClient): Promise<Dataset> {
  const [s, holdings, trades, modules, applications, focusTasks] = await Promise.all([
    prisma.settings.findUnique({ where: { id: 1 } }),
    prisma.holding.findMany({ orderBy: { ticker: "asc" } }),
    prisma.trade.findMany({ orderBy: { tradedAt: "asc" } }),
    prisma.module.findMany({ include: { assessments: { orderBy: { sortOrder: "asc" } } }, orderBy: [{ session: "asc" }, { code: "asc" }] }),
    prisma.application.findMany({ include: { checklist: { orderBy: { sortOrder: "asc" } } }, orderBy: { deadline: "asc" } }),
    prisma.focusTask.findMany({ orderBy: { forDate: "asc" } }),
  ]);
  const iso = (x: Date | null) => (x ? x.toISOString() : null);
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: s
      ? {
          ownerName: s.ownerName,
          baseCurrency: s.baseCurrency,
          secondaryCurrency: s.secondaryCurrency,
          benchmark: s.benchmark,
          riskFreeRate: s.riskFreeRate,
          targetMark: s.targetMark,
          currentSession: s.currentSession,
          yearWeights: s.yearWeights,
          degreeTitle: s.degreeTitle,
          institution: s.institution,
          monthlyBudget: s.monthlyBudget,
          minOrder: s.minOrder,
          planConfig: s.planConfig,
        }
      : undefined,
    holdings: holdings.map(({ ticker, name, assetClass, sector, geography, currency, quantity, avgCost, manualPrice, notes, volOverride, betaOverride, expReturnOverride }) => ({
      ticker, name, assetClass, sector, geography, currency, quantity, avgCost, manualPrice, notes, volOverride, betaOverride, expReturnOverride,
    })),
    trades: trades.map((t) => ({
      ticker: t.ticker,
      side: t.side as "BUY" | "SELL",
      quantity: t.quantity,
      price: t.price,
      fees: t.fees,
      currency: t.currency,
      realizedPnl: t.realizedPnl,
      tradedAt: t.tradedAt.toISOString(),
      note: t.note,
    })),
    modules: modules.map((m) => ({
      code: m.code,
      title: m.title,
      session: m.session,
      term: m.term,
      credits: m.credits,
      targetMark: m.targetMark,
      assessments: m.assessments.map((a) => ({ title: a.title, type: a.type, weight: a.weight, mark: a.mark, dueDate: iso(a.dueDate), dueLabel: a.dueLabel })),
    })),
    applications: applications.map((a) => ({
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
      scholarshipDeadline: iso(a.scholarshipDeadline),
      scholarshipName: a.scholarshipName,
      scholarshipStatus: a.scholarshipStatus,
      tuition: a.tuition,
      tuitionCurrency: a.tuitionCurrency,
      portalUrl: a.portalUrl,
      notes: a.notes,
      checklist: a.checklist.map((c) => ({ category: c.category, label: c.label, detail: c.detail, status: c.status, dueDate: iso(c.dueDate) })),
    })),
    focusTasks: focusTasks.map((f) => ({ title: f.title, pillar: f.pillar, done: f.done, forDate: f.forDate.toISOString() })),
  };
}
