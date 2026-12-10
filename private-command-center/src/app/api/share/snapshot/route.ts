// Standalone HTML snapshot of the privacy view: percentages only, no amounts.
// One file, no external resources — easy to send to friends.

import { COMPARE_ETFS, getShareData } from "@/lib/share/load";

export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const pc = (v: number | null | undefined) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)}%`);
const cls = (v: number | null | undefined) => (v == null ? "" : v >= 0 ? "pos" : "neg");
const COLORS: Record<string, string> = { account: "#C9A96E", SPY: "#6F9FD8", QQQ: "#B58AD8", VT: "#5FB7C2" };

export async function GET() {
  const d = await getShareData();
  const label: Record<string, string> = { account: d.owner, ...Object.fromEntries(COMPARE_ETFS.map((e) => [e.symbol, `${e.label} (${e.short})`])) };

  // YTD chart as inline SVG.
  const end = d.series[d.series.length - 1];
  let svg = "";
  if (end) {
    const jan1 = Date.UTC(new Date(end.t).getUTCFullYear(), 0, 1);
    const i = d.series.findIndex((p) => p.t >= jan1);
    const s = d.series.slice(i <= 0 ? 0 : i - 1);
    const keys = ["SPY", "QQQ", "VT", "account"] as const;
    const reb = s.map((p) => Object.fromEntries(keys.map((k) => [k, p[k] && s[0][k] ? (p[k]! / s[0][k]! - 1) * 100 : null])) as Record<string, number | null>);
    const vals = reb.flatMap((r) => Object.values(r).filter((v): v is number => v !== null));
    const lo = Math.min(0, ...vals);
    const hi = Math.max(0, ...vals);
    const W = 760;
    const H = 260;
    const x = (j: number) => (j / Math.max(1, s.length - 1)) * W;
    const y = (v: number) => H - ((v - lo) / (hi - lo || 1)) * H;
    const lines = keys
      .map((k) => {
        const pts = reb.map((r, j) => (r[k] === null ? null : `${x(j).toFixed(1)},${y(r[k]!).toFixed(1)}`)).filter(Boolean).join(" ");
        return `<polyline fill="none" stroke="${COLORS[k]}" stroke-width="${k === "account" ? 2.5 : 1.4}" points="${pts}"/>`;
      })
      .join("");
    const grid = [lo, 0, hi].map((v) => `<line x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#1F2630"/><text x="4" y="${y(v) - 4}" fill="#6B7480" font-size="11">${v.toFixed(0)}%</text>`).join("");
    svg = `<svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="none" style="height:260px">${grid}${lines}</svg>`;
  }

  const periodsHead = d.periods.map((p) => `<th>${p.id === "ALL" ? "Since start" : p.id}</th>`).join("");
  const rows = [
    `<tr class="me"><td>${esc(d.owner)}</td>${d.periods.map((p) => `<td class="${cls(p.account)}">${pc(p.account)}</td>`).join("")}</tr>`,
    ...COMPARE_ETFS.map((e) => `<tr><td>${esc(label[e.symbol])}</td>${d.periods.map((p) => `<td class="${cls(p.etfs[e.symbol])}">${pc(p.etfs[e.symbol])}</td>`).join("")}</tr>`),
  ].join("");
  const holdings = d.holdings
    .map(
      (h) =>
        `<tr><td><b>${esc(h.ticker)}</b> <span class="mute">${esc(h.name)}</span></td><td>${esc(h.sector)}</td><td><span class="bar"><i style="width:${Math.min(100, (h.weight / (d.holdings[0]?.weight || 1)) * 100)}%"></i></span> ${(h.weight * 100).toFixed(1)}%</td><td class="${cls(h.sinceBought)}">${pc(h.sinceBought)}</td></tr>`,
    )
    .join("");
  const sectors = d.sectors.map((s) => `<li><span>${esc(s.name)}</span><b>${(s.weight * 100).toFixed(1)}%</b></li>`).join("");
  const date = new Date(d.asOf).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(d.owner)}'s portfolio · ${date}</title>
<style>
body{margin:0;background:#0B0D10;color:#F3F4F6;font:14px/1.5 -apple-system,BlinkMacSystemFont,"Inter","Segoe UI",sans-serif}
main{max-width:860px;margin:0 auto;padding:32px 20px}
h1{font:400 34px Georgia,serif;margin:0 0 4px}h2{font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#C9A96E;margin:28px 0 10px}
.mute{color:#6B7480}.note{color:#9AA3AF;font-size:13px}.pos{color:#3FB68B}.neg{color:#C8545C}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}th,td{padding:8px 10px;border-bottom:1px solid #1F2630;text-align:right}th:first-child,td:first-child{text-align:left}
th{font-size:11px;font-weight:500;color:#6B7480;text-transform:uppercase;letter-spacing:.1em}tr.me td{background:rgba(201,169,110,.07);font-weight:600}
.card{background:#12161C;border:1px solid #1F2630;border-radius:12px;padding:16px}.legend span{margin-right:16px;font-size:12px;color:#9AA3AF}.legend i{display:inline-block;width:14px;height:2px;margin-right:6px;vertical-align:middle}
.bar{display:inline-block;width:90px;height:6px;background:#1F2630;border-radius:4px;vertical-align:middle;overflow:hidden}.bar i{display:block;height:100%;background:#C9A96E}
ul{list-style:none;padding:0;margin:0;columns:2}li{display:flex;justify-content:space-between;padding:4px 12px 4px 0;break-inside:avoid}
footer{margin-top:28px;color:#6B7480;font-size:11px}
</style></head><body><main>
<h1>${esc(d.owner)}'s portfolio</h1>
<div class="note">Snapshot · ${date} · percentages only — no amounts are included in this file.${d.simulated ? " Prices were simulated when this was made." : ""}</div>
<h2>This year vs popular ETFs</h2>
<div class="card">${svg}<div class="legend">${["account", "SPY", "QQQ", "VT"].map((k) => `<span><i style="background:${COLORS[k]}"></i>${esc(label[k])}</span>`).join("")}</div></div>
<h2>Returns</h2>
<div class="card"><table><thead><tr><th></th>${periodsHead}</tr></thead><tbody>${rows}</tbody></table>
<div class="note" style="margin-top:8px">Portfolio returns are time-weighted, so deposits don't count as gains.</div></div>
<h2>Holdings</h2>
<div class="card"><table><thead><tr><th>Holding</th><th>Sector</th><th>Size of portfolio</th><th>Since bought</th></tr></thead><tbody>${holdings}</tbody></table></div>
<h2>By sector</h2><div class="card"><ul>${sectors}</ul></div>
<footer>Generated by a personal portfolio tracker. For fun and discussion only — not investment advice.</footer>
</main></body></html>`;

  const fname = `${d.owner.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-portfolio-${new Date().toISOString().slice(0, 10)}.html`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Disposition": `attachment; filename="${fname}"` } });
}
