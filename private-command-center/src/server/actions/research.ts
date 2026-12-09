"use server";

import { revalidatePath } from "next/cache";

import { getDesk } from "@/lib/research/load";
import type { ActionResult } from "@/server/actions/portfolio";

export async function refreshResearch(): Promise<ActionResult> {
  try {
    const d = await getDesk({ force: true });
    revalidatePath("/portfolio/desk");
    return { ok: d.status.tone !== "down", ...(d.status.tone === "down" ? { error: d.status.text } : { message: d.status.text }) } as ActionResult;
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Refresh failed" };
  }
}
