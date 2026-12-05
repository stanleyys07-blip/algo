import { AlertTriangle, ArrowUpRight, CalendarCheck, BookOpenCheck, CalendarClock, GraduationCap, Landmark, Target, Wallet } from "lucide-react";
import Link from "next/link";

import { AccountPerformance } from "@/components/charts/AccountPerformance";
import { Donut, Sparkline } from "@/components/charts/charts";
import { FocusList } from "@/components/overview/FocusList";
import { Countdown } from "@/components/ui/client";
import { Badge, Card, CardHeader, Progress, Stat } from "@/components/ui/primitives";
import { computeSession } from "@/lib/academics/calc";
import { getAdvisoryBundle } from "@/lib/advisory/load";
import { getPlan } from "@/lib/plan/load";
import { actionQueue, nextDeadline, readiness } from "@/lib/applications/calc";
import { prisma } from "@/lib/db";
import { dayMonth, greeting, mark, money, pct, shortDate, signClass } from "@/lib/format";
import { getApplications, getModules, upcomingAssessments } from "@/lib/loaders";
import { cn } from "@/lib/utils";

export default async function OverviewPage() {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const bundle = await getAdvisoryBundle();
  const { settings, snapshot, risk, briefing } = bundle;
  const [{ plan }, modules, apps, focus] = await Promise.all([
    getPlan(bundle),
    getModules(),
    getApplications(),
    prisma.focusTask.findMany({ where: { OR: [{ forDate: { gte: startOfDay } }, { done: false }] }, orderBy: [{ done: "asc" }, { createdAt: "asc" }] }),
  ]);
  const t = snapshot.totals;
  const ccy = snapshot.baseCurrency;
  const sec = snapshot.secondaryCurrency;
  const session = computeSession(modules, settings.currentSession, settings.targetMark);
  const next = nextDeadline(apps.filter((a) => a.track === "MASTERS"));
  const nextIntern = nextDeadline(apps.filter((a) => a.track === "INTERNSHIP" && a.stage !== "REJECTED"));
  const queue = actionQueue(apps, 7);
  const exams = upcomingAssessments(modules, 60);
  const rank = { act: 0, watch: 1, good: 2 } as const;
  const worst = [...briefing.tiles].sort((a, b) => rank[a.light] - rank[b.light])[0];
  const redTiles = briefing.tiles.filter((t) => t.light === "act");
  const navSeries = snapshot.series.slice(-63).map((p) => p.portfolio);
  const now = new Date();

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-6 animate-fade-up">
        <div>
          <div className="eyebrow text-gold/80">Executive Overview · {now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
          <h1 className="display mt-2 text-5xl leading-none">
            {greeting(now)}, <span className="italic text-gold">{settings.ownerName}</span>.
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-mist">
            Book at {money(t.nav, ccy)}, {session.headline.charAt(0).toLowerCase() + session.headline.slice(1)}{" "}
            {next ? (
              <>
                Next Master&apos;s deadline: <span className="text-alabaster">{next.university}</span> on {shortDate(next.deadline)}.
              </>
            ) : null}
            {nextIntern ? (
              <>
                {" "}Next internship deadline: <span className="text-alabaster">{nextIntern.university}</span> on {shortDate(nextIntern.deadline)}.
              </>
            ) : null}
          </p>
        </div>
      </header>

      {/* KPI row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="card-hover animate-fade-up overflow-hidden">
          <CardHeader eyebrow="Net portfolio value" icon={Wallet} right={<Link href="/portfolio" className="text-fog hover:text-gold"><ArrowUpRight className="h-4 w-4" /></Link>} />
          <div className="px-5 pb-1 pt-3">
            <div className="num text-[32px] leading-none">{money(t.nav, ccy)}</div>
            <div className="mt-2 flex items-center gap-3 text-xs">
              <span className={cn("num", signClass(t.dayChange))}>{money(t.dayChange, ccy, { sign: true })} ({pct(t.dayChangePct, { sign: true })}) today</span>
            </div>
            {sec !== ccy && snapshot.fx[sec] && <div className="num mt-1 text-xs text-fog">≈ {money(t.nav / snapshot.fx[sec], sec)}</div>}
          </div>
          <Sparkline data={navSeries} positive={navSeries.length ? navSeries[navSeries.length - 1] >= navSeries[0] : undefined} height={48} />
        </Card>

        <Card className={cn("card-hover animate-fade-up [animation-delay:60ms]", worst?.light === "act" && "border-crimson/30")}>
          <CardHeader
            eyebrow="Portfolio check-up"
            icon={Landmark}
            right={worst && <Badge tone={worst.light === "act" ? "crimson" : worst.light === "watch" ? "amber" : "emerald"} dot>{worst.light === "act" ? "needs attention" : worst.light === "watch" ? "keep an eye" : "looking good"}</Badge>}
          />
          <div className="px-5 pb-5 pt-3">
            {worst ? (
              <>
                <div className="text-[15px] font-medium leading-snug">
                  {worst.label}: {worst.verdict.toLowerCase()}
                </div>
                <div className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-mist">{worst.text}</div>
                <Link href="/portfolio/advisory" className="mt-3 inline-flex items-center gap-1 text-xs text-gold hover:text-gold-bright">
                  Read your check-up <ArrowUpRight className="h-3 w-3" />
                </Link>
              </>
            ) : (
              <div className="text-sm text-mist">No material flags.</div>
            )}
          </div>
        </Card>

        <Card className="card-hover animate-fade-up [animation-delay:120ms]">
          <CardHeader eyebrow={`Academic average · ${session.session}`} icon={BookOpenCheck} right={<Badge tone={session.projectedClassification.tone === "mist" ? "mist" : session.projectedClassification.tone}>{session.projectedClassification.short}</Badge>} />
          <div className="px-5 pb-5 pt-3">
            <div className="flex items-baseline gap-3">
              <div className="num text-[32px] leading-none">{mark(session.averageMarked)}</div>
              <div className="text-xs text-mist">on marked work</div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-fog">Needed on rest</div>
                <div className={cn("num mt-0.5 text-sm", (session.needed ?? 0) > 85 ? "text-amber" : "text-gold")}>{mark(session.needed)}</div>
              </div>
              <div>
                <div className="text-fog">Target</div>
                <div className="num mt-0.5 text-sm">{mark(session.target)}</div>
              </div>
            </div>
            <Progress value={session.weightMarked / 100} className="mt-3" />
            <div className="num mt-1.5 text-[11px] text-fog">{session.weightMarked.toFixed(1)}% of the year assessed · {session.assessmentsMarked}/{session.assessmentsTotal} marked</div>
          </div>
        </Card>

        <Card className={cn("card-hover animate-fade-up [animation-delay:180ms]", next && (new Date(next.deadline).getTime() - now.getTime()) / 86_400_000 < 7 && "border-crimson/30")}>
          <CardHeader eyebrow="Next Master's deadline" icon={GraduationCap} right={next && <Countdown to={next.deadline} />} />
          <div className="px-5 pb-5 pt-3">
            {next ? (
              <>
                <div className="display text-2xl leading-tight">{next.university}</div>
                <div className="mt-0.5 text-sm text-mist">{next.program}</div>
                <div className="num mt-3 text-xs text-fog">{new Date(next.deadline).toLocaleString("en-GB", { weekday: "short", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
                <Progress value={readiness(next).pct} tone={readiness(next).pct > 0.75 ? "emerald" : "amber"} className="mt-3" />
                <div className="num mt-1.5 text-[11px] text-fog">
                  Checklist {readiness(next).done}/{readiness(next).total} done
                </div>
              </>
            ) : (
              <div className="text-sm text-mist">No open deadlines.</div>
            )}
          </div>
        </Card>
      </div>

      <Link href="/portfolio/plan" className="card card-hover flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3.5 animate-fade-up">
        <span className="flex items-center gap-2 text-sm text-gold">
          <CalendarCheck className="h-4 w-4" /> This month&apos;s plan
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-mist">{plan.headline}</span>
        <span className="num text-xs text-fog">
          {money(plan.investedThisMonth, ccy, { decimals: 0 })} / {money(plan.budget, ccy, { decimals: 0 })} invested
        </span>
        <ArrowUpRight className="h-4 w-4 text-fog" />
      </Link>

      {/* Main bento */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="animate-fade-up xl:col-span-2">
          <CardHeader
            eyebrow="Performance"
            title={`Your account vs ${snapshot.benchmark.label}`}
            right={<Link href="/portfolio" className="btn-quiet h-7 text-xs">Details <ArrowUpRight className="h-3 w-3" /></Link>}
            className="pb-4"
          />
          <AccountPerformance
            account={snapshot.account}
            backtest={snapshot.series}
            benchmarkLabel={snapshot.benchmark.label}
            simulated={snapshot.benchmark.source === "mock"}
            base={ccy}
            home={sec}
            homeFx={snapshot.fx[sec] ?? null}
            compact
          />
          <div className="grid grid-cols-2 gap-4 border-t border-hairline px-5 py-4 md:grid-cols-4">
            <Stat size="sm" label="Unrealised" value={money(t.unrealized, ccy, { sign: true })} tone={t.unrealized >= 0 ? "pos" : "neg"} sub={pct(t.unrealizedPct, { sign: true })} />
            <Stat size="sm" label="Realised" value={money(t.realized, ccy, { sign: true })} tone={t.realized >= 0 ? "pos" : "neg"} />
            <Stat size="sm" label="Exp. volatility" value={pct(risk.expectedVol, { decimals: 1 })} sub={`β ${risk.equityBeta.toFixed(2)}`} />
            <Stat size="sm" label="Effective N" value={risk.effectiveN.toFixed(1)} sub={`Top: ${risk.topWeight.ticker} ${pct(risk.topWeight.weight, { decimals: 1 })}`} />
          </div>
        </Card>

        <Card className="animate-fade-up">
          <CardHeader eyebrow="Daily focus" icon={Target} title="Today's checklist" />
          <div className="pt-3 pb-4">
            <FocusList tasks={focus.map((f) => ({ id: f.id, title: f.title, pillar: f.pillar, done: f.done }))} />
          </div>
        </Card>

        <Card className="animate-fade-up">
          <CardHeader eyebrow="Allocation" title="By sector" />
          <div className="p-5">
            <Donut data={snapshot.allocation.sector} currency={ccy} centerLabel="Positions" centerValue={String(snapshot.positions.filter((p) => p.assetClass !== "CASH").length)} height={180} stacked />
          </div>
        </Card>

        <Card className="animate-fade-up">
          <CardHeader eyebrow="Next 7 days" icon={CalendarClock} title="Critical action queue" right={<Link href="/applications#queue" className="btn-quiet h-7 text-xs">All <ArrowUpRight className="h-3 w-3" /></Link>} />
          <ul className="mt-3 divide-y divide-hairline/70 px-2 pb-3">
            {[...queue.map((q) => ({ key: q.id, title: q.title, ctx: q.context, due: q.due, kind: q.kind as string, href: q.href })),
              ...exams.filter((e) => e.days <= 7).map((e) => ({ key: e.id, title: `${e.title} (${e.weight}%)`, ctx: e.module, due: e.dueDate, kind: "assessment", href: "/academics" }))]
              .sort((a, b) => new Date(a.due).getTime() - new Date(b.due).getTime())
              .slice(0, 7)
              .map((q) => (
                <li key={q.key}>
                  <Link href={q.href} className="flex items-center gap-3 rounded-lg px-3 py-2.5 hover:bg-slate-hover/60">
                    <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", q.kind === "deadline" ? "bg-crimson" : q.kind === "scholarship" ? "bg-amber" : q.kind === "assessment" ? "bg-sky" : "bg-gold")} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{q.title}</span>
                      <span className="block truncate text-xs text-fog">{q.ctx}</span>
                    </span>
                    <Countdown to={q.due} compact />
                  </Link>
                </li>
              ))}
            {queue.length === 0 && exams.filter((e) => e.days <= 7).length === 0 && <li className="px-3 py-6 text-center text-sm text-mist">Nothing due this week. Plan ahead.</li>}
          </ul>
        </Card>

        <Card className="animate-fade-up">
          <CardHeader eyebrow="Assessments ahead" icon={BookOpenCheck} title="Coming up" right={<Link href="/academics" className="btn-quiet h-7 text-xs">Tracker <ArrowUpRight className="h-3 w-3" /></Link>} />
          <ul className="mt-3 space-y-1 px-2 pb-3">
            {exams.slice(0, 6).map((e) => (
              <li key={e.id} className="flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-slate-hover/60">
                <div className="num w-12 shrink-0 text-center">
                  <div className="text-[10px] uppercase text-fog">{new Date(e.dueDate).toLocaleDateString("en-GB", { month: "short" })}</div>
                  <div className="text-lg leading-none">{new Date(e.dueDate).getDate()}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{e.module}</div>
                  <div className="truncate text-xs text-fog">
                    {e.title} · {e.weight}% {e.dueLabel ? `· ${e.dueLabel}` : ""}
                  </div>
                </div>
                <span className="num text-xs text-mist">{Math.max(0, Math.ceil(e.days))}d</span>
              </li>
            ))}
            {exams.length === 0 && <li className="px-3 py-6 text-center text-sm text-mist">No dated assessments in the next 60 days.</li>}
          </ul>
        </Card>
      </div>

      {redTiles.length > 1 && (
        <Card className="animate-fade-up border-crimson/20">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 text-sm">
            <span className="flex items-center gap-2 text-crimson">
              <AlertTriangle className="h-4 w-4" /> Worth your attention
            </span>
            {redTiles.map((t) => (
              <span key={t.key} className="text-mist">
                {t.label}: {t.verdict.toLowerCase()}
              </span>
            ))}
            <Link href="/portfolio/advisory" className="ml-auto text-xs text-gold hover:text-gold-bright">
              See why →
            </Link>
          </div>
        </Card>
      )}
      <p className="num text-center text-[11px] text-fog">
        Quotes: {Object.entries(snapshot.sources).map(([k, v]) => `${v} ${k}`).join(" · ")} · as of {dayMonth(snapshot.asOf)} {new Date(snapshot.asOf).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
      </p>
    </div>
  );
}
