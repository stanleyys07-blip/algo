/** Builds the saved examples from real filings: npm run examples */
import { mkdir, writeFile } from "node:fs/promises";
import { analyzeTicker } from "../src/lib/analyze";

async function main() {
  await mkdir("data/examples", { recursive: true });
  const cards = await Promise.all(["AAPL", "COST"].map((t) => analyzeTicker(t, (message) => console.log(`${t}: ${message}`))));
  for (const card of cards) {
    const failed = [card.business, card.cash, card.debt, card.redFlags, card.changes].flatMap((part) => (part.ok ? [] : [part.error]));
    if (failed.length) throw new Error(`${card.ticker} is incomplete, so it was not saved: ${failed.join(" ")}`);
    await writeFile(`data/examples/${card.ticker}.json`, `${JSON.stringify(card, null, 2)}\n`);
    console.log(`Saved ${card.ticker}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
