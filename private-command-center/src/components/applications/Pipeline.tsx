"use client";

import { Briefcase, CalendarRange, CheckCircle2, Circle, CircleDot, ExternalLink, KanbanSquare, MapPin, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useOptimistic, useState, useTransition } from "react";

import { useToast } from "@/components/shell/toast";
import { Countdown, Modal } from "@/components/ui/client";
import { Badge, Card, CardHeader, Progress } from "@/components/ui/primitives";
import { actionQueue, isSubmitted, readiness, type ApplicationLite } from "@/lib/applications/calc";
import { dayMonth, money, MS_DAY, shortDate, toInputDate } from "@/lib/format";
import { CHECKLIST_CATEGORIES, DIVISIONS, PRIORITIES, SCHOLARSHIP_STATUSES, STAGE_LABEL, stagesFor, type Stage, type Track } from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  addExampleInternships,
  cycleChecklistStatus,
  deleteApplication,
  deleteChecklistItem,
  moveStage,
  upsertApplication,
  upsertChecklistItem,
} from "@/server/actions/applications";

const PRIORITY_TONE = { REACH: "crimson", TARGET: "gold", SAFETY: "emerald" } as const;
const STAGE_DOT: Record<Stage, string> = {
  RESEARCHING: "bg-fog",
  DRAFTING_SOP: "bg-sky",
  REFEREES_PENDING: "bg-amber",
  SUBMITTED: "bg-gold",
  INTERVIEW: "bg-[#B58AD8]",
  OFFER: "bg-emerald",
  APPLIED: "bg-sky",
  ONLINE_TEST: "bg-amber",
  ASSESSMENT_CENTRE: "bg-[#5FB7C2]",
  REJECTED: "bg-crimson",
};

/** Wording that differs between the Master's and internship trackers. */
const COPY = {
  MASTERS: { org: "University", role: "Programme", intake: "Intake", add: "Add programme", noun: "programme", eyebrow: "Applications pipeline" },
  INTERNSHIP: { org: "Firm", role: "Role", intake: "Season", add: "Add internship", noun: "internship", eyebrow: "Internship pipeline" },
} as const;

export function Pipeline({ apps, track = "MASTERS" }: { apps: ApplicationLite[]; track?: Track }) {
  const STAGES = stagesFor(track);
  const copy = COPY[track];
  const [view, setView] = useState<"kanban" | "timeline">("kanban");
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<ApplicationLite | "new" | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [overStage, setOverStage] = useState<string | null>(null);
  const toast = useToast();
  const [, start] = useTransition();
  const [optimistic, move] = useOptimistic(apps, (state, { id, stage }: { id: string; stage: string }) => state.map((a) => (a.id === id ? { ...a, stage } : a)));
  const params = useSearchParams();

  useEffect(() => {
    const f = params.get("focus");
    if (f) setOpenId(f);
  }, [params]);

  const queue = useMemo(() => actionQueue(optimistic, 7), [optimistic]);
  const open = optimistic.find((a) => a.id === openId) ?? null;

  const onDrop = (stage: string) => {
    if (!dragId) return;
    const id = dragId;
    setDragId(null);
    setOverStage(null);
    if (optimistic.find((a) => a.id === id)?.stage === stage) return;
    start(async () => {
      move({ id, stage });
      const r = await moveStage(id, stage);
      if (!r.ok) toast(r);
    });
  };

  return (
    <div className="space-y-6">
      {/* Summary + queue */}
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        <Card className="animate-fade-up xl:col-span-2">
          <div className={cn("grid grid-cols-3 gap-px overflow-hidden rounded-xl bg-hairline", STAGES.length > 6 ? "md:grid-cols-7" : "md:grid-cols-6")}>
            {STAGES.map((s) => {
              const n = optimistic.filter((a) => a.stage === s).length;
              return (
                <div key={s} className="bg-slate-card px-4 py-4">
                  <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.14em] text-fog">
                    <span className={cn("h-1.5 w-1.5 rounded-full", STAGE_DOT[s])} />
                    {STAGE_LABEL[s]}
                  </div>
                  <div className="num mt-2 text-2xl">{n}</div>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-3 px-5 py-4">
            <div className="flex rounded-lg border border-hairline p-0.5">
              <button onClick={() => setView("kanban")} className={cn("flex items-center gap-1.5 rounded-md px-3 py-1 text-xs", view === "kanban" ? "bg-slate-hover text-gold" : "text-fog")}>
                <KanbanSquare className="h-3.5 w-3.5" /> Kanban
              </button>
              <button onClick={() => setView("timeline")} className={cn("flex items-center gap-1.5 rounded-md px-3 py-1 text-xs", view === "timeline" ? "bg-slate-hover text-gold" : "text-fog")}>
                <CalendarRange className="h-3.5 w-3.5" /> Timeline
              </button>
            </div>
            <span className="text-xs text-fog">Drag cards between stages · click to open checklist</span>
            <button className="btn-gold ml-auto h-8 text-xs" onClick={() => setEditing("new")}>
              <Plus className="h-3.5 w-3.5" /> {copy.add}
            </button>
          </div>
        </Card>
        <Card className="animate-fade-up" >
          <div id="queue" className="scroll-mt-24" />
          <CardHeader eyebrow="Next 7 days" title="Critical action queue" right={<Badge tone={queue.length ? "crimson" : "emerald"}>{queue.length}</Badge>} />
          <ul className="mt-3 max-h-[188px] space-y-0.5 overflow-y-auto px-2 pb-3">
            {queue.map((q) => (
              <li key={q.id}>
                <button onClick={() => q.applicationId && setOpenId(q.applicationId)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-slate-hover/60">
                  <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", q.kind === "deadline" ? "bg-crimson" : q.kind === "scholarship" ? "bg-amber" : "bg-gold")} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px]">{q.title}</span>
                    <span className="block truncate text-[11px] text-fog">{q.context}</span>
                  </span>
                  <Countdown to={q.due} compact />
                </button>
              </li>
            ))}
            {queue.length === 0 && <li className="px-3 py-6 text-center text-sm text-mist">Clear week. Nothing due.</li>}
          </ul>
        </Card>
      </div>

      {optimistic.length === 0 ? (
        <Card className="animate-fade-up">
          <div className="flex flex-col items-center px-6 py-14 text-center">
            <div className="mb-3 rounded-full border border-hairline p-3">
              <Briefcase className="h-5 w-5 text-gold/70" strokeWidth={1.5} />
            </div>
            <div className="display text-2xl">No {copy.noun}s tracked yet</div>
            <p className="mt-2 max-w-md text-sm text-mist">Add your first {copy.noun}, or load a few clearly-labelled examples to see how the pipeline works.</p>
            <div className="mt-5 flex gap-2">
              <button className="btn-gold" onClick={() => setEditing("new")}>
                <Plus className="h-4 w-4" /> {copy.add}
              </button>
              {track === "INTERNSHIP" && (
                <button className="btn-ghost" onClick={() => start(async () => toast(await addExampleInternships()))}>
                  <Sparkles className="h-4 w-4" /> Load examples
                </button>
              )}
            </div>
          </div>
        </Card>
      ) : view === "kanban" ? (
        <div className="grid grid-flow-col auto-cols-[minmax(150px,1fr)] gap-2.5 overflow-x-auto pb-2">
          {STAGES.map((s) => {
            const col = optimistic.filter((a) => a.stage === s);
            return (
              <div
                key={s}
                onDragOver={(e) => (e.preventDefault(), setOverStage(s))}
                onDragLeave={() => setOverStage((o) => (o === s ? null : o))}
                onDrop={() => onDrop(s)}
                className={cn("min-h-[320px] rounded-xl border border-hairline bg-slate-card/40 p-2 transition", overStage === s && "border-gold/40 bg-gold/[0.03]")}
              >
                <div className="flex items-center justify-between px-2 pb-2 pt-1">
                  <span className="flex items-center gap-2 text-xs font-medium">
                    <span className={cn("h-2 w-2 rounded-full", STAGE_DOT[s])} />
                    {STAGE_LABEL[s]}
                  </span>
                  <span className="num text-[11px] text-fog">{col.length}</span>
                </div>
                <div className="space-y-2">
                  {col.map((a) => {
                    const rd = readiness(a);
                    return (
                      <div
                        key={a.id}
                        draggable
                        onDragStart={() => setDragId(a.id)}
                        onDragEnd={() => (setDragId(null), setOverStage(null))}
                        onClick={() => setOpenId(a.id)}
                        className={cn(
                          "card card-hover cursor-pointer select-none bg-slate-raised p-3.5 transition active:cursor-grabbing",
                          dragId === a.id && "opacity-40",
                          !isSubmitted(a.stage) && new Date(a.deadline).getTime() - Date.now() < 7 * MS_DAY && "border-crimson/35",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="display text-[17px] leading-tight">{a.university}</div>
                          <Badge tone={PRIORITY_TONE[a.priority as keyof typeof PRIORITY_TONE] ?? "mist"}>{a.priority.toLowerCase()}</Badge>
                        </div>
                        <div className="mt-1 text-xs text-mist">{a.program}</div>
                        {a.division && <div className="mt-0.5 text-[11px] text-fog">{a.division}</div>}
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="num text-[11px] text-fog">
                            {dayMonth(a.deadline)} · {a.intake}
                          </span>
                          {a.stage === "REJECTED" ? <Badge tone="crimson">Closed</Badge> : <Countdown to={a.deadline} done={isSubmitted(a.stage)} compact />}
                        </div>
                        <Progress value={rd.pct} tone={rd.pct === 1 ? "emerald" : "gold"} className="mt-3" />
                        <div className="num mt-1.5 flex justify-between text-[10px] text-fog">
                          <span>
                            {rd.done}/{rd.total} checklist
                          </span>
                          {a.scholarshipStatus !== "NONE" && <span className="text-amber">{a.scholarshipStatus.toLowerCase()} scholarship</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Timeline apps={optimistic} onOpen={setOpenId} />
      )}

      <Modal open={!!open} onClose={() => setOpenId(null)} title={open?.university ?? ""} eyebrow={open ? `${open.program} · ${open.intake}` : ""} width="max-w-2xl">
        {open && <AppDetail app={open} stages={STAGES} onEdit={() => (setEditing(open), setOpenId(null))} onClose={() => setOpenId(null)} />}
      </Modal>
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? copy.add : `Edit ${copy.noun}`} eyebrow={copy.eyebrow} width="max-w-2xl">
        {editing !== null && <AppForm track={track} initial={editing === "new" ? null : editing} onDone={() => setEditing(null)} />}
      </Modal>
    </div>
  );
}

function Timeline({ apps, onOpen }: { apps: ApplicationLite[]; onOpen: (id: string) => void }) {
  const now = Date.now();
  const dates = apps.flatMap((a) => [new Date(a.deadline).getTime(), ...(a.scholarshipDeadline ? [new Date(a.scholarshipDeadline).getTime()] : [])]);
  const start = Math.min(now - 30 * MS_DAY, ...dates) - 7 * MS_DAY;
  const end = Math.max(now + 90 * MS_DAY, ...dates) + 14 * MS_DAY;
  const x = (t: number) => `${((t - start) / (end - start)) * 100}%`;
  const months: Date[] = [];
  const m = new Date(start);
  m.setDate(1);
  while (m.getTime() < end) {
    if (m.getTime() >= start) months.push(new Date(m));
    m.setMonth(m.getMonth() + 1);
  }
  return (
    <Card className="animate-fade-up overflow-x-auto">
      <div className="min-w-[900px] p-5">
        <div className="relative ml-[240px] h-6 border-b border-hairline">
          {months.map((d) => (
            <span key={d.toISOString()} className="num absolute top-0 -translate-x-1/2 text-[10px] uppercase text-fog" style={{ left: x(d.getTime()) }}>
              {d.toLocaleDateString("en-GB", { month: "short", year: "2-digit" })}
            </span>
          ))}
        </div>
        <div className="relative">
          <div className="pointer-events-none absolute bottom-0 top-0 z-10 w-px bg-gold/70" style={{ left: `calc(240px + (100% - 240px) * ${(now - start) / (end - start)})` }}>
            <span className="absolute -top-1 left-1 text-[10px] text-gold">Today</span>
          </div>
          {apps.map((a) => {
            const done = isSubmitted(a.stage);
            return (
              <button key={a.id} onClick={() => onOpen(a.id)} className="flex w-full items-center border-b border-hairline/60 py-3 text-left hover:bg-slate-hover/40">
                <div className="w-[240px] shrink-0 pr-4">
                  <div className="truncate text-sm">{a.university}</div>
                  <div className="truncate text-[11px] text-fog">{a.program}</div>
                </div>
                <div className="relative h-6 flex-1">
                  {months.map((d) => (
                    <div key={d.toISOString()} className="absolute inset-y-0 w-px bg-hairline/50" style={{ left: x(d.getTime()) }} />
                  ))}
                  {a.scholarshipDeadline && (
                    <div className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-amber bg-amber-soft" style={{ left: x(new Date(a.scholarshipDeadline).getTime()) }} title={`Scholarship · ${shortDate(a.scholarshipDeadline)}`} />
                  )}
                  <div
                    className={cn("absolute top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px]", done ? "border-emerald/40 bg-emerald-soft text-emerald" : "border-crimson/40 bg-crimson-soft text-crimson")}
                    style={{ left: x(new Date(a.deadline).getTime()) }}
                  >
                    <span className={cn("h-1.5 w-1.5 rounded-full", STAGE_DOT[a.stage as Stage])} />
                    {dayMonth(a.deadline)}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex gap-5 text-[11px] text-fog">
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full border border-crimson bg-crimson-soft" /> Application deadline</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rotate-45 border border-amber" /> Scholarship deadline</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full border border-emerald" /> Submitted</span>
        </div>
      </div>
    </Card>
  );
}

const STATUS_ICON = { TODO: Circle, IN_PROGRESS: CircleDot, DONE: CheckCircle2 } as const;

function AppDetail({ app, stages, onEdit, onClose }: { app: ApplicationLite; stages: readonly Stage[]; onEdit: () => void; onClose: () => void }) {
  const intern = app.track === "INTERNSHIP";
  const toast = useToast();
  const [pending, start] = useTransition();
  const [optimistic, cycle] = useOptimistic(app.checklist, (state, id: string) =>
    state.map((c) => (c.id === id ? { ...c, status: c.status === "TODO" ? "IN_PROGRESS" : c.status === "IN_PROGRESS" ? "DONE" : "TODO" } : c)),
  );
  const rd = readiness({ ...app, checklist: optimistic });
  const groups = CHECKLIST_CATEGORIES.map((cat) => ({ cat, items: optimistic.filter((c) => c.category === cat) })).filter((g) => g.items.length);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div>
          <div className="eyebrow">Deadline</div>
          <div className="num mt-1 text-sm">{shortDate(app.deadline)}</div>
          <div className="mt-1">
            <Countdown to={app.deadline} done={isSubmitted(app.stage)} />
          </div>
        </div>
        <div>
          <div className="eyebrow">Stage</div>
          <select
            value={app.stage}
            onChange={(e) => start(async () => toast(await moveStage(app.id, e.target.value)))}
            className="field mt-1 h-8 text-xs"
            disabled={pending}
          >
            {stages.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
          </select>
        </div>
        {intern ? (
          <>
            <div>
              <div className="eyebrow">Pay</div>
              <div className="num mt-1 text-sm">{app.compensation ? `${money(app.compensation, app.tuitionCurrency, { decimals: 0 })}/mo` : "—"}</div>
            </div>
            <div>
              <div className="eyebrow">Division</div>
              <div className="mt-1 text-sm">{app.division ?? "—"}</div>
              {app.referral && <div className="text-[11px] text-emerald">Contact: {app.referral}</div>}
            </div>
          </>
        ) : (
          <>
            <div>
              <div className="eyebrow">Tuition</div>
              <div className="num mt-1 text-sm">{app.tuition ? money(app.tuition, app.tuitionCurrency, { decimals: 0 }) : "—"}</div>
            </div>
            <div>
              <div className="eyebrow">Scholarship</div>
              <div className="mt-1 text-sm">{app.scholarshipName ?? "—"}</div>
              <div className="text-[11px] text-amber">
                {app.scholarshipStatus.toLowerCase()}
                {app.scholarshipDeadline ? ` · ${dayMonth(app.scholarshipDeadline)}` : ""}
              </div>
            </div>
          </>
        )}
      </div>
      <div className="flex items-center gap-3 text-xs text-mist">
        <MapPin className="h-3.5 w-3.5" /> {app.city ? `${app.city}, ` : ""}
        {app.country}
        {app.portalUrl && (
          <a href={app.portalUrl} target="_blank" rel="noreferrer" className="ml-auto flex items-center gap-1 text-gold hover:text-gold-bright">
            Portal <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
      {app.notes && <p className="rounded-lg border border-hairline bg-obsidian/50 p-3 text-xs text-mist">{app.notes}</p>}

      <div>
        <div className="mb-2 flex items-center justify-between">
          <div className="eyebrow">{intern ? "Application checklist" : "Document & referee checklist"}</div>
          <span className="num text-xs text-mist">
            {rd.done}/{rd.total} · {(rd.pct * 100).toFixed(0)}%
          </span>
        </div>
        <Progress value={rd.pct} tone={rd.pct === 1 ? "emerald" : "gold"} />
        <div className="mt-4 space-y-4">
          {groups.map((g) => (
            <div key={g.cat}>
              <div className="mb-1 text-[10px] uppercase tracking-[0.18em] text-fog">{g.cat.toLowerCase()}</div>
              <ul>
                {g.items.map((c) => {
                  const Icon = STATUS_ICON[c.status as keyof typeof STATUS_ICON] ?? Circle;
                  return (
                    <li key={c.id} className="group flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-slate-hover/60">
                      <button
                        onClick={() =>
                          start(async () => {
                            cycle(c.id);
                            const r = await cycleChecklistStatus(c.id);
                            if (!r.ok) toast(r);
                          })
                        }
                        aria-label="Cycle status"
                      >
                        <Icon className={cn("h-4 w-4", c.status === "DONE" ? "text-emerald" : c.status === "IN_PROGRESS" ? "text-gold" : "text-fog")} />
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className={cn("text-sm", c.status === "DONE" && "text-fog line-through")}>{c.label}</div>
                        {c.detail && <div className="truncate text-[11px] text-fog">{c.detail}</div>}
                      </div>
                      {c.dueDate && c.status !== "DONE" && <Countdown to={c.dueDate} compact />}
                      <button className="invisible text-fog hover:text-crimson group-hover:visible" onClick={() => start(async () => toast(await deleteChecklistItem(c.id)))} aria-label="Remove">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        <form
          className="mt-4 grid grid-cols-[1fr_130px_130px_auto] gap-2 border-t border-hairline pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            const f = e.currentTarget;
            const v = Object.fromEntries(new FormData(f).entries());
            start(async () => {
              const r = await upsertChecklistItem(null, { ...v, applicationId: app.id });
              toast(r);
              if (r.ok) f.reset();
            });
          }}
        >
          <input name="label" required placeholder="Add item — e.g. IELTS certificate" className="field h-8 text-xs" />
          <select name="category" className="field h-8 text-xs" defaultValue="DOCUMENT">
            {CHECKLIST_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <input name="dueDate" type="date" className="field num h-8 text-xs" />
          <button className="btn-ghost h-8 px-2" aria-label="Add">
            <Plus className="h-4 w-4" />
          </button>
        </form>
      </div>
      <div className="flex justify-between border-t border-hairline pt-4">
        <button className="btn-quiet text-crimson" onClick={() => confirm(`Delete ${app.university}?`) && start(async () => (toast(await deleteApplication(app.id)), onClose()))}>
          <Trash2 className="h-4 w-4" /> Delete
        </button>
        <button className="btn-ghost" onClick={onEdit}>
          <Pencil className="h-4 w-4" /> Edit details
        </button>
      </div>
    </div>
  );
}

function AppForm({ track, initial, onDone }: { track: Track; initial: ApplicationLite | null; onDone: () => void }) {
  const intern = track === "INTERNSHIP";
  const copy = COPY[track];
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <form
      className="grid grid-cols-2 gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(e.currentTarget).entries());
        start(async () => {
          const r = await upsertApplication(initial?.id ?? null, { ...v, track });
          toast(r);
          if (r.ok) onDone();
        });
      }}
    >
      <Field label={copy.org} name="university" required defaultValue={initial?.university} placeholder={intern ? "e.g. Goldman Sachs" : ""} />
      <Field label={copy.role} name="program" required defaultValue={initial?.program} placeholder={intern ? "e.g. Summer Analyst 2027" : ""} />
      <Field label="Country" name="country" required defaultValue={initial?.country ?? "United Kingdom"} />
      <Field label="City" name="city" defaultValue={initial?.city ?? (intern ? "London" : "")} />
      <Field label={copy.intake} name="intake" required defaultValue={initial?.intake ?? (intern ? "Summer 2027" : "Sep 2027")} />
      <div>
        <label className="label">Priority</label>
        <select name="priority" defaultValue={initial?.priority ?? "TARGET"} className="field">
          {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Stage</label>
        <select name="stage" defaultValue={initial?.stage ?? "RESEARCHING"} className="field">
          {stagesFor(track).map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Application deadline</label>
        <input name="deadline" type="datetime-local" required defaultValue={initial ? new Date(new Date(initial.deadline).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ""} className="field num" />
      </div>
      {intern ? (
        <>
          <div>
            <label className="label">Division</label>
            <select name="division" defaultValue={initial?.division ?? "Investment Banking"} className="field">
              {DIVISIONS.map((d) => <option key={d}>{d}</option>)}
            </select>
          </div>
          <Field label="Contact / referral" name="referral" defaultValue={initial?.referral ?? ""} placeholder="Who you spoke to" />
          <div className="grid grid-cols-[1fr_80px] gap-2">
            <Field label="Pay per month" name="compensation" type="number" defaultValue={initial?.compensation ?? ""} />
            <Field label="Ccy" name="tuitionCurrency" defaultValue={initial?.tuitionCurrency ?? "GBP"} />
          </div>
        </>
      ) : (
        <>
          <Field label="Scholarship" name="scholarshipName" defaultValue={initial?.scholarshipName ?? ""} />
          <div>
            <label className="label">Scholarship deadline</label>
            <input name="scholarshipDeadline" type="date" defaultValue={toInputDate(initial?.scholarshipDeadline)} className="field num" />
          </div>
          <div>
            <label className="label">Scholarship status</label>
            <select name="scholarshipStatus" defaultValue={initial?.scholarshipStatus ?? "NONE"} className="field">
              {SCHOLARSHIP_STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-[1fr_80px] gap-2">
            <Field label="Tuition" name="tuition" type="number" defaultValue={initial?.tuition ?? ""} />
            <Field label="Ccy" name="tuitionCurrency" defaultValue={initial?.tuitionCurrency ?? "GBP"} />
          </div>
        </>
      )}
      <div className="col-span-2">
        <Field label="Portal URL" name="portalUrl" defaultValue={initial?.portalUrl ?? ""} />
      </div>
      <div className="col-span-2">
        <label className="label">Notes</label>
        <textarea name="notes" rows={3} defaultValue={initial?.notes ?? ""} className="field h-auto py-2" />
      </div>
      {!initial && (
        <p className="col-span-2 text-xs text-fog">
          {intern
            ? "A standard checklist (CV, cover letter, online tests, video interview, networking, technical prep) is created automatically."
            : "A standard checklist (SOP, CV, transcripts, tests, two referees) is created automatically."}
        </p>
      )}
      <div className="col-span-2 flex justify-end">
        <button disabled={pending} className="btn-gold">{pending ? "Saving…" : `Save ${copy.noun}`}</button>
      </div>
    </form>
  );
}

function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label className="label">{label}</label>
      <input {...props} className={cn("field", props.type === "number" && "num")} />
    </div>
  );
}
