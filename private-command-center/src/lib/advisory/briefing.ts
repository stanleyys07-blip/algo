// Plain-English portfolio briefing for a beginner investor. Same numbers as the
// committee memo, translated into "what it means" and "what you could do".

import { AI_INFRA } from "@/lib/advisory/engine";
import { periodStats } from "@/lib/finance/performance";
import type { PortfolioSnapshot } from "@/lib/finance/portfolio";
import type { RiskReport } from "@/lib/finance/risk";
import { runStress } from "@/lib/finance/stress";
import { money, pct } from "@/lib/format";
import { sum } from "@/lib/utils";

export type Light = "good" | "watch" | "act";

export interface Tile {
  key: string;
  label: string;
  light: Light;
  verdict: string;
  text: string;
}

export interface Idea {
  title: string;
  text: string;
}

export interface Briefing {
  oneLiner: string;
  tiles: Tile[];
  keyPoints: string[];
  ideas: Idea[];
  dataNote: string;
}

export const GLOSSARY: { term: string; meaning: string }[] = [
  { term: "Diversification", meaning: "Spreading money across different kinds of investments so one bad event can't sink everything." },
  { term: "Volatility", meaning: "How much a price swings up and down. Higher = a bumpier ride (bigger gains and bigger losses)." },
  { term: "Beta", meaning: "How much something moves when the whole market moves. Beta 1.5 ≈ if the market falls 10%, it tends to fall ~15%." },
  { term: "Correlation", meaning: "Whether two investments move together. Close to 1 = they rise and fall together, so owning both doesn't spread risk much." },
  { term: "Time-weighted return", meaning: "Your investment performance with the effect of adding or withdrawing money removed — the fair way to compare with the market." },
  { term: "Drawdown", meaning: "The fall from a previous high to a low. A −25% drawdown means it dropped a quarter from its peak." },
  { term: "Unrealised / realised", meaning: "Unrealised = gain or loss on paper on what you still hold. Realised = locked-in profit or loss from what you sold." },
  { term: "Bonds / cash cushion", meaning: "Safer assets that usually hold up when stocks fall, giving you stability and money to buy dips." },
];

export function buildBriefing(s: PortfolioSnapshot, r: RiskReport): Briefing {
  const ccy = s.baseCurrency;
  const home = s.secondaryCurrency !== ccy && s.fx[s.secondaryCurrency] ? s.secondaryCurrency : null;
  const m = (v: number) => money(v, ccy, { decimals: Math.abs(v) >= 100 ? 0 : 2 });
  const mh = (v: number) => (home ? `, about ${money(v / s.fx[home], home, { decimals: 0 })}` : "");
  const nav = s.totals.nav;
  const P = s.positions.filter((p) => p.assetClass !== "CASH");
  const ai = P.filter((p) => AI_INFRA.has(p.ticker));
  const aiW = sum(ai.map((p) => p.weight));
  const top = [...P].sort((a, b) => b.weight - a.weight)[0];
  const safeW = sum(s.positions.filter((p) => p.assetClass === "CASH" || p.assetClass === "BOND").map((p) => p.weight));
  const crash = runStress(s.positions, { equity: -0.2, tech: 0, ratesBps: 0, gbp: 0, otherFx: 0, crypto: 0 }, ccy);
  const ytd = periodStats(s.account.points, "YTD");
  const aiPairs = r.allPairs.filter((p) => AI_INFRA.has(p.a) && AI_INFRA.has(p.b));
  const aiCorr = aiPairs.length ? sum(aiPairs.map((p) => p.rho)) / aiPairs.length : null;

  const tiles: Tile[] = [];

  // 1. Spread of risk
  const concentrated = aiW > 0.45 || (top?.weight ?? 0) > 0.18;
  const somewhat = aiW > 0.3 || (top?.weight ?? 0) > 0.12 || r.effectiveN < 8;
  tiles.push({
    key: "spread",
    label: "Spread of risk",
    light: concentrated ? "act" : somewhat ? "watch" : "good",
    verdict: concentrated ? "Too concentrated" : somewhat ? "Somewhat concentrated" : "Well spread",
    text:
      aiW > 0.3
        ? `${pct(aiW, { decimals: 0 })} of your money is in AI chip & data-centre stocks (${ai.map((p) => p.ticker).join(", ")}). They tend to rise and fall together${aiCorr !== null ? (r.correlationSource === "assumed" ? ` (estimated to move the same way on roughly ${pctTogether(aiCorr)} of days)` : ` (they moved the same way on ${pctTogether(aiCorr)} of trading days last year)`) : ""}, so this is closer to one big bet than ${ai.length} separate ones.`
        : `Your biggest holding is ${top?.ticker} at ${pct(top?.weight ?? 0, { decimals: 0 })}. You effectively own about ${Math.round(r.effectiveN)} independent bets.`,
  });

  // 2. How bumpy
  const ratio = r.expectedVol / 0.16;
  tiles.push({
    key: "bumpy",
    label: "How bumpy",
    light: ratio > 1.7 ? "act" : ratio > 1.2 ? "watch" : "good",
    verdict: ratio > 1.7 ? "Much bumpier than the market" : ratio > 1.2 ? "Bumpier than the market" : "Similar to the market",
    text: `If the stock market fell 20%, your portfolio would likely fall about ${pct(Math.abs(crash.totalPct), { decimals: 0 })} — roughly ${m(Math.abs(crash.total))}${mh(Math.abs(crash.total))}. Your holdings swing about ${ratio.toFixed(1)}× as much as the S&P 500.`,
  });

  // 3. Safety cushion
  tiles.push({
    key: "cushion",
    label: "Safety cushion",
    light: safeW < 0.03 ? "act" : safeW < 0.1 ? "watch" : "good",
    verdict: safeW < 0.03 ? "No cushion" : safeW < 0.1 ? "Thin cushion" : "Has a cushion",
    text:
      safeW < 0.03
        ? `Almost everything (${pct(1 - safeW, { decimals: 0 })}) is in stocks, with ${m(s.totals.cash)} in cash and no bonds. Nothing in the portfolio tends to hold up when stocks fall, and there's no spare cash to buy dips.`
        : `${pct(safeW, { decimals: 0 })} is in cash or bonds, which helps steady the ride.`,
  });

  // 4. How you're doing
  if (ytd) {
    const ahead = ytd.twr - ytd.bench;
    tiles.push({
      key: "doing",
      label: "How you're doing (this year)",
      light: ahead >= 0 ? "good" : ahead > -0.05 ? "watch" : "act",
      verdict: ahead >= 0 ? "Ahead of the market" : "Behind the market",
      text: `Your account is ${ytd.twr >= 0 ? "up" : "down"} ${pct(Math.abs(ytd.twr), { decimals: 1 })} this year (${ytd.pnl >= 0 ? "+" : "−"}${m(Math.abs(ytd.pnl))}${mh(Math.abs(ytd.pnl))}), versus ${pct(ytd.bench, { sign: true, decimals: 1 })} for the ${s.benchmark.label.replace(/ \(.*\)/, "")}.`,
    });
  }

  // Key points — what matters most, in order.
  const keyPoints: string[] = [];
  if (aiW > 0.3)
    keyPoints.push(
      `Your biggest risk is one theme: AI. ${pct(aiW, { decimals: 0 })} of the portfolio depends on big tech companies continuing to spend heavily on AI chips and data centres. If that slows, most of your holdings would fall at the same time.`,
    );
  if (top && top.weight > 0.15) keyPoints.push(`${top.ticker} alone is ${pct(top.weight, { decimals: 0 })} of your money. A 30% drop in ${top.ticker} would cost about ${m(nav * top.weight * 0.3)} on its own.`);
  if (safeW < 0.05) keyPoints.push(`There's no safety net: 100% stocks means a market crash hits you fully. That can be fine if you won't need this money for many years and can stay calm through big drops.`);
  const losers = P.filter((p) => p.unrealizedPct < -0.15);
  if (losers.length) keyPoints.push(`${losers.map((p) => p.ticker).join(", ")} ${losers.length > 1 ? "are each" : "is"} down more than 15% from what you paid. Ask: would I still buy this today? If not, it may be worth moving that money.`);
  const winners = P.filter((p) => p.unrealizedPct > 0.75);
  if (winners.length) keyPoints.push(`${winners.map((p) => `${p.ticker} (+${pct(p.unrealizedPct, { decimals: 0 })})`).join(", ")} has done very well — taking some profit is one way to lock in gains and reduce risk.`);
  if (ytd && ytd.twr > ytd.bench) keyPoints.push(`Good news: your trading this year has beaten the market. The question now is whether today's more concentrated portfolio is as robust as the one that earned those returns.`);

  // Ideas — simple, sized, optional.
  const ideas: Idea[] = [];
  if (aiW > 0.3)
    ideas.push({
      title: "Set a limit on the AI theme",
      text: `Pick a maximum (for example 30% of the portfolio) and send new money to other areas until you're under it. Right now that would mean about ${m((aiW - 0.3) * nav)} less in AI names.`,
    });
  ideas.push({
    title: "Add a simple 'core' holding",
    text: `A broad index fund like VOO (S&P 500) or VT (whole world) gives instant spread across hundreds of companies and sectors you don't own (health care, energy, consumer staples). Many investors keep 25–40% in one. Your Monthly Plan shows how to build it with new money.`,
  });
  if (top && top.weight > 0.15)
    ideas.push({ title: `Cap ${top.ticker}`, text: `Keeping any single stock under ~12% limits the damage from one bad earnings report. That would mean trimming about ${m(top.marketValue - nav * 0.12)}.` });
  if (safeW < 0.03) ideas.push({ title: "Keep a little cash", text: `Holding 3–5% (about ${m(nav * 0.04)}) in cash lets you buy when prices drop without selling anything else.` });

  const measured = s.riskSources.measured + s.riskSources.override;
  const dataNote =
    measured > 0
      ? `Risk figures are measured from the last year of real daily prices for ${s.riskSources.measured} of ${P.length} holdings${s.riskSources.override ? `, with your own overrides for ${s.riskSources.override}` : ""}.`
      : `Live price history isn't available right now, so risk figures use built-in estimates. They become measured automatically when real prices load.`;

  const oneLiner =
    concentrated && safeW < 0.05
      ? "A strong year, but the portfolio is concentrated in one theme with no safety cushion — the main job now is spreading risk."
      : concentrated
        ? "The portfolio is concentrated — spreading risk is the main thing to work on."
        : "The portfolio is reasonably balanced — keep an eye on position sizes as winners grow.";

  return { oneLiner, tiles, keyPoints: keyPoints.slice(0, 4), ideas: ideas.slice(0, 3), dataNote };
}

/** Rough share of days two assets move the same direction, from correlation (bivariate normal). */
function pctTogether(rho: number) {
  return `${Math.round((0.5 + Math.asin(Math.max(-1, Math.min(1, rho))) / Math.PI) * 100)}%`;
}
