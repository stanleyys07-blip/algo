// Standalone HTML snapshot of the privacy view: percentages only, no amounts.
// One file, no external resources — easy to send to friends.
// Query: ?ccy=USD|MYR&method=twr|simple&period=1M|3M|YTD|1Y|ALL

import { COMPARE_ETFS, getShareData, PERIODS, type Method, type PeriodId } from "@/lib/share/load";

export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const pc = (v: number | null | undefined, d = 1) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(d)}%`);
const cls = (v: number | null | undefined) => (v == null ? "" : v >= 0 ? "pos" : "neg");
const COLORS: Record<string, string> = { me: "#C9A96E", SPY: "#6F9FD8", QQQ: "#B58AD8", VT: "#5FB7C2" };
const PALETTE = ["#C9A96E", "#6F9FD8", "#3FB68B", "#B58AD8", "#D9A443", "#5FB7C2", "#C8545C", "#8C96A3"];
const LABEL: Record<PeriodId, string> = { "1M": "Past month", "3M": "Past 3 months", YTD: "This year", "1Y": "Past year", ALL: "Since start" };

export async function GET(req: Request) {
  const d = await getShareData();
  const q = new URL(req.url).searchParams;
  const ccy = d.lenses[q.get("ccy") ?? ""] ? q.get("ccy")! : d.homeCurrency in d.lenses ? d.homeCurrency : "USD";
  const method: Method = q.get("method") === "simple" ? "simple" : "twr";
  const period: PeriodId = (PERIODS as string[]).includes(q.get("period") ?? "") ? (q.get("period") as PeriodId) : "YTD";
  const lens = d.lenses[ccy][method];
  const p = lens.periods[period];

  // Minimal inline SVG chart.
  const pts = p.chart;
  const keys = ["SPY", "QQQ", "VT", "me"] as const;
  const vals = pts.flatMap((r) => keys.map((k) => r[k]).filter((v): v is number => v !== null));
  const lo = Math.min(0, ...vals);
  const hi = Math.max(0, ...vals);
  const W = 800;
  const H = 240;
  const x = (j: number) => (j / Math.max(1, pts.length - 1)) * W;
  const y = (v: number) => H - ((v - lo) / (hi - lo || 1)) * (H - 8) - 4;
  const lines = keys
    .map((k) => {
      const path = pts.map((r, j) => (r[k] === null ? null : `${x(j).toFixed(1)},${y(r[k]!).toFixed(1)}`)).filter(Boolean).join(" ");
      return `<polyline fill="none" stroke="${COLORS[k]}" stroke-opacity="${k === "me" ? 1 : 0.5}" stroke-width="${k === "me" ? 2.2 : 1}" points="${path}"/>`;
    })
    .join("");
  const svg = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:240px"><line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="#1F2630"/>${lines}</svg>`;

  const compare = [
    `<div><span class="dot" style="background:${COLORS.me}"></span>${esc(d.owner)}<b class="${cls(p.me)}">${pc(p.me)}</b></div>`,
    ...COMPARE_ETFS.map((e) => `<div><span class="dot" style="background:${COLORS[e.symbol]}"></span>${esc(e.label)}<b class="${cls(p.etfs[e.symbol])}">${pc(p.etfs[e.symbol])}</b></div>`),
  ].join("");
  const top = d.holdings[0]?.weight || 1;
  const holdings = d.holdings
    .map((h) => `<li><span class="tk">${esc(h.ticker)}</span><span class="nm">${esc(h.name)}<i><u style="width:${Math.min(100, (h.weight / top) * 100)}%"></u></i></span><span class="w">${(h.weight * 100).toFixed(1)}%</span><span class="${cls(h.sinceBought)} sb">${pc(h.sinceBought, 0)}</span></li>`)
    .join("");
  const mixBar = d.sectors.map((s, i) => `<span style="width:${s.weight * 100}%;background:${PALETTE[i % PALETTE.length]}"></span>`).join("");
  const mix = d.sectors.map((s, i) => `<li><span><i class="dot" style="background:${PALETTE[i % PALETTE.length]}"></i>${esc(s.name)}</span><span>${(s.weight * 100).toFixed(1)}%</span></li>`).join("");
  const date = new Date(d.asOf).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const lead = p.me !== null && p.etfs.SPY !== null ? p.me - p.etfs.SPY : null;
  const methodNote = method === "twr" ? "Time-weighted return" : "Simple return (profit ÷ money invested)";

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(d.owner)} · ${LABEL[period]} · ${date}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#0B0D10;color:#F3F4F6;font:14px/1.5 -apple-system,BlinkMacSystemFont,"Inter","Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:820px;margin:0 auto;padding:56px 24px}
.k{font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:#6B7480}
.hero{text-align:center;padding:24px 0 40px}.big{font-size:84px;font-weight:300;letter-spacing:-.02em;line-height:1;margin:16px 0;font-variant-numeric:tabular-nums}
.sub{color:#9AA3AF}.pos{color:#3FB68B}.neg{color:#C8545C}
.cmp{display:grid;grid-template-columns:repeat(4,1fr);gap:1px;background:#1F2630;border-radius:12px;overflow:hidden;margin-top:20px}
.cmp div{background:#0B0D10;padding:14px 16px;color:#9AA3AF;font-size:12px}.cmp b{display:block;font-size:20px;font-weight:400;margin-top:2px;font-variant-numeric:tabular-nums}
.dot{display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:8px;vertical-align:middle}
h2{margin:64px 0 18px}ul{list-style:none;padding:0;margin:0}
.hl li{display:grid;grid-template-columns:64px 1fr 60px 56px;gap:16px;align-items:center;padding:11px 0;border-bottom:1px solid #161B22}
.tk{font-weight:600}.nm{color:#9AA3AF;font-size:13px;min-width:0}.nm i{display:block;height:3px;background:#1F2630;border-radius:3px;margin-top:6px}.nm u{display:block;height:100%;background:#C9A96E;opacity:.7;border-radius:3px}
.w,.sb{text-align:right;font-variant-numeric:tabular-nums}.sb{font-size:12px}
.bar{display:flex;height:8px;border-radius:8px;overflow:hidden}.mix li{display:flex;justify-content:space-between;padding:6px 0;color:#9AA3AF;font-size:13px}.mix li span:last-child{color:#F3F4F6}
footer{margin-top:64px;padding-top:18px;border-top:1px solid #1F2630;text-align:center;color:#6B7480;font-size:11px}
@media(max-width:600px){.big{font-size:56px}.cmp{grid-template-columns:repeat(2,1fr)}}
</style></head><body><main>
<div class="k" style="text-align:center">${esc(d.owner)}'s portfolio</div>
<div class="hero"><div class="k">${LABEL[period]}</div><div class="big ${cls(p.me)}">${pc(p.me)}</div>
<div class="sub">${lead === null ? "" : `${lead >= 0 ? "Ahead of" : "Behind"} the S&amp;P 500 by <span class="${cls(lead)}">${Math.abs(lead * 100).toFixed(1)} pts</span>`}</div></div>
${svg}
<div class="cmp">${compare}</div>
<p class="sub" style="text-align:center;font-size:11px;margin-top:12px">${methodNote} · in ${esc(ccy)} · ${date}${d.simulated ? " · prices simulated" : ""}</p>
<h2 class="k">Holdings</h2><ul class="hl">${holdings}</ul>
<h2 class="k">Mix</h2><div class="bar">${mixBar}</div><ul class="mix" style="margin-top:14px">${mix}</ul>
<footer>Percentages only — this file contains no amounts · Dividends not included · For fun and discussion, not advice</footer>
</main></body></html>`;

  const fname = `${d.owner.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${period.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.html`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Disposition": `attachment; filename="${fname}"` } });
}
