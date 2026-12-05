"use client";

import { Calculator, Check, FlaskConical, Pencil, Plus, RotateCcw, Trash2, Wand2 } from "lucide-react";
import { useMemo, useState, useTransition } from "react";

import { useToast } from "@/components/shell/toast";
import { Countdown, Modal } from "@/components/ui/client";
import { Badge, Card, CardHeader, Progress } from "@/components/ui/primitives";
import { borderline, computeDegree, computeSession, UK_BANDS, type ModuleLite, type ModuleResult } from "@/lib/academics/calc";
import { mark, toInputDate } from "@/lib/format";
import { ASSESSMENT_TYPES, ASSESSMENT_TYPE_LABEL } from "@/lib/types";
import { cn } from "@/lib/utils";
import { deleteAssessment, deleteModule, setMark, updateAcademicSettings, upsertAssessment, upsertModule } from "@/server/actions/academics";

const STATUS_TONE: Record<ModuleResult["status"], "emerald" | "gold" | "amber" | "crimson" | "sky"> = {
  Secured: "emerald",
  Achievable: "gold",
  Stretch: "amber",
  "Out of reach": "crimson",
  Complete: "sky",
};

export function GradeTracker({
  modules,
  target,
  currentSession,
  yearWeights,
}: {
  modules: ModuleLite[];
  target: number;
  currentSession: string;
  yearWeights: Record<string, number>;
}) {
  const sessions = useMemo(() => [...new Set([currentSession, ...modules.map((m) => m.session)])].sort().reverse(), [modules, currentSession]);
  const [session, setSession] = useState(currentSession);
  const [whatIf, setWhatIf] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, number | null>>({});
  const [editingModule, setEditingModule] = useState<ModuleLite | "new" | null>(null);
  const [editingAssessment, setEditingAssessment] = useState<{ moduleId: string; a: ModuleLite["assessments"][number] | null } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const toast = useToast();
  const [pending, start] = useTransition();

  const base = useMemo(() => computeSession(modules, session, target), [modules, session, target]);
  const r = useMemo(() => computeSession(modules, session, target, whatIf ? overrides : {}), [modules, session, target, whatIf, overrides]);
  const degree = useMemo(() => computeDegree(modules, yearWeights, target), [modules, yearWeights, target]);
  const sessionModules = modules.filter((m) => m.session === session);
  const pendingIds = sessionModules.flatMap((m) => m.assessments.filter((a) => a.mark === null).map((a) => a.id));

  const solve = () => {
    if (base.needed === null) return;
    const v = Math.max(0, Math.min(100, Math.round(base.needed * 10) / 10));
    setOverrides(Object.fromEntries(pendingIds.map((id) => [id, v])));
    setWhatIf(true);
  };

  const needTone = (n: number | null) => (n === null ? "text-mist" : n <= 0 ? "text-emerald" : n > 100 ? "text-crimson" : n > 85 ? "text-amber" : "text-gold");

  return (
    <div className="space-y-6">
      {/* Headline */}
      <Card className="animate-fade-up overflow-hidden">
        <div className="relative px-6 py-7 md:px-10">
          <div className="pointer-events-none absolute inset-y-0 right-0 hidden w-1/3 bg-gradient-to-l from-gold/[0.05] to-transparent md:block" />
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              {sessions.length > 1 ? (
                <select value={session} onChange={(e) => setSession(e.target.value)} className="field h-8 w-32 text-xs">
                  {sessions.map((s) => <option key={s}>{s}</option>)}
                </select>
              ) : (
                <Badge tone="gold">{session}</Badge>
              )}
              {whatIf && <Badge tone="sky" dot>What-if mode</Badge>}
            </div>
            <div className="flex flex-wrap gap-2">
              <button className={cn("btn-ghost h-8 text-xs", whatIf && "border-sky/40 text-sky")} onClick={() => setWhatIf((w) => !w)}>
                <FlaskConical className="h-3.5 w-3.5" /> {whatIf ? "Exit what-if" : "What-if simulator"}
              </button>
              <button className="btn-ghost h-8 text-xs" onClick={solve} disabled={base.needed === null}>
                <Wand2 className="h-3.5 w-3.5" /> Solve for target
              </button>
              <button className="btn-ghost h-8 text-xs" onClick={() => setSettingsOpen(true)}>
                <Calculator className="h-3.5 w-3.5" /> Target {mark(target)}
              </button>
            </div>
          </div>
          <h2 className="display relative mt-5 max-w-4xl text-[34px] leading-[1.1] md:text-[44px]">
            {whatIf && Object.keys(overrides).length > 0
              ? r.weightToCome <= 0
                ? `What-if: these marks finish ${session} on ${r.banked.toFixed(1)}% — ${r.classification.label}.`
                : `What-if: ${r.headline.charAt(0).toLowerCase()}${r.headline.slice(1)}`
              : r.headline}
          </h2>
          <p className="relative mt-3 text-sm text-mist">
            {r.assessmentsMarked} of {r.assessmentsTotal} assessments marked · {r.totalCredits} credits · modules weighted by credits
          </p>
        </div>
        <div className="grid grid-cols-2 gap-px border-t border-hairline bg-hairline md:grid-cols-4 xl:grid-cols-7">
          {[
            ["Weight marked", `${r.weightMarked.toFixed(1)}%`, "Share of overall that has a mark"],
            ["Weight to come", `${r.weightToCome.toFixed(1)}%`, "Still to be assessed"],
            ["Banked", `${r.banked.toFixed(1)}`, "Points secured, out of 100"],
            ["Average so far", mark(r.averageMarked), "Weighted average of marks"],
            ["Needed on rest", mark(r.needed), "Across everything still to come"],
            ["Best possible", mark(r.best), "If every remaining mark is 100"],
            ["Projected", mark(r.projected), "If remaining matches average"],
          ].map(([k, v, hint], i) => (
            <div key={k} className="bg-slate-card px-5 py-4" title={hint}>
              <div className="eyebrow">{k}</div>
              <div className={cn("num mt-1.5 text-xl", i === 4 && needTone(r.needed), i === 6 && "text-alabaster")}>{v}</div>
              <div className="mt-0.5 text-[11px] text-fog">{hint}</div>
            </div>
          ))}
        </div>
        {/* Classification scale */}
        <div className="border-t border-hairline px-6 py-5 md:px-10">
          <ClassificationScale banked={r.banked} projected={r.projected} best={r.best} target={target} />
        </div>
      </Card>

      {/* Assessments */}
      <Card className="animate-fade-up">
        <CardHeader
          eyebrow="Assessments"
          title={whatIf ? "Drag the sliders — hypothetical marks are not saved" : "Key in marks as they come back"}
          right={
            <div className="flex gap-2">
              {whatIf && (
                <button className="btn-quiet h-8 text-xs" onClick={() => setOverrides({})}>
                  <RotateCcw className="h-3 w-3" /> Clear
                </button>
              )}
              <button className="btn-gold h-8 text-xs" onClick={() => setEditingModule("new")}>
                <Plus className="h-3.5 w-3.5" /> Module
              </button>
            </div>
          }
          className="pb-4"
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-sm">
            <thead className="table-head">
              <tr>
                <th className="px-5 py-2.5 font-medium">Module / assessment</th>
                <th className="px-3 py-2.5 font-medium">Type</th>
                <th className="px-3 py-2.5 text-right font-medium">Weight</th>
                <th className="px-3 py-2.5 font-medium">Due</th>
                <th className="px-3 py-2.5 text-right font-medium">{whatIf ? "Mark (what-if)" : "Mark / 100"}</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 text-right font-medium">Banked</th>
                <th className="w-16" />
              </tr>
            </thead>
            {sessionModules.map((m) => {
              const mr = r.modules.find((x) => x.id === m.id)!;
              return (
                <tbody key={m.id} className="border-b border-hairline">
                  <tr className="bg-obsidian/40">
                    <td className="px-5 py-2.5" colSpan={6}>
                      <div className="flex items-center gap-3">
                        <span className="num text-xs text-gold">{m.code}</span>
                        <span className="font-medium">{m.title}</span>
                        <span className="text-xs text-fog">
                          {m.credits} credits · {m.term}
                        </span>
                        {!mr.weightsOk && <Badge tone="crimson">weights sum {mr.weightSum}%</Badge>}
                      </div>
                    </td>
                    <td className="num px-3 text-right text-gold">{mr.banked.toFixed(1)}%</td>
                    <td className="px-2 text-right">
                      <div className="flex justify-end gap-0.5">
                        <button className="btn-quiet h-7 px-1.5" title="Add assessment" onClick={() => setEditingAssessment({ moduleId: m.id, a: null })}>
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button className="btn-quiet h-7 px-1.5" title="Edit module" onClick={() => setEditingModule(m)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  {m.assessments.map((a) => {
                    const isOverride = whatIf && a.id in overrides;
                    const effective = isOverride ? overrides[a.id] : a.mark;
                    return (
                      <tr key={a.id} className="row group">
                        <td className="py-2.5 pl-10 pr-3 text-mist">{a.title}</td>
                        <td className="px-3 text-xs text-fog">{ASSESSMENT_TYPE_LABEL[a.type as keyof typeof ASSESSMENT_TYPE_LABEL] ?? a.type}</td>
                        <td className="num px-3 text-right">{a.weight}%</td>
                        <td className="px-3 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="text-mist">{a.dueLabel ?? (a.dueDate ? new Date(a.dueDate).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : "—")}</span>
                            {a.mark === null && a.dueDate && new Date(a.dueDate).getTime() > Date.now() && <Countdown to={a.dueDate} compact />}
                          </div>
                        </td>
                        <td className="px-3 text-right">
                          {whatIf && a.mark === null ? (
                            <div className="flex items-center justify-end gap-2">
                              <input
                                type="range"
                                min={0}
                                max={100}
                                step={1}
                                value={overrides[a.id] ?? r.needed ?? 70}
                                onChange={(e) => setOverrides((o) => ({ ...o, [a.id]: Number(e.target.value) }))}
                                className="w-28 accent-[#6F9FD8]"
                              />
                              <span className={cn("num w-12 text-right", isOverride ? "text-sky" : "text-fog")}>{isOverride ? `${overrides[a.id]}%` : "—"}</span>
                            </div>
                          ) : (
                            <MarkInput key={`${a.id}-${a.mark}`} value={a.mark} onSave={(v) => start(async () => toast(await setMark(a.id, v)))} disabled={pending} />
                          )}
                        </td>
                        <td className="px-3">
                          {effective !== null && effective !== undefined ? (
                            <span className={cn("text-xs font-medium", isOverride ? "text-sky" : "text-emerald")}>{isOverride ? "Hypothetical" : "Marked"}</span>
                          ) : (
                            <span className="text-xs text-fog">Not marked</span>
                          )}
                        </td>
                        <td className="num px-3 text-right text-mist">{effective !== null && effective !== undefined ? `${((a.weight * effective) / 100).toFixed(1)}%` : ""}</td>
                        <td className="px-2 text-right">
                          <div className="invisible flex justify-end gap-0.5 group-hover:visible">
                            <button className="btn-quiet h-7 px-1.5" onClick={() => setEditingAssessment({ moduleId: m.id, a })} aria-label="Edit">
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              className="btn-quiet h-7 px-1.5 hover:text-crimson"
                              aria-label="Delete"
                              onClick={() => confirm(`Delete ${a.title}?`) && start(async () => toast(await deleteAssessment(a.id)))}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
          </table>
          {sessionModules.length === 0 && <div className="py-12 text-center text-sm text-mist">No modules in {session} yet — add one to begin.</div>}
        </div>
      </Card>

      {/* By module */}
      <Card className="animate-fade-up">
        <CardHeader eyebrow="By module" title="What each module needs" className="pb-4" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="table-head">
              <tr>
                <th className="px-5 py-2.5 font-medium">Module</th>
                <th className="px-3 py-2.5 text-right font-medium">Credits</th>
                <th className="px-3 py-2.5 font-medium">Assessed</th>
                <th className="px-3 py-2.5 text-right font-medium">Banked</th>
                <th className="px-3 py-2.5 text-right font-medium">Avg marked</th>
                <th className="px-3 py-2.5 text-right font-medium">Target</th>
                <th className="px-3 py-2.5 text-right font-medium">Needed on rest</th>
                <th className="px-3 py-2.5 text-right font-medium">Best</th>
                <th className="px-3 py-2.5 text-right font-medium">Projected</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">Weights</th>
              </tr>
            </thead>
            <tbody>
              {r.modules.map((m) => (
                <tr key={m.id} className="row">
                  <td className="px-5 py-3">
                    <span className="num mr-2 text-xs text-gold">{m.code}</span>
                    {m.title}
                  </td>
                  <td className="num px-3 text-right">{m.credits}</td>
                  <td className="px-3">
                    <div className="flex items-center gap-2">
                      <Progress value={m.weightMarked / 100} className="w-20" />
                      <span className="num text-xs text-mist">{m.weightMarked.toFixed(0)}%</span>
                    </div>
                  </td>
                  <td className="num px-3 text-right">{m.banked.toFixed(1)}%</td>
                  <td className="num px-3 text-right">{mark(m.averageMarked)}</td>
                  <td className="num px-3 text-right text-mist">{mark(m.target)}</td>
                  <td className={cn("num px-3 text-right font-medium", needTone(m.needed))}>{mark(m.needed)}</td>
                  <td className="num px-3 text-right text-mist">{mark(m.best)}</td>
                  <td className="num px-3 text-right">{mark(m.projected)}</td>
                  <td className="px-3">
                    <Badge tone={STATUS_TONE[m.status]}>{m.status}</Badge>
                  </td>
                  <td className="px-3 text-xs">{m.weightsOk ? <span className="flex items-center gap-1 text-emerald"><Check className="h-3 w-3" /> OK</span> : <span className="text-crimson">{m.weightSum}%</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Degree projection */}
      <Card className="animate-fade-up">
        <CardHeader eyebrow="Degree classification" title="UK Honours projection across sessions" right={<button className="btn-quiet h-7 text-xs" onClick={() => setSettingsOpen(true)}>Session weights</button>} />
        <div className="grid gap-6 p-5 md:grid-cols-[1fr_1.4fr]">
          <div>
            <div className="eyebrow">Projected classification</div>
            <div className="display mt-2 text-4xl text-gold">{degree.classification.label}</div>
            <div className="num mt-1 text-sm text-mist">Weighted projection {mark(degree.projected)}</div>
            {degree.borderline && <div className="mt-3 text-xs text-amber">Within 2 points of {degree.borderline.label} — a borderline zone at most exam boards.</div>}
            <ul className="mt-5 space-y-1.5 text-xs">
              {UK_BANDS.slice(0, 4).map((b) => (
                <li key={b.short} className="flex justify-between text-mist">
                  <span>{b.label}</span>
                  <span className="num">≥ {b.min}%</span>
                </li>
              ))}
            </ul>
          </div>
          <table className="w-full self-start text-sm">
            <thead className="table-head">
              <tr>
                <th className="py-2 font-medium">Session</th>
                <th className="py-2 text-right font-medium">Weight</th>
                <th className="py-2 text-right font-medium">Avg so far</th>
                <th className="py-2 text-right font-medium">Projected</th>
                <th className="py-2 text-right font-medium">Class</th>
              </tr>
            </thead>
            <tbody>
              {degree.rows.map((row) => (
                <tr key={row.session} className="row">
                  <td className="num py-2.5">{row.session}</td>
                  <td className="num py-2.5 text-right text-mist">{(row.weight * 100).toFixed(0)}%</td>
                  <td className="num py-2.5 text-right">{mark(row.averageMarked)}</td>
                  <td className="num py-2.5 text-right">{mark(row.projected)}</td>
                  <td className="py-2.5 text-right text-xs text-gold">{row.projected !== null ? UK_BANDS.find((b) => row.projected! >= b.min)?.short : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={editingModule !== null} onClose={() => setEditingModule(null)} title={editingModule === "new" ? "Add module" : "Edit module"} eyebrow="Module ledger">
        {editingModule !== null && <ModuleForm initial={editingModule === "new" ? null : editingModule} session={session} onDone={() => setEditingModule(null)} />}
      </Modal>
      <Modal open={editingAssessment !== null} onClose={() => setEditingAssessment(null)} title={editingAssessment?.a ? "Edit assessment" : "Add assessment"} eyebrow="Module ledger">
        {editingAssessment && <AssessmentForm moduleId={editingAssessment.moduleId} initial={editingAssessment.a} onDone={() => setEditingAssessment(null)} />}
      </Modal>
      <Modal open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Targets & weighting" eyebrow="Grade tracker">
        <SettingsForm target={target} currentSession={currentSession} yearWeights={yearWeights} sessions={sessions} onDone={() => setSettingsOpen(false)} />
      </Modal>
    </div>
  );
}

function ClassificationScale({ banked, projected, best, target }: { banked: number; projected: number | null; best: number; target: number }) {
  const lo = 40;
  const pos = (v: number) => `${Math.max(0, Math.min(100, ((v - lo) / (100 - lo)) * 100))}%`;
  return (
    <div>
      <div className="relative h-2 rounded-full bg-gradient-to-r from-amber/40 via-sky/40 via-40% to-gold/60">
        {[50, 60, 70].map((b) => (
          <div key={b} className="absolute top-[-4px] h-4 w-px bg-obsidian" style={{ left: pos(b) }} />
        ))}
        <div className="absolute -top-1 h-4 w-0.5 rounded bg-alabaster" style={{ left: pos(target) }} title={`Target ${target}%`} />
        {projected !== null && <div className="absolute -top-[5px] h-[18px] w-[18px] -translate-x-1/2 rounded-full border-2 border-obsidian bg-gold shadow-glow" style={{ left: pos(projected) }} />}
        <div className="absolute -top-[3px] h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-obsidian bg-fog" style={{ left: pos(Math.max(lo, banked)) }} title="Banked" />
        <div className="absolute top-0 h-2 rounded-r-full border-r-2 border-emerald/70" style={{ left: pos(lo), width: pos(best) }} />
      </div>
      <div className="num relative mt-3 h-4 text-[10px] text-fog">
        {[
          [40, "3rd"],
          [50, "2:2"],
          [60, "2:1"],
          [70, "1st"],
        ].map(([v, l]) => (
          <span key={l} className="absolute -translate-x-1/2" style={{ left: pos(v as number) }}>
            {l} · {v}
          </span>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-mist">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-gold" /> Projected {mark(projected)}</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-0.5 bg-alabaster" /> Target {mark(target)}</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-fog" /> Banked {banked.toFixed(1)}</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-0.5 bg-emerald" /> Best possible {mark(best)}</span>
        {borderline(projected) && <span className="text-amber">Borderline to {borderline(projected)!.short}</span>}
      </div>
    </div>
  );
}

function MarkInput({ value, onSave, disabled }: { value: number | null; onSave: (v: number | null) => void; disabled: boolean }) {
  const [v, setV] = useState(value === null ? "" : String(value));
  const commit = () => {
    const nv = v.trim() === "" ? null : Number(v);
    if (nv === value || (nv !== null && (Number.isNaN(nv) || nv < 0 || nv > 100))) return setV(value === null ? "" : String(value));
    onSave(nv);
  };
  return (
    <input
      value={v}
      disabled={disabled}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      inputMode="decimal"
      placeholder="—"
      className={cn(
        "num h-8 w-20 rounded-md border px-2 text-right text-sm outline-none transition focus:border-gold/60 focus:ring-2 focus:ring-gold/15",
        value === null ? "border-gold/25 bg-gold/[0.06] placeholder:text-gold/40" : "border-transparent bg-transparent hover:border-hairline",
      )}
    />
  );
}

function useSubmit(action: (v: Record<string, FormDataEntryValue>) => Promise<{ ok: boolean; message?: string; error?: string }>, onDone: () => void) {
  const toast = useToast();
  const [pending, start] = useTransition();
  return {
    pending,
    onSubmit: (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(e.currentTarget).entries());
      start(async () => {
        const r = await action(v);
        toast(r);
        if (r.ok) onDone();
      });
    },
  };
}

function ModuleForm({ initial, session, onDone }: { initial: ModuleLite | null; session: string; onDone: () => void }) {
  const toast = useToast();
  const [, start] = useTransition();
  const { pending, onSubmit } = useSubmit((v) => upsertModule(initial?.id ?? null, v), onDone);
  return (
    <form onSubmit={onSubmit} className="grid grid-cols-2 gap-3">
      <div>
        <label className="label">Code</label>
        <input name="code" required defaultValue={initial?.code} className="field num" placeholder="EC310" />
      </div>
      <div>
        <label className="label">Credits</label>
        <input name="credits" type="number" min={1} required defaultValue={initial?.credits ?? 10} className="field num" />
      </div>
      <div className="col-span-2">
        <label className="label">Title</label>
        <input name="title" required defaultValue={initial?.title} className="field" placeholder="Econometrics" />
      </div>
      <div>
        <label className="label">Session</label>
        <input name="session" required defaultValue={initial?.session ?? session} className="field num" />
      </div>
      <div>
        <label className="label">Term</label>
        <input name="term" defaultValue={initial?.term ?? "Autumn"} className="field" />
      </div>
      <div className="col-span-2">
        <label className="label">Module target (optional, else overall target)</label>
        <input name="targetMark" type="number" step="0.1" defaultValue={initial?.targetMark ?? ""} className="field num" placeholder="e.g. 80" />
      </div>
      <div className="col-span-2 mt-2 flex justify-between gap-2">
        {initial ? (
          <button type="button" className="btn-quiet text-crimson" onClick={() => confirm(`Delete ${initial.title} and its assessments?`) && start(async () => (toast(await deleteModule(initial.id)), onDone()))}>
            <Trash2 className="h-4 w-4" /> Delete
          </button>
        ) : (
          <span />
        )}
        <button disabled={pending} className="btn-gold">{pending ? "Saving…" : "Save module"}</button>
      </div>
    </form>
  );
}

function AssessmentForm({ moduleId, initial, onDone }: { moduleId: string; initial: ModuleLite["assessments"][number] | null; onDone: () => void }) {
  const { pending, onSubmit } = useSubmit((v) => upsertAssessment(initial?.id ?? null, { ...v, moduleId }), onDone);
  return (
    <form onSubmit={onSubmit} className="grid grid-cols-2 gap-3">
      <div className="col-span-2">
        <label className="label">Title</label>
        <input name="title" required defaultValue={initial?.title} className="field" placeholder="January exam" />
      </div>
      <div>
        <label className="label">Type</label>
        <select name="type" defaultValue={initial?.type ?? "EXAM"} className="field">
          {ASSESSMENT_TYPES.map((t) => <option key={t} value={t}>{ASSESSMENT_TYPE_LABEL[t]}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Weight in module (%)</label>
        <input name="weight" type="number" step="0.1" min={0} max={100} required defaultValue={initial?.weight} className="field num" />
      </div>
      <div>
        <label className="label">Due date</label>
        <input name="dueDate" type="date" defaultValue={toInputDate(initial?.dueDate)} className="field num" />
      </div>
      <div>
        <label className="label">Due label</label>
        <input name="dueLabel" defaultValue={initial?.dueLabel ?? ""} className="field" placeholder="Exam period 14–29 Jan" />
      </div>
      <div className="col-span-2">
        <label className="label">Mark (out of 100, blank if not back)</label>
        <input name="mark" type="number" step="0.1" min={0} max={100} defaultValue={initial?.mark ?? ""} className="field num" />
      </div>
      <div className="col-span-2 mt-2 flex justify-end">
        <button disabled={pending} className="btn-gold">{pending ? "Saving…" : "Save assessment"}</button>
      </div>
    </form>
  );
}

function SettingsForm({ target, currentSession, yearWeights, sessions, onDone }: { target: number; currentSession: string; yearWeights: Record<string, number>; sessions: string[]; onDone: () => void }) {
  const { pending, onSubmit } = useSubmit((v) => updateAcademicSettings(v), onDone);
  const initialWeights = JSON.stringify(Object.fromEntries(sessions.map((s) => [s, yearWeights[s] ?? 0])));
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label">Overall target (%)</label>
          <input name="targetMark" type="number" step="0.1" defaultValue={target} className="field num" />
        </div>
        <div>
          <label className="label">Current session</label>
          <input name="currentSession" defaultValue={currentSession} className="field num" />
        </div>
      </div>
      <div>
        <label className="label">Session weights toward degree (JSON)</label>
        <input name="yearWeights" defaultValue={initialWeights} className="field num text-xs" />
        <p className="mt-1.5 text-xs text-fog">e.g. {'{"2025/26":0.4,"2026/27":0.6}'} — weights are normalised over sessions with marks.</p>
      </div>
      <div className="flex justify-end">
        <button disabled={pending} className="btn-gold">{pending ? "Saving…" : "Save"}</button>
      </div>
    </form>
  );
}
