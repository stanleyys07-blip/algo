// Applications pipeline helpers: urgency, readiness and the next-7-days action queue.

import { MS_DAY } from "@/lib/format";
import type { Stage } from "@/lib/types";

export interface ChecklistLite {
  id: string;
  category: string;
  label: string;
  detail: string | null;
  status: string;
  dueDate: string | null;
}

export interface ApplicationLite {
  id: string;
  track: string;
  division: string | null;
  compensation: number | null;
  referral: string | null;
  university: string;
  program: string;
  country: string;
  city: string | null;
  intake: string;
  stage: string;
  priority: string;
  deadline: string;
  scholarshipDeadline: string | null;
  scholarshipName: string | null;
  scholarshipStatus: string;
  tuition: number | null;
  tuitionCurrency: string;
  portalUrl: string | null;
  notes: string | null;
  checklist: ChecklistLite[];
}

export type Urgency = "overdue" | "critical" | "soon" | "upcoming" | "later" | "done";

const POST_SUBMISSION: Stage[] = ["SUBMITTED", "INTERVIEW", "OFFER", "APPLIED", "ONLINE_TEST", "ASSESSMENT_CENTRE", "REJECTED"];

/** Past the application deadline stage (submitted / in process / closed). */
export function isSubmitted(stage: string) {
  return POST_SUBMISSION.includes(stage as Stage);
}

export function urgency(deadline: string | Date, stage?: string, now = new Date()): Urgency {
  if (stage && isSubmitted(stage)) return "done";
  const d = (new Date(deadline).getTime() - now.getTime()) / MS_DAY;
  if (d < 0) return "overdue";
  if (d <= 7) return "critical";
  if (d <= 21) return "soon";
  if (d <= 60) return "upcoming";
  return "later";
}

export function readiness(app: ApplicationLite) {
  const total = app.checklist.length;
  const done = app.checklist.filter((c) => c.status === "DONE").length;
  const inProgress = app.checklist.filter((c) => c.status === "IN_PROGRESS").length;
  return { total, done, inProgress, pct: total ? (done + inProgress * 0.5) / total : 0 };
}

export interface ActionItem {
  id: string;
  kind: "deadline" | "scholarship" | "task" | "assessment";
  title: string;
  context: string;
  due: string;
  daysLeft: number;
  href: string;
  applicationId?: string;
  checklistId?: string;
}

/** Everything due in the next `horizon` days (and anything overdue that is still open). */
export function actionQueue(apps: ApplicationLite[], horizon = 7, now = new Date()): ActionItem[] {
  const out: ActionItem[] = [];
  const within = (d: string | null) => {
    if (!d) return null;
    const days = (new Date(d).getTime() - now.getTime()) / MS_DAY;
    return days <= horizon ? days : null;
  };
  for (const a of apps) {
    if (a.stage === "REJECTED") continue;
    const ctx = `${a.track === "INTERNSHIP" ? "Internship · " : ""}${a.university} · ${a.program}`;
    if (!isSubmitted(a.stage)) {
      const d = within(a.deadline);
      if (d !== null) out.push({ id: `dl-${a.id}`, kind: "deadline", title: "Submit application", context: ctx, due: a.deadline, daysLeft: d, href: `${a.track === "INTERNSHIP" ? "/internships" : "/applications"}?focus=${a.id}`, applicationId: a.id });
    }
    if (a.scholarshipDeadline && ["NONE", "ELIGIBLE"].includes(a.scholarshipStatus)) {
      const d = within(a.scholarshipDeadline);
      if (d !== null)
        out.push({ id: `sch-${a.id}`, kind: "scholarship", title: a.scholarshipName ?? "Scholarship deadline", context: ctx, due: a.scholarshipDeadline, daysLeft: d, href: `${a.track === "INTERNSHIP" ? "/internships" : "/applications"}?focus=${a.id}`, applicationId: a.id });
    }
    for (const c of a.checklist) {
      if (c.status === "DONE") continue;
      const d = within(c.dueDate);
      if (d !== null)
        out.push({ id: `cl-${c.id}`, kind: "task", title: c.label + (c.detail ? ` — ${c.detail}` : ""), context: ctx, due: c.dueDate!, daysLeft: d, href: `${a.track === "INTERNSHIP" ? "/internships" : "/applications"}?focus=${a.id}`, applicationId: a.id, checklistId: c.id });
    }
  }
  return out.sort((x, y) => x.daysLeft - y.daysLeft);
}

export function nextDeadline(apps: ApplicationLite[], now = new Date()) {
  return apps
    .filter((a) => !isSubmitted(a.stage) && new Date(a.deadline).getTime() >= now.getTime() - MS_DAY)
    .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime())[0];
}
