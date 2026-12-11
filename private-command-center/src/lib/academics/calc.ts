// Grade maths. Mirrors a credit-weighted "banked marks" tracker:
//   module mark   = Σ (assessment weight × mark)            (weights sum to 100 within a module)
//   overall       = Σ (module credits / total credits × module mark)
//   banked        = points already secured toward the overall (out of 100)
//   needed        = (target − banked) / weight still to come
// Pure functions — used on the server for the dashboard and live in the
// browser for the what-if simulator.

export interface AssessmentLite {
  id: string;
  title: string;
  type: string;
  weight: number; // % of module
  mark: number | null;
  dueDate: string | null;
  dueLabel: string | null;
}

export interface ModuleLite {
  id: string;
  code: string;
  title: string;
  session: string;
  term: string;
  credits: number;
  targetMark: number | null;
  assessments: AssessmentLite[];
}

export type ModuleStatus = "Secured" | "Achievable" | "Stretch" | "Out of reach" | "Complete";

export interface ModuleResult {
  id: string;
  code: string;
  title: string;
  credits: number;
  creditShare: number; // share of the session's credits
  weightMarked: number; // % of module assessed
  weightToCome: number;
  banked: number; // module points secured (out of 100)
  averageMarked: number | null; // average on marked work
  target: number;
  needed: number | null; // average needed on remaining work to hit target
  best: number; // best possible module mark
  projected: number | null; // if remaining work matches current average
  status: ModuleStatus;
  weightsOk: boolean;
  weightSum: number;
}

export interface SessionResult {
  session: string;
  target: number;
  totalCredits: number;
  weightMarked: number; // share of overall grade that has a mark (0–100)
  weightToCome: number;
  banked: number; // points secured toward overall (out of 100)
  averageMarked: number | null;
  needed: number | null;
  best: number;
  projected: number | null;
  assessmentsMarked: number;
  assessmentsTotal: number;
  modules: ModuleResult[];
  classification: Classification;
  projectedClassification: Classification;
  headline: string;
}

export interface Classification {
  label: string;
  short: string;
  min: number;
  tone: "gold" | "emerald" | "sky" | "amber" | "crimson" | "mist";
}

/** UK Honours bands. */
export const UK_BANDS: Classification[] = [
  { label: "First-Class Honours", short: "1st", min: 70, tone: "gold" },
  { label: "Upper Second (2:1)", short: "2:1", min: 60, tone: "emerald" },
  { label: "Lower Second (2:2)", short: "2:2", min: 50, tone: "sky" },
  { label: "Third-Class Honours", short: "3rd", min: 40, tone: "amber" },
  { label: "Fail", short: "Fail", min: 0, tone: "crimson" },
];

export function classify(avg: number | null): Classification {
  if (avg === null || Number.isNaN(avg)) return { label: "Not yet classified", short: "—", min: 0, tone: "mist" };
  return UK_BANDS.find((b) => avg >= b.min) ?? UK_BANDS[UK_BANDS.length - 1];
}

/** Within 2 points below a boundary (68–69.99, 58–59.99, …) — most UK exam boards consider these borderline. */
export function borderline(avg: number | null): Classification | null {
  if (avg === null) return null;
  const next = [...UK_BANDS].reverse().find((b) => b.min > avg);
  return next && next.min - avg <= 2 ? next : null;
}

function statusFor(needed: number | null, weightToCome: number): ModuleStatus {
  if (weightToCome <= 0) return "Complete";
  if (needed === null) return "Achievable";
  if (needed <= 0) return "Secured";
  if (needed > 100) return "Out of reach";
  if (needed > 85) return "Stretch";
  return "Achievable";
}

export function computeModule(m: ModuleLite, sessionTarget: number, totalCredits: number, overrides: Record<string, number | null> = {}): ModuleResult {
  const target = m.targetMark ?? sessionTarget;
  let weightMarked = 0;
  let banked = 0;
  let weightSum = 0;
  for (const a of m.assessments) {
    weightSum += a.weight;
    const mk = a.id in overrides ? overrides[a.id] : a.mark;
    if (mk !== null && mk !== undefined) {
      weightMarked += a.weight;
      banked += (a.weight * mk) / 100;
    }
  }
  const weightToCome = Math.max(0, 100 - weightMarked);
  const averageMarked = weightMarked > 0 ? (banked / weightMarked) * 100 : null;
  const needed = weightToCome > 0 ? ((target - banked) / weightToCome) * 100 : null;
  return {
    id: m.id,
    code: m.code,
    title: m.title,
    credits: m.credits,
    creditShare: totalCredits ? m.credits / totalCredits : 0,
    weightMarked,
    weightToCome,
    banked,
    averageMarked,
    target,
    needed,
    best: banked + weightToCome,
    projected: averageMarked === null ? null : banked + (weightToCome * averageMarked) / 100,
    status: statusFor(needed, weightToCome),
    weightsOk: Math.abs(weightSum - 100) < 0.01,
    weightSum,
  };
}

export function computeSession(
  modules: ModuleLite[],
  session: string,
  target: number,
  overrides: Record<string, number | null> = {},
): SessionResult {
  const mods = modules.filter((m) => m.session === session);
  const totalCredits = mods.reduce((s, m) => s + m.credits, 0);
  const results = mods.map((m) => computeModule(m, target, totalCredits, overrides));

  let weightMarked = 0;
  let banked = 0;
  for (const r of results) {
    weightMarked += r.creditShare * r.weightMarked;
    banked += r.creditShare * r.banked;
  }
  const weightToCome = Math.max(0, 100 - weightMarked);
  const averageMarked = weightMarked > 0 ? (banked / weightMarked) * 100 : null;
  const needed = weightToCome > 0 ? ((target - banked) / weightToCome) * 100 : null;
  const projected = averageMarked === null ? null : banked + (weightToCome * averageMarked) / 100;
  const all = mods.flatMap((m) => m.assessments);
  const marked = all.filter((a) => {
    const mk = a.id in overrides ? overrides[a.id] : a.mark;
    return mk !== null && mk !== undefined;
  }).length;

  let headline: string;
  if (needed === null) headline = `Session complete — final overall ${banked.toFixed(1)}%.`;
  else if (needed <= 0) headline = `Target of ${target.toFixed(1)}% is already secured — every remaining mark is upside.`;
  else if (needed > 100) headline = `A ${target.toFixed(1)}% finish is out of reach; best possible is ${(banked + weightToCome).toFixed(1)}%.`;
  else headline = `To finish on ${target.toFixed(1)}% overall, average ${needed.toFixed(1)}% on everything still to come.`;

  return {
    session,
    target,
    totalCredits,
    weightMarked,
    weightToCome,
    banked,
    averageMarked,
    needed,
    best: banked + weightToCome,
    projected,
    assessmentsMarked: marked,
    assessmentsTotal: all.length,
    modules: results,
    classification: classify(averageMarked),
    projectedClassification: classify(projected),
    headline,
  };
}

/** Degree projection across sessions using the configured session weights. */
export function computeDegree(modules: ModuleLite[], weights: Record<string, number>, target: number) {
  const sessions = [...new Set(modules.map((m) => m.session))].sort();
  const rows = sessions.map((s) => {
    const r = computeSession(modules, s, target);
    return { session: s, weight: weights[s] ?? 0, projected: r.projected, banked: r.banked, best: r.best, averageMarked: r.averageMarked };
  });
  const weighted = rows.filter((r) => r.weight > 0 && r.projected !== null);
  const wsum = weighted.reduce((s, r) => s + r.weight, 0);
  const projected = wsum ? weighted.reduce((s, r) => s + r.weight * (r.projected as number), 0) / wsum : null;
  return { rows, projected, classification: classify(projected), borderline: borderline(projected) };
}
